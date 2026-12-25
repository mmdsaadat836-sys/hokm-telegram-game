import {admin,profiles,directory,recordMatch} from './social.js';
import {round520,botAction,think,reaction} from './five.js';
import {person,identity,bot,fill,start,create,enqueue,call,wallet,packs,begin,canEnter} from './club.js';
import {legal,newRound,action,collect,view} from './game.js';
import {botAPI,telegramSignature,telegramWebhook} from './telegram.js';
const json=(data,status=200)=>Response.json(data,{status});
const TTL=6*60*60*1000;
const token=()=>crypto.randomUUID()+crypto.randomUUID();
const name=b=>String(b?.name||'بازیکن').trim().slice(0,20)||'بازیکن';
export class Room {
 constructor(state,env){this.env=env;this.state=state;this.data=null;this.tail=Promise.resolve();state.blockConcurrencyWhile(async()=>{this.data=await state.storage.get('room')||null;});}
 run(fn){const op=this.tail.then(fn);this.tail=op.catch(()=>{});return op;}
 sockets(){return this.state.getWebSockets().filter(ws=>ws.readyState===1);}
 online(p){return p.bot|| this.sockets().some(ws=>ws.deserializeAttachment()?.id===p.id);}
 send(ws,data){try{ws.send(JSON.stringify(data));}catch{}}
 snapshot(p){const d=this.data;return {type:'state',cancelled:d.cancelled,fee:d.fee||0,botTime:d.game?.botTime||0,votes:d.votes||[],world:d.world,until:d.until,mode:d.mode,players:d.players.map((x,i)=>({name:x.name,bot:!!x.bot,seat:i,online:this.online(x)})),seat:d.players.indexOf(p),watch:!!d.watch,disconnectedUntil:d.disconnectUntil,abandoned:d.abandoned,host:d.hostId?d.hostId===p.id:d.players[0]===p,game:view(d.game,d.players.indexOf(p))};}
 broadcast(){if(!this.data)return;for(const ws of this.sockets()){const p=this.data.players.find(p=>p.id===ws.deserializeAttachment()?.id);if(p)this.send(ws,this.snapshot(p));}}
 async save(){
 const d=this.data;
 if(!d.game&&!d.world&&d.players.some(p=>p.bot))fill(d);
 if(!d.cancelled&&!d.game&&d.world&&d.players.length===4&&d.players.every(p=>this.online(p)))await begin(this);
 this.data.expires=Date.now()+TTL;if(this.data.players.every(p=>this.online(p))){delete this.data.disconnectUntil;delete this.data.abandoned;}await this.schedule();await this.state.storage.put('room',this.data);}
 async schedule(){
  const d=this.data,g=d?.game;if(!d)return;
  let at=d.until||d.expires;
  if(g?.stage==='redeal')at=g.deadline;
  if(!g&&!d.world)for(const p of d.players)if(!p.bot&&!this.online(p)&&p.joined)at=Math.min(at,p.joined+30000);
  if(g?.stage==='collect')at=g.collectAt;
  else if(['play','trump','bid'].includes(g?.stage)){
   if(d.players.every(p=>this.online(p))){g.deadline??=Date.now()+(g.stage==='bid'?30000:g.stage==='trump'?15000:10000);if(d.players[g.turn]?.bot){
    const key=[g.stage,g.turn,g.bids?.length,g.trick.length,...g.tricks].join('/');
    if(g.thinking!==key){g.thinking=key;g.botTime=think(g,d.players[g.turn].style);g.deadline=Date.now()+g.botTime}
   }else g.botTime=0;at=g.deadline;}
   else {delete g.thinking;g.deadline=null;d.disconnectUntil??=Date.now()+30000;if(!d.abandoned)at=d.disconnectUntil;}
  }
  await this.state.storage.setAlarm(Math.min(at,d.expires));
 }
 fetch(req){return this.run(async()=>{
  const u=new URL(req.url);
  if(u.pathname==='/sales')return sales8(this,await req.json());
  if(u.pathname==='/directory')return registerMember(this,await req.json());
  if(u.pathname==='/wallet')return wallet(this.state.storage,await req.json());
  if(u.pathname==='/queue')return enqueue(this,await req.json());
  if(u.pathname==='/init'&&req.method==='POST'){
   if(this.data)return json({error:'اتاق موجود است.'},409);
   const b=await req.json();this.data={fee:b.fee||0,players:[person(b)],mode:b.mode||'hokm',world:!!b.world,until:b.until||null,game:null};
   if(!b.world)fill(this.data);
   await this.save();return json({token:this.data.players[0].token});
  }
  if(!this.data)return json({error:'اتاق پیدا نشد یا منقضی شده است.'},404);
  if(u.pathname==='/watch'){
    const d=this.data;
    if(!d.watch)return json({error:'تماشا غیرفعال است'},403);
    return json({names:d.players.map(x=>x.name),round:Array.isArray(d.replay)?d.replay.findLast(r=>Date.now()-r.time>=10000)??null:null});
  }
  if(u.pathname==='/join'&&req.method==='POST'){
   const b=await req.json(),d=this.data;if(d.cancelled)return json({error:"لغو شد"},409);
   if(!!d.world!==!!b.world||d.until&&Date.now()>=d.until)return json({error:'اتاق بسته است'},409);
   const existing=d.players.find(p=>b.telegramId&&p.telegramId===b.telegramId||b.account&&b.account===p.account);
   if(existing){existing.token=token();await this.save();return json({token:existing.token,mode:d.mode});}
   if(d.game)return json({error:'بازی شروع شده'},409);
   if((d.fee||0)!==b.fee)return json({error:'مبلغ ورودی را تأیید کن',fee:d.fee||0,mode:d.mode},428);
   if(!await canEnter(this.env,b))return json({error:'ورودی سکه‌ای به حساب تلگرام و موجودی کافی نیاز دارد.'},409);
   const p=person(b);
   if(d.world){if(d.players.length>=4)return json({error:'اتاق پر است'},409);d.players.push(p)}
   else{
    fill(d);
    const choices=b.seat==='mate'?[2]:b.seat==='rival'?[1,3]:[1,2,3];
    const idx=choices.find(i=>d.players[i].bot);
    if(idx===undefined)return json({error:'این جایگاه پر است. جای دیگری انتخاب کن.'},409);
    d.players[idx]=p;
   }
   await this.save();this.broadcast();return json({token:p.token});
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
   if(m.type==='again'&&d.game?.stage==='finished'){
    if(d.fee&&m.fee!==d.fee)throw Error('ورودی را تأیید کن');
    if(!(d.votes??=[]).includes(seat))d.votes.push(seat);
    if(d.players.every((x,i)=>x.bot||d.votes.includes(i)&&this.online(x)))await begin(this);
    await this.save();this.broadcast();return;
   }
   if(m.type==='phrase'){
    if(!d.game||!p.account||!Number.isInteger(m.pack)||!Number.isInteger(m.index)||!packs[m.pack]?.lines[m.index]||Date.now()-(p.emoteAt||0)<2500)return;
    p.emoteAt=Date.now();
    const w=await (await call(this.env,'wallet:'+p.account,'wallet',{})).json();
    if(!w.owned.includes(m.pack))throw Error('این بسته قفل است');
    for(const client of this.sockets())this.send(client,{type:'phrase',seat,text:packs[m.pack].lines[m.index]});return;
   }
   if(m.type==='emoji'){
    if(!Number.isInteger(m.index)||m.index<0||m.index>9||Date.now()-(p.emoteAt||0)<2500)return;
    p.emoteAt=Date.now();for(const client of this.sockets())this.send(client,{type:'emoji',seat,index:m.index});return;
   }
   if(m.type==='watch'){if(d.world||seat!==0||d.game)return;d.watch=!!m.allow;await this.save();this.broadcast();return;}
   if(m.type==='cancel'&&d.abandoned){d.game=null;delete d.hostId;d.world=false;d.players=d.players.filter(x=>!x.bot&&this.online(x));fill(d);delete d.replay;await this.save();this.broadcast();return;}
   
   if(m.type==='leave'){
    ws.close(1000,'Left');
    if(!d.game&&d.world)d.players.splice(seat,1);
    else if(d.game||seat)d.players[seat]=bot(d);
    else {d.watch=false;d.players=d.players.filter(x=>!x.bot&&x!==p);fill(d)}
    if(!d.players.some(x=>!x.bot)){await this.state.storage.deleteAll();await this.state.storage.deleteAlarm();this.data=null;return}
    if(d.game&&d.players[0].bot)d.hostId=d.players.find(x=>!x.bot).id;
   }
   else if(m.type==='start'){if(d.world||seat!==0||d.game||d.players.length!==4||!d.players.every(x=>this.online(x)))throw Error('هر چهار بازیکن باید متصل باشند و میزبان شروع کند.');await begin(this);}
   else if(m.type==='next'){if((d.hostId?d.hostId!==p.id:seat!==0)||d.game?.stage!=='end')throw Error('فقط میزبان می‌تواند دور بعد را شروع کند.');if(!d.players.every(x=>this.online(x)))throw Error('منتظر اتصال همه بازیکنان بمانید.');start(d,true);}
   else{if(!d.game)throw Error('بازی شروع نشده.');if(!d.players.every(x=>this.online(x)))throw Error('منتظر اتصال مجدد بازیکنان بمانید.');if(d.game.deadline&&Date.now()>d.game.deadline)throw Error('زمان تمام شد');action(d.game,seat,m);}
   await this.save();this.broadcast();
  }catch(e){this.send(ws,{type:'error',message:e.message||'خطا'});}
 });}
 webSocketClose(ws){return this.run(async()=>{try{ws.close(1000,'Closed')}catch{}if(this.data){const p=this.data.players.find(p=>p.id===ws.deserializeAttachment()?.id);if(p&&!this.online(p))p.joined=Date.now();await this.save();}this.broadcast();});}
 webSocketError(ws){return this.webSocketClose(ws);}
 alarm(){return this.run(async()=>{if(!this.data)return sendMembership(this);if(Date.now()>=this.data.expires){for(const ws of this.sockets())ws.close(1000,'Expired');await this.state.storage.deleteAll();this.data=null;return;}const d=this.data,g=d.game,now=Date.now();
 if(!g&&!d.world){
  d.players=d.players.map(p=>!p.bot&&!this.online(p)&&p.joined&&now>=p.joined+30000?bot(d):p);
  if(d.players.every(p=>p.bot)){this.data=null;await this.state.storage.deleteAll();return}
  if(d.players[0].bot){const i=d.players.findIndex(p=>!p.bot);[d.players[0],d.players[i]]=[d.players[i],d.players[0]];d.watch=false}
 }else if(!g&&d.world&&now>=d.until){
  d.players=d.players.filter(p=>this.online(p));
  if(!d.players.length){await this.state.storage.deleteAll();this.data=null;return}
  fill(d);await begin(this);
 }else if(g?.stage==='redeal'&&now>=g.deadline){d.game=round520(g,true)}
 else if(g?.stage==='collect'&&now>=g.collectAt){
  const comment=reaction(g,d.players,d.banter??={},packs);
  if(comment)for(const ws of this.sockets())this.send(ws,comment);
  const cards=g.trick.map(t=>({p:t.p,s:t.card.s,r:t.card.r}));collect(g);
  if(g.stage==='finished'&&d.match&&!d.recorded){
   await recordMatch(this.env,d);d.recorded=true;
  }
  if(d.watch)d.replay=[...(Array.isArray(d.replay)?d.replay.slice(-9):[]),{time:now,cards,last:g.last,tricks:g.tricks.slice(),score:g.score.slice(),trump:g.trump}];
 }else if(['play','trump','bid'].includes(g?.stage)){
  if(!d.players.every(p=>this.online(p))){if(now>=d.disconnectUntil)d.abandoned=true;}
  else if(g.deadline&&g.deadline<=now){
   action(g,g.turn,botAction(g));
  }
 }else return this.schedule();
 await this.save();this.broadcast();});}
}
export default {async fetch(req,env){
 const u=new URL(req.url);const path=u.pathname;
 if(path==='/api/health')return json({status:'ok',version:3,release:9,telegramConfigured:!!(env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_WEBHOOK_SECRET)});
 if(path==='/api/telegram/webhook')return telegramWebhook(req,env);
 if(path==='/api/config')return json({botUsername:'reghabathokmbot',telegramOnly:env.TELEGRAM_ONLY==='1'});
 if(path==='/api/packs')return json(packs);
 if(['/api/rooms','/api/queue','/api/wallet'].includes(path)&&req.method==='POST'){
  let b,raw;try{raw=await req.json();b=await identity(raw,env)}catch(e){return json({error:e.message},401)}
  if(path==='/api/wallet'){
   if(['sell','sales','decide'].includes(raw.action)){
    if(!b.telegramId||!await telegramSignature(raw.initData,env.TELEGRAM_BOT_TOKEN))return json({error:'بازی را از داخل تلگرام دوباره باز کن.'},403);
    if(raw.action!=='sell'&&!await admin(b,env))return json({error:'دسترسی ندارید'},403);
    return call(env,'sales8','sales',{action:raw.action,account:b.account,op:raw.op,amount:raw.amount,status:raw.status})
   }
   if(['adjust','admin','sell','sales','decide'].includes(raw.action)&&!await telegramSignature(raw.initData,env.TELEGRAM_BOT_TOKEN))return json({error:'از آخرین نسخه تلگرام وارد شوید.'},403);
   return profiles(env,b,raw)
  }
  if(!Number.isSafeInteger(b.fee)||b.fee<0||b.fee>1000000||path==='/api/queue'&&![0,100,500,1000].includes(b.fee))return json({error:'ورودی نامعتبر'},400);
  if(!await canEnter(env,b))return json({error:'برای میز سکه‌ای با تلگرام وارد شو و موجودی را بررسی کن.'},409);
  if(path==='/api/queue')return call(env,'queue:'+b.mode+':'+b.fee,'queue',b);
  return json(await create(env,b))
 }
 const m=path.match(/^\/api\/rooms\/(\d{6})\/(join|connect|watch)$/);
 if(m){const [,code,op]=m;const target=new URL('https://room.internal/'+op);target.search=u.search;const stub=env.ROOMS.get(env.ROOMS.idFromName(code));if(op==='watch')return stub.fetch(new Request(target));if(op==='join'){if(req.method!=='POST')return json({error:'روش درخواست نامعتبر'},405);let b;try{b=await identity(await req.json(),env);}catch(e){return json({error:e.message},401);}return stub.fetch(new Request(target,{method:'POST',body:JSON.stringify(b)}));}return stub.fetch(new Request(target,req));}
 if(path.startsWith('/api/'))return json({error:'مسیر نامعتبر'},404);
 return env.ASSETS.fetch(req);
}};

