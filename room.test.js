import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{Room} from './worker.js';
class FakeState{
 sockets=[]; data=new Map();
 storage={get:async k=>structuredClone(this.data.get(k)),put:async(k,v)=>this.data.set(k,structuredClone(v)),setAlarm:async()=>{},deleteAll:async()=>this.data.clear(),deleteAlarm:async()=>{}};
 blockConcurrencyWhile(fn){this.ready=fn();}
 getWebSockets(){return this.sockets;}
}
class Socket{
 readyState=1;messages=[];constructor(id){this.id=id;}deserializeAttachment(){return {id:this.id};}send(m){this.messages.push(JSON.parse(m));}close(){this.readyState=3;}
}
test('room API creates private room, four seats, host starts, per-seat views, valid play and reconnect',async()=>{
 const objects=new Map();
 const env={ROOMS:{idFromName:s=>s,get(s){if(!objects.has(s)){const ctx=new FakeState();objects.set(s,{room:new Room(ctx),ctx});}const o=objects.get(s);return{fetch:async(a,b)=>{await o.ctx.ready;return o.room.fetch(a instanceof Request?a:new Request(a,b));}};}},ASSETS:{fetch:async()=>new Response('assets')}};
 const post=(path,name)=>worker.fetch(new Request('https://test'+path,{method:'POST',body:JSON.stringify({name})}),env);
 const host=await(await post('/api/rooms','A')).json();assert.match(host.code,/^\d{6}$/);
 for(const n of ['B','C','D'])assert.equal((await post('/api/rooms/'+host.code+'/join',n)).status,200);
 assert.equal((await post('/api/rooms/'+host.code+'/join','E')).status,409);
 const {room,ctx}=objects.get(host.code);const ws=room.data.players.map(p=>new Socket(p.id));ctx.sockets=ws;
 await room.webSocketMessage(ws[1],JSON.stringify({type:'start'}));assert.equal(ws[1].messages.at(-1).type,'error');
 await room.webSocketMessage(ws[0],JSON.stringify({type:'start'}));assert.equal(room.data.game.stage,'trump');
 const g=room.data.game;for(let p=0;p<4;p++){const snapshot=ws[p].messages.at(-1);assert.equal(snapshot.seat,p);assert.equal(snapshot.game.hand.length,p===g.hakem?5:0);assert.ok(!snapshot.game.hands);assert.ok(!JSON.stringify(snapshot).includes(host.token));}
 await room.webSocketMessage(ws[g.hakem],JSON.stringify({type:'trump',s:0}));
 for(let i=0;i<4;i++){let p=g.turn;let h=g.hands[p];let c=g.trick.length?h.find(c=>c.s===g.trick[0].card.s)||h[0]:h[0];await room.webSocketMessage(ws[p],JSON.stringify({type:'play',id:c.id}));}
 assert.equal(g.stage,'collect');g.collectAt=Date.now()-1;await room.alarm();assert.equal(g.stage,'play');assert.equal(g.tricks[0]+g.tricks[1],1);
 const resumed=new Room(ctx);await ctx.ready;assert.equal(resumed.data.game.tricks[0]+resumed.data.game.tricks[1],1);
});
