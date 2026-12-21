import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifyTelegram, playerIdentity,telegramWebhook} from './telegram.js';
import worker,{Room} from './worker.js';
const fakeToken='123456:fake-test-token-not-real';
const now=Math.floor(Date.now()/1000);
function signed(id,age=0){
 const p=new URLSearchParams({auth_date:String(now-age),user:JSON.stringify({id,first_name:'بازیکن '+id}),start_param:'123456'});
 const check=[...p.entries()].sort(([a],[b])=>a<b?-1:1).map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(fakeToken).digest();p.set('hash',createHmac('sha256',secret).update(check).digest('hex'));return p.toString();
}
test('Telegram identity verifies signatures and rejects tampering, replay and guest mode when required',async()=>{
 const data=signed(42);assert.equal((await verifyTelegram(data,fakeToken)).telegramId,'42');
 await assert.rejects(verifyTelegram(data.replace('123456','654321'),fakeToken));
 await assert.rejects(verifyTelegram(signed(42,86401),fakeToken));
 await assert.rejects(playerIdentity({name:'guest'},{TELEGRAM_ONLY:'1'}));
 await assert.rejects(verifyTelegram(data+'&hash=bad',fakeToken));
});
test('webhook checks secret and responds to /start with a Mini App button',async()=>{
 const env={TELEGRAM_BOT_TOKEN:fakeToken,TELEGRAM_WEBHOOK_SECRET:'fake-secret'};
 const body=JSON.stringify({message:{chat:{id:123,type:'private'},text:'/start 012345'}});
 let sent;const fetcher=async(url,options)=>{sent=JSON.parse(options.body);return Response.json({ok:true,result:true});};
 const send=secret=>telegramWebhook(new Request('https://game.example/api/telegram/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':secret},body}),env,fetcher);
 assert.equal((await send('bad')).status,401);assert.equal(sent,undefined);
 assert.equal((await send('fake-secret')).status,200);assert.equal(sent.reply_markup.inline_keyboard[0][0].web_app.url,'https://game.example/?room=012345');
});
test('four verified Telegram accounts, no forged identity, same identity can reconnect without taking another seat',async()=>{
 const objects=new Map();
 class State{
  data={};sockets=[];storage={get:async k=>this.data[k],put:async(k,v)=>this.data[k]=structuredClone(v),setAlarm:async()=>{}};
  blockConcurrencyWhile(f){this.ready=f();}getWebSockets(){return this.sockets;}
 }
 const env={TELEGRAM_ONLY:'1',TELEGRAM_BOT_TOKEN:fakeToken,ROOMS:{idFromName:s=>s,get(s){if(!objects.has(s)){const ctx=new State();objects.set(s,{ctx,room:new Room(ctx)});}const {ctx,room}=objects.get(s);return{fetch:async(a,b)=>{await ctx.ready;return room.fetch(a instanceof Request?a:new Request(a,b));}};}}};
 const post=(path,id,initData=signed(id))=>worker.fetch(new Request('https://test'+path,{method:'POST',body:JSON.stringify({initData,name:'fake',telegramId:'999'})}),env);
 const host=await(await post('/api/rooms',1)).json();assert.ok(host.code);
 const path='/api/rooms/'+host.code+'/join';
 for(let i=2;i<=4;i++)assert.equal((await post(path,i)).status,200);
 assert.equal((await post(path,5)).status,409);
 const {room,ctx}=objects.get(host.code);
 assert.equal(room.data.players.length,4);assert.deepEqual(room.data.players.map(x=>x.telegramId),['1','2','3','4']);
 assert.equal((await post(path,2)).status,200);assert.equal(room.data.players.length,4);
 assert.equal((await post(path,9,'bad')).status,401);
 const sockets=room.data.players.map(p=>({readyState:1,id:p.id,received:[],deserializeAttachment(){return {id:this.id}},send(data){this.received.push(JSON.parse(data))},close(){this.readyState=3}}));
 ctx.sockets=sockets;await room.webSocketMessage(sockets[0],JSON.stringify({type:'start'}));const g=room.data.game;
 assert.equal(g.stage,'trump');await room.webSocketMessage(sockets[g.hakem],JSON.stringify({type:'trump',s:1}));
 for(let i=0;i<4;i++){const p=g.turn,h=g.hands[p],c=g.trick.length?h.find(c=>c.s===g.trick[0].card.s)||h[0]:h[0];await room.webSocketMessage(sockets[p],JSON.stringify({type:'play',id:c.id}));}
 assert.equal(g.stage,'collect');g.collectAt=Date.now()-1;await room.alarm();assert.equal(g.stage,'play');
 for(let p=0;p<4;p++){const snapshot=sockets[p].received.at(-1);assert.equal(snapshot.game.hand.length,12);assert.ok(!snapshot.game.hands);assert.ok(!JSON.stringify(snapshot).includes('telegramId'));}
});