async function sales8(room,b){
 const store=room.state.storage,bank=(a,data)=>call(room.env,'wallet:'+a,'wallet',data);
 if(b.action==='sell'){
  if(!/^[0-9a-f-]{36}$/.test(b.op)||!Number.isSafeInteger(b.amount)||b.amount<1000)return json({error:'درخواست نامعتبر'},400);
  const key='pending:'+b.op;
  if(await store.get(key))return json({error:'درخواست تکراری'},409);
  await store.put(key,b.account);
  const r=await bank(b.account,{action:'reserve',amount:b.amount,op:b.op});
  if(!r.ok)await store.delete(key);
  return r
 }
 if(b.action==='decide'){
  const key='pending:'+b.op,a=await store.get(key);
  if(!a)return json({error:'درخواست یافت نشد'},404);
  const r=await bank(a,{action:'resolve',op:b.op,status:b.status,owner:b.account});
  if(r.ok)await store.delete(key);
  return r
 }
 const rows=[];
 for(const [key,a] of await store.list({prefix:'pending:',limit:25})){
  const r=await bank(a,{action:'profile'});
  if(!r.ok)return r;
  const w=await r.json();
  if(w.sale?.status==='pending'&&key==='pending:'+w.sale.id)rows.push({...w.sale,name:w.name,code:w.code});
  else await store.delete(key)
 }
 return json({rows:rows.sort((a,b)=>a.at-b.at)})
}

