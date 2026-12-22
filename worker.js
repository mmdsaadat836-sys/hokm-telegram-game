import {legal,newRound,action,collect,view} from './game.js';
import {playerIdentity,telegramWebhook} from './telegram.js';
const json=(data,status=200)=>Response.json(data,{status});
const TTL=6*60*60*1000;
const token=()=>crypto.randomUUID()+crypto.randomUUID();
const name=b=>String(b?.name||'بازیکن').trim().slice(0,20)||'بازیکن';
export class Room {
 constructor(state){this.state=state;this.data=null;this.tail=Promise.resolve();state.blockConcurrencyWhile(async()=>{this.data=await state.storage.get('room')||null;});}
 run(fn){const op=this.tail.then(fn);this.tail=op.catch(()=>{});return op;}
 sockets(){return this.state.getWebSockets().filter(ws=>ws.readyState===1);}
 online(p){return this.sockets().some(ws=>ws.deserializeAttachment()?.id===p.id);}
 send(ws,data){try{ws.send(JSON.stringify(data));}catch{}}
 snapshot(p){const d=this.data;return {type:'state',players:d.players.map((x,i)=>({name:x.name,seat:i,online:this.online(x)})),seat:d.players.indexOf(p),watch:!!d.watch,disconnectedUntil:d.disconnectUntil,abandoned:d.abandoned,host:d.players[0]===p,game:view(d.game,d.players.indexOf(p))};}
 broadcast(){if(!this.data)return;for(const ws of this.sockets()){const p=this.data.players.find(p=>p.id===ws.deserializeAttachment()?.id);if(p)this.send(ws,this.snapshot(p));}}
 async save(){this.data.expires=Date.now()+TTL;if(this.data.players.every(p=>this.online(p))){delete this.data.disconnectUntil;delete this.data.abandoned;}await this.schedule();await this.state.storage.put('room',this.data);}
 async schedule(){
  const d=this.data,g=d?.game;if(!d)return;
  let at=d.expires;
  if(g?.stage==='collect')at=g.collectAt;
  else if(['play','trump'].includes(g?.stage)){
   if(d.players.every(p=>this.online(p))){g.deadline??=Date.now()+(g.stage==='trump'?15000:10000);at=g.deadline;}
   else {g.deadline=null;d.disconnectUntil??=Date.now()+30000;if(!d.abandoned)at=d.disconnectUntil;}
  }
  await this.state.storage.setAlarm(Math.min(at,d.expires));
 }
 fetch(req){return this.run(async()=>{
  const u=new URL(req.url);
  if(u.pathname==='/init'&&req.method==='POST'){
   if(this.data)return json({error:'اتاق موجود است.'},409);
   const b=await req.json();this.data={players:[{id:crypto.randomUUID(),token:token(),name:name(b),telegramId:b.telegramId||null}],game:null};await this.save();return json({token:this.data.players[0].token});
  }
  if(!this.data)return json({error:'اتاق پیدا نشد یا منقضی شده است.'},404);
  if(u.pathname==='/watch'){
    const d=this.data;
    if(!d.watch)return json({error:'تماشا غیرفعال است'},403);
    return json({names:d.players.map(x=>x.name),round:Array.isArray(d.replay)?d.replay.findLast(r=>Date.now()-r.time>=10000)??null:null});
  }
  if(u.pathname==='/join'&&req.method==='POST'){
   const b=await req.json();const existing=b.telegramId&&this.data.players.find(p=>p.telegramId===b.telegramId);if(existing){existing.token=token();await this.save();return json({token:existing.token});}
   if(this.data.game||this.data.players.length>=4)return json({error:'اتاق پر است یا بازی شروع شده.'},409);
   const p={id:crypto.randomUUID(),token:token(),name:name(b),telegramId:b.telegramId||null};this.data.players.push(p);await this.save();this.broadcast();return json({token:p.token});
  }
  if(u.pathname==='/connect'&&req.headers.get('Upgrade')?.toLowerCase()==='websocket'){
   const p=this.data.players.find(p=>p.token===u.searchParams.get('token'));if(!p)return json({error:'نشست نامعتبر.'},401);
   const [client,server]=Object.values(new WebSocketPair());this.state.acceptWebSocket(server);server.serializeAttachment({id:p.id});
   for(const ws of this.sockets())if(ws!==server&&ws.deserializeAttachment()?.id===p.id)ws.close(4001,'Replaced');
   await this.save();this.broadcast();return new Response(null,{status:101,webSocket:client});
  }
  return json({error:'درخواست نامعتبر.'},400);
 });}
 webSocketMessage(ws,raw){return this.run(async()=>{
  if(!this.data||typeof raw!=='string'||raw.length>1000)return;
  const d=this.data,p=d.players.find(x=>x.id===ws.deserializeAttachment()?.id);if(!p)return;const seat=d.players.indexOf(p);
  try{
   const m=JSON.parse(raw);
   if(m.type==='emoji'){
    if(!Number.isInteger(m.index)||m.index<0||m.index>9||Date.now()-(p.emoteAt||0)<2500)return;
    p.emoteAt=Date.now();for(const client of this.sockets())this.send(client,{type:'emoji',seat,index:m.index});return;
   }
   if(m.type==='watch'){if(seat!==0||d.game)return;d.watch=!!m.allow;await this.save();this.broadcast();return;}
   if(m.type==='cancel'&&d.abandoned){d.game=null;d.players=d.players.filter(x=>this.online(x));delete d.replay;await this.save();this.broadcast();return;}
   
   if(m.type==='leave'){if(!d.game){d.players.splice(seat,1);ws.close(1000,'Left');if(!d.players.length){await this.state.storage.deleteAll();await this.state.storage.deleteAlarm();this.data=null;return;}}else{ws.close(1000,'Left');return;}}
   else if(m.type==='start'){if(seat!==0||d.game||d.players.length!==4||!d.players.every(x=>this.online(x)))throw Error('هر چهار بازیکن باید متصل باشند و میزبان شروع کند.');d.replay=null;d.game=newRound();}
   else if(m.type==='next'){if(seat!==0||!['end','finished'].includes(d.game?.stage))throw Error('فقط میزبان می‌تواند دور بعد را شروع کند.');if(!d.players.every(x=>this.online(x)))throw Error('منتظر اتصال همه بازیکنان بمانید.');if(d.game.stage==='finished')d.replay=null;d.game=d.game.stage==='end'?newRound(d.game.score,d.game.hakem):newRound();}
   else{if(!d.game)throw Error('بازی شروع نشده.');if(!d.players.every(x=>this.online(x)))throw Error('منتظر اتصال مجدد بازیکنان بمانید.');if(d.game.deadline&&Date.now()>d.game.deadline)throw Error('زمان تمام شد');action(d.game,seat,m);}
   await this.save();this.broadcast();
  }catch(e){this.send(ws,{type:'error',message:e.message||'خطا'});}
 });}
 webSocketClose(ws){return this.run(async()=>{try{ws.close(1000,'Closed')}catch{}if(this.data)await this.save();this.broadcast();});}
 webSocketError(ws){return this.webSocketClose(ws);}
 alarm(){return this.run(async()=>{if(!this.data)return;if(Date.now()>=this.data.expires){for(const ws of this.sockets())ws.close(1000,'Expired');await this.state.storage.deleteAll();this.data=null;return;}const d=this.data,g=d.game,now=Date.now();
 if(g?.stage==='collect'&&now>=g.collectAt){
  const cards=g.trick.map(t=>({p:t.p,s:t.card.s,r:t.card.r}));collect(g);
  if(d.watch)d.replay=[...(Array.isArray(d.replay)?d.replay.slice(-9):[]),{time:now,cards,last:g.last,tricks:g.tricks.slice(),score:g.score.slice(),trump:g.trump}];
 }else if(['play','trump'].includes(g?.stage)){
  if(!d.players.every(p=>this.online(p))){if(now>=d.disconnectUntil)d.abandoned=true;}
  else if(g.deadline&&g.deadline<=now){
   const p=g.turn;
   if(g.stage==='trump'){const count=[0,0,0,0];for(const c of g.hands[p].slice(0,5))count[c.s]++;action(g,p,{type:'trump',s:count.indexOf(Math.max(...count))});}
   else action(g,p,{type:'play',id:legal(g,p).sort((a,b)=>a.r-b.r)[0].id});
  }
 }else return this.schedule();
 await this.save();this.broadcast();});}
}
export default {async fetch(req,env){
 const u=new URL(req.url);const path=u.pathname;
 if(path==='/api/health')return json({status:'ok',version:3,release:4,telegramConfigured:!!(env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_WEBHOOK_SECRET)});
 if(path==='/api/telegram/webhook')return telegramWebhook(req,env);
 if(path==='/api/config')return json({botUsername:'reghabathokmbot',telegramOnly:env.TELEGRAM_ONLY==='1'});
 if(path==='/api/rooms'&&req.method==='POST'){
  let b;try{b=await playerIdentity(await req.json(),env);}catch(e){return json({error:e.message},401);}for(let i=0;i<8;i++){const a=new Uint32Array(1);crypto.getRandomValues(a);const code=String(a[0]%1000000).padStart(6,'0');const stub=env.ROOMS.get(env.ROOMS.idFromName(code));const r=await stub.fetch('https://room.internal/init',{method:'POST',body:JSON.stringify(b)});if(r.ok)return json({code,...await r.json()});}return json({error:'ساخت اتاق ناموفق بود.'},503);
 }
 const m=path.match(/^\/api\/rooms\/(\d{6})\/(join|connect|watch)$/);
 if(m){const [,code,op]=m;const target=new URL('https://room.internal/'+op);target.search=u.search;const stub=env.ROOMS.get(env.ROOMS.idFromName(code));if(op==='watch')return stub.fetch(new Request(target));if(op==='join'){if(req.method!=='POST')return json({error:'روش درخواست نامعتبر'},405);let b;try{b=await playerIdentity(await req.json(),env);}catch(e){return json({error:e.message},401);}return stub.fetch(new Request(target,{method:'POST',body:JSON.stringify(b)}));}return stub.fetch(new Request(target,req));}
 if(path.startsWith('/api/'))return json({error:'مسیر نامعتبر'},404);
 return env.ASSETS.fetch(req);
}};
