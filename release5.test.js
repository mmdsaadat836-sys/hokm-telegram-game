import test from 'node:test';
import assert from 'node:assert/strict';
import {round520,valid520,best,botAction,score520} from './five.js';
import {action,collect,view} from './game.js';
import {wallet,packs,names} from './club.js';
import worker,{Room} from './worker.js';
test('520: deal, bids, joker deadline, suit, white beats black',()=>{
 let g=round520();
 assert.equal(new Set(g.hands.flat().map(c=>c.id)).size,52);
 assert.equal(g.hands.flat().filter(c=>c.s===0).length,13);
 for(let n of [2,2,3,3])action(g,g.turn,{type:'bid',n});
 assert.equal(g.stage,'redeal');
 const b={s:4,r:15},w={s:5,r:16},a={s:0,r:14},d={s:2,r:9};
 g.hands[0]=[a,b,d,w];g.stage='play';g.turn=0;
 assert.deepEqual(valid520(g,0),[b]);action(g,0,{type:'play',id:b.id});
 assert.ok(g.black&&g.trick[0].card.burn);
 assert.equal(best([{card:a},{card:{s:4,r:15}},{card:w}],0).card,w);
 g.hands[0]=[a,d,w];g.black=false;g.trick=[{card:d}];assert.deepEqual(valid520(g,0),[d]);
 g.hands[0]=[w];g.black=true;g.trick=[];assert.deepEqual(valid520(g,0),[w]);
});
test('520: full games never stall',()=>{
 for(let i=0;i<25;i++){
 let g=round520(),moves=0;
 while(g.stage!=='finished'){
 assert.ok(++moves<30000);
 if(g.stage==='redeal'||g.stage==='end'){g=round520(g,g.stage==='redeal');continue}
 if(g.stage==='collect'){collect(g);continue}
 let p=g.turn,m=botAction(g);if(g.stage==='play')assert.ok(view(g,p).legal.includes(m.id));
 action(g,p,m)
 }
 assert.equal(g.log.length>0,true)
 }
});
test('first contract and mandatory eight, penalty and no overtricks',()=>{
 for(const done of [true,false]){
 let g={score:[470,490],eight:[done,true],met:[0],target:[7,5],tricks:[7,6],log:[]};
 score520(g,1);assert.deepEqual(g.score,[540,540]);assert.equal(g.winner,done?0:1)
 }
 let g={score:[0,0],eight:[false,false],met:[],target:[8,8],tricks:[8,5],log:[]};score520(g,0);
 assert.deepEqual(g.score,[80,-80]);assert.ok(g.eight[0])
});
class Ctx{
 data=new Map();sockets=[];
 storage={getAlarm:async()=>this.at,get:async k=>structuredClone(this.data.get(k)),put:async(k,v)=>typeof k==='object'?Object.entries(k).forEach(([key,val])=>this.data.set(key,structuredClone(val))):this.data.set(k,structuredClone(v)),setAlarm:async t=>this.at=t,deleteAll:async()=>this.data.clear(),deleteAlarm:async()=>{}};
 blockConcurrencyWhile(f){this.ready=f()}getWebSockets(){return this.sockets}
}
test('wallet no free daily coins, price integrity, no double charge',async()=>{
 const ctx=new Ctx(),op=async(day,body={})=>(await wallet(ctx.storage,body,day*86400000)).json();
 assert.equal((await op(1)).balance,0);assert.equal((await op(2)).balance,0);assert.equal((await op(2)).balance,0);
 const b={action:'buy',pack:0,price:0};assert.ok((await op(2,b)).error);
 for(let i=1;i<=10;i++)await op(3,{action:'reward',op:String(i)});
 assert.equal((await op(41,b)).balance,0);assert.deepEqual((await op(41,b)).owned,[0]);
 assert.ok(packs.every(p=>p.lines.length===10));assert.equal(new Set(names).size,500);
});
const map=new Map(),env={ROOMS:{idFromName:x=>x,get(k){
 if(!map.has(k))map.set(k,new Room(new Ctx(),env));
 let room=map.get(k);return {fetch:async(a,b)=>{await room.state.ready;return room.fetch(a instanceof Request?a:new Request(a,b))}}
}}};
const post=async(path,b)=>worker.fetch(new Request('https://example.org/api/'+path,{method:'POST',body:JSON.stringify(b)}),env);
const connect=(r,p)=>{let s={readyState:1,deserializeAttachment:()=>({id:p.id}),send:m=>s.msg=JSON.parse(m)};r.state.sockets.push(s);return s};
test('private seats, server bots, pack ownership, legal plays',async()=>{
 const guest=crypto.randomUUID();
 let {code}=await(await post('rooms',{guest,mode:'520'})).json(),r=map.get(code),d=r.data;
 assert.equal(d.players.filter(p=>p.bot).length,3);
 assert.ok((await post('rooms/'+code+'/join',{seat:'mate',name:'mate'})).ok);
 assert.equal(d.players[2].name,'mate');
 assert.equal((await post('rooms/'+code+'/join',{seat:'mate'})).status,409);
 let s=connect(r,d.players[0]);connect(r,d.players[2]);
 await r.webSocketMessage(s,'{"type":"start"}');
 const phrase=JSON.stringify({type:'phrase',index:0,pack:0});
 await r.webSocketMessage(s,phrase);assert.equal(s.msg.type,'error');
 map.get('wallet:web-'+guest).state.data.get('wallet').owned.push(0);d.players[0].emoteAt=0;
 await r.webSocketMessage(s,phrase);assert.equal(s.msg.type,'phrase');
 for(let i=0;i<130&&d.game.stage!=='end';i++){
 d.game.deadline=Date.now()-1;if(d.game.stage==='collect')d.game.collectAt=0;
 await r.alarm()
 }
 assert.equal(d.game.stage,'end')
});
test('independent queues and one minute autofill',async()=>{
 let join=async mode=>(await(await post('queue',{mode,guest:crypto.randomUUID()})).json()).code;
 let code=await join('520');assert.equal(await join('520'),code);assert.notEqual(await join('hokm'),code);
 let r=map.get(code);for(let p of r.data.players)connect(r,p);
 assert.ok(r.data.until>Date.now()+58000);r.data.until=Date.now()-1;await r.alarm();
 assert.equal(r.data.players.filter(p=>p.bot).length,2);assert.equal(r.data.game.stage,'bid')
});
import {think,remember,reaction} from './five.js';
import {profiles,recordMatch} from './social.js';
test('decision uses only own cards, partner winning, remembers public void, thinks longer',()=>{
 const card=(s,r)=>({s,r,id:s*20+r});
 const h=[card(2,9),card(2,14),card(2,11)];
 const g={stage:'play',turn:0,hands:[h],trump:0,tricks:[1,2],trick:[{p:1,card:card(2,5)},{p:2,card:card(2,12)},{p:3,card:card(3,7)}]};
 for(const i of [1,2,3])Object.defineProperty(g.hands,i,{get(){throw Error('private hand')}})
 assert.equal(botAction(g).id,49);
 const slow=think(g,1,()=>.5);
 g.hands[0]=[h[0]];assert.ok(think(g,1,()=>.5)<slow);
 g.trick.push({p:0,card:h[0]});remember(g);assert.equal(g.memory.void[3],4);
 assert.equal(g.memory.seen.length,4);
});
test('reaction only on events with silence and no duplicates',()=>{
 const g={trump:0,tricks:[0,0],trick:[2,3,4,5].map((r,p)=>({p,card:{s:1,r}}))};
 const players=g.trick.map(()=>({bot:true,style:1})),mem={};
 const say=t=>reaction(g,players,mem,packs,t,()=>0);
 assert.equal(say(1),null);g.trick[3].card.s=0;
 const a=say(2);assert.ok(a);assert.equal(say(15000),null);assert.notEqual(say(22000).text,a.text);
});
test('bid clock is thirty seconds',()=>{
 let g=round520();for(let i=0;i<4;i++){assert.ok(g.deadline-Date.now()>29000);action(g,g.turn,{type:'bid',n:3})}
 assert.ok(g.deadline-Date.now()<=10000)
});
test('only verified owner adjusts, invite and match replay safe',async()=>{
 const user=i=>({account:'tg-'+i,telegramId:''+i,name:'user'+i});
 const read=async(i,b={})=>(await profiles(env,user(i),b)).json();
 const a=await read(300);
 const b=await read(301,{initData:'start_param=ref_'+a.code});
 const d={match:crypto.randomUUID(),players:[user(301)],world:true,game:{winner:0}};
 await recordMatch(env,d);await recordMatch(env,d);d.match=crypto.randomUUID();await recordMatch(env,d);
 assert.equal((await read(300)).balance,50);
 assert.equal((await read(301)).wins,2);
 let request={action:'adjust',op:crypto.randomUUID(),reason:'test',amount:100,code:b.code};
 assert.equal((await profiles(env,user(302),request)).status,403);
 env.OWNER_TELEGRAM_ID='302';await read(302,request);await read(302,request);
 assert.equal((await read(301)).balance,100);delete env.OWNER_TELEGRAM_ID;
});
test('rematch requires each human once; bots auto accept',async()=>{
 const {code}=await(await post('rooms',{name:'a'})).json();
 await post('rooms/'+code+'/join',{name:'b'});
 const r=map.get(code),d=r.data,a=connect(r,d.players[0]),b=connect(r,d.players[1]);
 await r.webSocketMessage(a,'{"type":"start"}');
 d.game.stage='finished';
 const id=d.match;
 await r.webSocketMessage(a,'{"type":"again"}');await r.webSocketMessage(a,'{"type":"again"}');
 assert.equal(d.match,id);assert.equal(d.votes.length,1);
 await r.webSocketMessage(b,'{"type":"again"}');assert.notEqual(d.match,id);assert.equal(d.game.stage,'trump')
});
test('one-time balance reset preserves backup and purchases',async()=>{
 const c=new Ctx();await c.storage.put('wallet',{balance:117,owned:[1],day:0,history:[]});
 const w=await(await wallet(c.storage,{})).json();assert.equal(w.balance,0);assert.equal((await c.storage.get('backup-v6')).balance,117);assert.deepEqual(w.owned,[1])
});
import {telegramWebhook} from './telegram.js';
import {begin,call} from './club.js';
test('bot start keyboard, admin isolation and menu replies',async()=>{
 for(const id of [77,78]){
 const messages=[];
 async function send(text){
 const req=new Request('https://example.org/api/telegram/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':'secret'},body:JSON.stringify({message:{chat:{type:'private',id},from:{id,first_name:'Ali'},text}})});
 const r=await telegramWebhook(req,{...env,OWNER_TELEGRAM_ID:'77',TELEGRAM_BOT_TOKEN:'fake',TELEGRAM_WEBHOOK_SECRET:'secret'},async(u,o)=>{messages.push(JSON.parse(o.body));return Response.json({ok:true,result:true})});
 assert.equal(r.status,200)
 }
 await send('/start');assert.equal(messages.length,2);assert.match(messages[0].text,/رتبه جهانی/);
 const rows=messages[0].reply_markup.keyboard.flat();assert.equal(rows.some(x=>x.text.includes('مدیریت')),id===77);
 for(const x of rows)await send(x.text);
 assert.equal(messages.length,2+rows.length)
 }
});
test('fees refund failed starts and charge only people',async()=>{
 const bank=(k,b={})=>call(env,'wallet:'+k,'wallet',b).then(r=>r.json());
 await bank('alice',{action:'reward',op:'ref1'});
 const room={env,sockets:()=>[],data:{fee:50,players:[{account:'alice'},{account:'bob'},{bot:true},{bot:true}]}};
 assert.equal(await begin(room),false);assert.equal((await bank('alice')).balance,50);
 await bank('bob',{action:'reward',op:'ref2'});
 assert.equal(await begin(room),true);assert.equal((await bank('alice')).balance,0);
 assert.equal((await bank('bob')).balance,0);
 assert.equal((await post('queue',{fee:51,name:'A'})).status,400)
});
test('sale inbox, approval, rejection and replay protection',async()=>{
 const account='tg-888',bank=b=>call(env,'wallet:'+account,'wallet',b).then(r=>r.json());
 const queue=b=>call(env,'sales8','sales',{account,...b});
 await bank({action:'adjust',amount:10000,reason:'test',op:crypto.randomUUID()});
 const store=map.get('sales8')|| (env.ROOMS.get('sales8'),map.get('sales8'));
 store.state.storage.delete=async k=>store.state.data.delete(k);
 store.state.storage.list=async({prefix})=>new Map([...store.state.data].filter(([k])=>k.startsWith(prefix)));
 assert.equal((await queue({action:'sell',op:crypto.randomUUID(),amount:999})).status,400);
 for(const status of ['rejected','approved']){
 const op=crypto.randomUUID(),sell={action:'sell',amount:10000,op};
 assert.ok((await queue(sell)).ok);
 assert.equal((await bank({})).balance,0);
 assert.equal((await queue(sell)).status,409);
 assert.equal((await (await queue({action:'sales'})).json()).rows[0].amount,10000);
 const cmd={action:'decide',status,op};
 assert.ok((await queue(cmd)).ok);
 assert.equal((await queue(cmd)).status,404);
 assert.equal((await bank({})).balance,status==='approved'?0:10000);
 assert.equal((await (await queue({action:'sales'})).json()).rows.length,0)
 }
 for(const action of ['sell','decide','sales'])assert.equal((await post('wallet',{action,guest:crypto.randomUUID()})).status,403)
});
test('bot timing one to three seconds, typical move near 1.5s',()=>{
 const g=round520();
 const times=Array.from({length:1001},(_,i)=>think(g,1,()=>i/1000));
 assert.ok(times[0]>=1000&&times.at(-1)<=3000&&Math.abs(times[500]-1500)<100)
});
import {sendMembership} from './worker.js';
test('only new members trigger a private owner alert, including after retry',async()=>{
 const c=new Ctx(),r=new Room(c,{OWNER_TELEGRAM_ID:'99',TELEGRAM_BOT_TOKEN:'fake'});
 await c.ready;
 c.storage.delete=async k=>c.data.delete(k);
 c.storage.list=async({prefix})=>new Map([...c.data].filter(([k])=>k.startsWith(prefix)));
 const register=id=>r.fetch(new Request('https://room.internal/directory',{method:'POST',body:JSON.stringify({name:'Ali',account:'tg-'+id,code:id.padStart(12,'0')})}));
 await c.storage.put('user:000000000011','tg-11');
 await register('11');await register('99');
 await Promise.all([register('22'),register('22')]);
 const messages=[],send=async(u,o)=>{messages.push(JSON.parse(o.body));return Response.json({ok:true})};
 await sendMembership(r,async()=>Response.json({ok:false},{status:429}));
 await sendMembership(r,send);await register('22');await sendMembership(r,send);
 assert.equal(messages.length,1);assert.equal(messages[0].chat_id,'99');assert.match(messages[0].text,/Ali.*22/s)
});