// The directory serializes registration from private chats and signed Mini App launches.
async function registerMember(room,b){
 const s=room.state.storage;
 if(!b.lookup&&/^tg-[1-9]\d*$/.test(b.account)&&/^[a-f0-9]{12}$/.test(b.code)){
  const id=b.account.slice(3),key='user:'+b.code;
  if(await admin({telegramId:id},room.env)){
   if(await s.get('notifyOwner')!==id){
    await s.put('notifyOwner',id);
    await s.setAlarm(Date.now()+500)
   }
  }else if(!await s.get(key)){
   const now=Date.now();
   if(!await s.getAlarm())await s.setAlarm(now+500);
   await s.put({[key]:b.account,['join:'+now+':'+id]:{id,code:b.code,at:now,name:b.name||'بازیکن'}})
  }
 }
 return directory(s,b)
}
export async function sendMembership(room,fetcher=fetch){
 const s=room.state.storage;
 const jobs=await s.list({prefix:'join:',limit:2});
 if(!jobs.size)return;
 const [key,user]=jobs.entries().next().value;
 let owner=room.env.OWNER_TELEGRAM_ID||await s.get('notifyOwner');
 if(!owner){
  const cursor=await s.get('notifyCursor');
  const page=await s.list({prefix:'user:',limit:100,...(cursor?{startAfter:cursor}:{})});
  let last;
  for(const [k,a] of page){
   last=k;
   if(await admin({telegramId:a.slice(3)},room.env)){owner=a.slice(3);await s.put('notifyOwner',owner);break}
  }
  if(!owner){
   if(page.size===100){await s.put('notifyCursor',last);await s.setAlarm(Date.now()+1500)}
   return
  }
 }
 if(!await admin({telegramId:owner},room.env))return;
 const name=user.name.replace(/[\r\n\u202a-\u202e\u2066-\u2069]/g,' ');
 const text=['👤 عضو جدید رقابت حکم',name,'شناسه تلگرام  '+user.id,'شناسه بازی  '+user.code,new Date(user.at).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})].join('\n');
 try{
  await botAPI(room.env.TELEGRAM_BOT_TOKEN,'sendMessage',{chat_id:owner,text,link_preview_options:{is_disabled:true}},fetcher)
 }catch{
  const tries=(user.tries||0)+1;
  await s.put(key,{...user,tries});
  await s.setAlarm(Date.now()+Math.min(3600000,5000*2**Math.min(tries,10)));
  return
 }
 await s.delete(key);
 if(jobs.size>1)await s.setAlarm(Date.now()+1250)
}
