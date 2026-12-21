import http from 'node:http';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHmac} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const wsServer=process.env.HOKM_TEST_WS_ADAPTER ? require(process.env.HOKM_TEST_WS_ADAPTER).wsServer : require('ws').WebSocketServer;
const {default:worker,Room}=await import(pathToFileURL(process.cwd()+'/worker.js'));
const bot='123456:fake-local-browser-test';
class State{
 data=new Map();sockets=[];timer=null;
 storage={get:async k=>structuredClone(this.data.get(k)),put:async(k,v)=>this.data.set(k,structuredClone(v)),setAlarm:async at=>{clearTimeout(this.timer);if(at-Date.now()<30000)this.timer=setTimeout(()=>this.room.alarm(),Math.max(1,at-Date.now()));},deleteAll:async()=>this.data.clear(),deleteAlarm:async()=>clearTimeout(this.timer)};
 blockConcurrencyWhile(f){this.ready=f();}getWebSockets(){return this.sockets;}
}
const rooms=new Map();
const env={TELEGRAM_ONLY:'1',TELEGRAM_BOT_TOKEN:bot,ROOMS:{idFromName:s=>s,get(s){if(!rooms.has(s)){const ctx=new State(),room=new Room(ctx);ctx.room=room;rooms.set(s,{ctx,room});}const {ctx,room}=rooms.get(s);return{fetch:async(a,b)=>{await ctx.ready;return room.fetch(a instanceof Request?a:new Request(a,b));}};}},ASSETS:{fetch:async()=>new Response(await fs.readFile('public/index.html'),{headers:{'content-type':'text/html;charset=utf-8'}})}};
const server=http.createServer(async(req,res)=>{try{const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);const response=await worker.fetch(new Request('http://127.0.0.1:'+server.address().port+req.url,{method:req.method,headers:req.headers,...(body.length?{body}:{})}),env);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch(e){res.writeHead(500);res.end('error');console.error(e);}});
const wss=new wsServer({noServer:true});
server.on('upgrade',(req,socket,head)=>{const u=new URL(req.url,'http://local');const code=u.pathname.split('/')[3];const entry=rooms.get(code);const p=entry?.room.data?.players.find(x=>x.token===u.searchParams.get('token'));if(!p){socket.destroy();return;}wss.handleUpgrade(req,socket,head,ws=>{const attachment={id:p.id};ws.deserializeAttachment=()=>attachment;entry.ctx.sockets.push(ws);ws.on('message',x=>entry.room.webSocketMessage(ws,x.toString()));ws.on('close',()=>entry.room.webSocketClose(ws));entry.room.broadcast();});});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
function sign(id){const user={id,first_name:'بازیکن '+id};const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});const check=[...params].sort().map(([k,v])=>k+'='+v).join('\n');params.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(bot).digest()).update(check).digest('hex'));return {user,initData:params.toString()};}

const clients=[];
const wait=async f=>{for(let i=0;i<500;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error("timeout");};
try{
 let code;
 for(let id=1;id<=4;id++){
  const r=await fetch(base+(id===1?'/api/rooms':'/api/rooms/'+code+'/join'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({initData:sign(id).initData})});assert.equal(r.status,200);
  const d=await r.json();code=code||d.code;
  const c={msgs:[],socket:new WebSocket(base.replace('http:','ws:')+'/api/rooms/'+code+'/connect?token='+d.token)};
  c.socket.addEventListener('message',e=>c.msgs.push(JSON.parse(e.data)));clients.push(c);await wait(()=>c.msgs.length);
 }
 await wait(()=>clients[0].msgs.at(-1)?.players?.filter(p=>p.online).length===4);
 clients[0].socket.send(JSON.stringify({type:'start'}));await wait(()=>clients.every(c=>c.msgs.at(-1)?.game?.stage==='trump'));
 const g=rooms.get(code).room.data.game;
 clients[g.hakem].socket.send(JSON.stringify({type:'trump',s:0}));await wait(()=>clients.every(c=>c.msgs.at(-1)?.game?.stage==='play'));
 for(let i=0;i<4;i++){const p=g.turn,hand=g.hands[p],lead=g.trick[0]?.card.s,c=hand.find(x=>x.s===lead)||hand[0];clients[p].socket.send(JSON.stringify({type:'play',id:c.id}));await wait(()=>g.stage==='collect'||g.trick.length===i+1);}
 await wait(()=>clients.every(c=>c.msgs.at(-1)?.game?.stage==='play'&&c.msgs.at(-1)?.game?.tricks.reduce((a,b)=>a+b,0)===1));
 for(const c of clients){assert.equal(c.msgs.at(-1).game.hand.length,12);assert.ok(!c.msgs.at(-1).game.hands);}
 console.log('PASS 4 actual local WebSocket connections: signed Telegram login, host start, trump selection, four-card trick & score synchronization');
}finally{for(const c of clients)c.socket.close();wss.close();server.close();for(const x of rooms.values())clearTimeout(x.ctx.timer);}
