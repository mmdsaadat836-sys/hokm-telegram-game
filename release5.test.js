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
 storage={get:async k=>structuredClone(this.data.get(k)),put:async(k,v)=>this.data.set(k,structuredClone(v)),setAlarm:async t=>this.at=t,deleteAll:async()=>this.data.clear(),deleteAlarm:async()=>{}};
 blockConcurrencyWhile(f){this.ready=f()}getWebSockets(){return this.sockets}
}
test('wallet once daily, price integrity, no double charge',async()=>{
 const ctx=new Ctx(),op=async(day,body={})=>(await wallet(ctx.storage,body,day*86400000)).json();
 assert.equal((await op(1)).balance,100);assert.equal((await op(2)).balance,110);assert.equal((await op(2)).balance,110);
 const b={action:'buy',pack:0,price:0};assert.ok((await op(2,b)).error);
 for(let i=3;i<=41;i++)await op(i);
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
