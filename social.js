import {call,json} from './club.js';
export async function admin(user,env){
 if(!user.telegramId)return false;
 if(env.OWNER_TELEGRAM_ID)return user.telegramId===env.OWNER_TELEGRAM_ID;
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hokm-owner:'+user.telegramId));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')==='c81b9479075b27a870fc47a68b27543b636f6083390bcd23b005b2cfcb3bc294';
}
export async function directory(store,b){
 if(!/^[a-f0-9]{12}$/.test(b.code||''))return json({error:'شناسه نامعتبر'},400);
 const key='user:'+b.code;
 if(b.lookup)return json({account:await store.get(key)});
 if(b.account&&b.account.startsWith('tg-')){
  if(!await store.get(key))await store.put(key,b.account);
  if(b.ranked){
   await store.put('rating:'+b.code,b.points);
   let board=await store.get('board')||[];
   board=board.filter(x=>x.code!==b.code);
   board.push({code:b.code,points:b.points});
   board.sort((a,c)=>c.points-a.points||a.code.localeCompare(c.code));
   await store.put('board',board.slice(0,100));
  }
 }
 const board=await store.get('board')||[];
 let rank=board.findIndex(x=>x.code===b.code)+1;
 if(!rank&&store.list&&await store.get('rating:'+b.code)!==undefined){
  let cursor;rank=1;
  do{
   const page=await store.list({prefix:'rating:',limit:500,...(cursor?{startAfter:cursor}:{})});
   for(const [k,n] of page){cursor=k;if(n>b.points||n===b.points&&k<'rating:'+b.code)rank++}
   if(page.size<500)break;
  }while(cursor);
 }
 return json({board,rank});
}
async function request(env,key,path,data){
 const r=await call(env,key,path,data);
 if(!r.ok)throw Error('ذخیره نتیجه انجام نشد');
 return r.json()
}
export async function profiles(env,b,raw){
 if(!b.account)return json({error:'نشست معتبر لازم است'},401);
 if(raw.action==='admin'||raw.action==='adjust'){
  if(!await admin(b,env))return json({error:'دسترسی ندارید'},403);
  const {account}=await request(env,'directory','directory',{lookup:true,code:raw.code});
  if(!account)return json({error:'بازیکن پیدا نشد'},404);
  return call(env,'wallet:'+account,'wallet',{action:raw.action,amount:raw.amount,op:raw.op,reason:raw.reason,owner:b.telegramId});
 }
 let ref=null;
 if(b.telegramId){
  const start=new URLSearchParams(raw.initData).get('start_param')||'';
  if(/^ref_[a-f0-9]{12}$/.test(start)){
   const {account}=await request(env,'directory','directory',{lookup:true,code:start.slice(4)});
   if(account!==b.account)ref=account;
  }
 }
 const r=await call(env,'wallet:'+b.account,'wallet',{action:raw.action==='buy'?'buy':'profile',pack:raw.pack,ref,name:b.name});
 if(!r.ok)return r;
 const w=await r.json();
 const {board,rank}=b.telegramId?await request(env,'directory','directory',{code:w.code,account:b.account,name:b.name,points:w.points}):{board:[],rank:0};
 return json({...w,board,rank,admin:await admin(b,env),verified:!!b.telegramId})
}
export async function recordMatch(env,d){
 const people=d.players.filter(x=>!x.bot);
 await Promise.all(people.map(async p=>{
  if(!p.account)return;
  const won=d.players.indexOf(p)%2===d.game.winner;
  const ranked=!!(d.world&&p.telegramId);
  const result={won,mode:d.mode||'hokm',world:!!d.world,change:ranked?(won?1:-1)*(people.length===4?30:10):0};
  const w=await request(env,'wallet:'+p.account,'wallet',{action:'finish',op:d.match,result});
  if(w.inviter&&p.telegramId)await request(env,'wallet:'+w.inviter,'wallet',{action:'reward',op:p.telegramId});
  if(ranked)await request(env,'directory','directory',{code:w.code,account:p.account,ranked:true,points:w.points});
 }))
}
