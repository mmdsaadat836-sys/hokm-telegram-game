import {playerIdentity} from './telegram.js';
import {newRound} from './game.js';
import {round520} from './five.js';
export const packs=[
 ['کری‌خوان',500,['شروع کنیم یا هنوز گرم نکردی؟','یه دست هم برای ما بذار!','من تازه رسیدم، تو چرا خسته‌ای؟','پیک اومد، سکوت شد!','حاکم کی بود یادم رفت!','این دست رو قاب بگیر','کارت خوب داری، حیف شد!','هنوز به برگشت امیدوارم، برای تو!','این یکی رو یادداشت کن','یه لبخند بزن، بازیه!']],
 ['استاد کل‌کل',1000,['بچه هنوز این‌کاره نیستی!','اومدی بازی کنی یا تماشا؟','این همه فکر کردی همینو انداختی؟','با من بازی داری، حواست هست؟','زوده واسه جشن گرفتن','من جای تو بودم یه دور تمرین می‌کردم','حریفی یا طرفدارمی؟','کارتاتو بده من برات بازی کنم!','آروم‌تر، داری به ما کمک می‌کنی','این نقشه بود یا اشتباه شد؟']],
 ['اعصاب‌خردکن',2000,['اینترنتت ضعیفه یا بازیت؟','بخش آموزشی از منوی اصلیه!','کاش اندازه کریت بازی می‌کردی','حریفت منم، چرا با یارت می‌جنگی؟','به کارتات فرصت دفاع بده!','با این فرمون تا فردا اینجاییم','تیمت خبر داره با مایی؟','بزرگ‌ترین رقیبت تصمیمات خودته','هر چی رشته کردی پیک شد','سکوتت از بازیت قوی‌تره!']],
 ['سلطان کری',5000,['تاجو بذار زمین، سنگینه برات','این میز برات یه سایز بزرگه','ببرمت یا هنوز حرف داری؟','شانس هم ازت قطع امید کرد','تو حاکمی؟ پس چرا من دستور می‌دم؟','کوت شدی نگو مهمون بودم!','دستت خوب بود، صاحبش نه!','با این بازی داور هم یارته کمته','یه عکس بگیر، دیگه همچین دستی نمیاد','کلاس تمومه، مشقاتو بنویس!']]
].map(([title,price,lines])=>({title,price,lines}));
const first='Alex Liam Noah Oliver Leo Amir Sam Max Luca Henry James Mason Ben Owen Theo Ryan Finn Jack Kai Adam Aria Mia Emma Eva Ella Luna Nora Lily Ava Sofia Grace Mila Chloe Rose Ruby Zara Maya Sara Nina Ivy Eli David Dean Dylan Jacob John Hugo Ethan Luke Bella'.split(' ');
export const names=first.flatMap(x=>'West Cole Hill Lane Stone Bell Hart Fox Ray Reed'.split(' ').map(y=>x+' '+y));
export const json=(d,status=200)=>Response.json(d,{status,headers:{'cache-control':'no-store'}});
export const call=(env,k,path,data)=>env.ROOMS.get(env.ROOMS.idFromName(k)).fetch('https://room.internal/'+path,{method:'POST',body:JSON.stringify(data)});
export function person(b){return {id:crypto.randomUUID(),token:crypto.randomUUID()+crypto.randomUUID(),name:b.name,telegramId:b.telegramId||null,account:b.account,joined:Date.now()}}
export function bot(d){
 const used=new Set(d.players.map(p=>p.name));
 const pool=names.filter(n=>!used.has(n));
 return {bot:true,id:crypto.randomUUID(),name:pool[Math.floor(Math.random()*pool.length)]};
}
export function fill(d){while(d.players.length<4)d.players.push(bot(d))}
export function start(d,next=false){
 const g=next&&d.game?.stage==='end'?d.game:null;
 if(!g){d.match=crypto.randomUUID();d.banter={};delete d.recorded}
 d.votes=[];d.replay=null;d.game=d.mode==='520'?round520(g):g?newRound(g.score,g.hakem):newRound();
 delete d.until;
}
export async function identity(b,env){
 const user=await playerIdentity(b,env);
 const account=user.telegramId?'tg-'+user.telegramId:/^[a-f0-9-]{36}$/.test(b.guest||'')?'web-'+b.guest:null;
 return {...user,account,fee:b.fee??0,mode:b.mode==='520'?'520':'hokm',seat:b.seat};
}
export async function wallet(storage,b,now=Date.now()){
 
 let w=await storage.get('wallet'),dirty=!w;
 if(w&&!w.reset7){
  const old=w.balance;
  const backup=structuredClone(w);
  w.balance=0;w.reset7=true;
  if(old)w.history.unshift({amount:-old,label:'صفرسازی نسخه ۷',at:now});
  await storage.put({'backup-v6':backup,wallet:w});dirty=true;
 }
 if(!w)w={reset7:true,balance:0,owned:[],history:[],ref:b.ref||null};
 if(!w.code){w.code=crypto.randomUUID().replaceAll('-','').slice(0,12);w.wins=0;w.losses=0;w.points=0;w.invites=0;w.recent=[];dirty=true}
 if(b.name&&w.name!==b.name){w.name=b.name;dirty=true}
 const {ref,...visible}=w;
 if(b.action==='admin')return json(visible);
 if(b.action==='adjust'&&(!Number.isSafeInteger(b.amount)||!b.amount||Math.abs(b.amount)>1000000||!b.reason?.trim?.()||!/^[-a-f0-9]{36}$/.test(b.op)))return json({error:'مقدار یا دلیل نامعتبر'},400);
 if(['entry','return'].includes(b.action)&&(!Number.isSafeInteger(b.fee)||b.fee<1||!b.op))return json({error:'ورودی نامعتبر'},400);
 const event=['entry','return','adjust','reward','finish'].includes(b.action)?b.action+':'+b.op:null;
 if(event&&await storage.get(event))return json({...visible,inviter:b.action==='finish'&&w.first===b.op?ref:null});
 function add(amount,label){w.balance+=amount;w.history.unshift({amount,label,at:now});w.history.length=Math.min(w.history.length,40);dirty=true}
 if(b.action==='reserve'){
  if(!Number.isSafeInteger(b.amount)||b.amount<1000||b.amount>w.balance)return json({error:'حداقل ۱۰۰۰ سکه و حداکثر موجودی آزاد را وارد کن.'},400);
  if(w.sale?.status==='pending'||await storage.get('sale:'+b.op))return json({error:'این درخواست قبلاً ثبت شده یا درخواست دیگری در انتظار است.'},409);
  w.sale={id:b.op,amount:b.amount,at:now,status:'pending'};
  add(-b.amount,'رزرو برای درخواست فروش');
  await storage.put({wallet:w,['sale:'+b.op]:true});dirty=false
 }
 if(b.action==='resolve'){
  const s=w.sale;
  if(!s||s.id!==b.op||s.status!=='pending'||!['approved','rejected'].includes(b.status))return json({error:'درخواست فعال نیست.'},409);
  s.status=b.status;s.updated=now;
  if(s.status==='rejected')add(s.amount,'برگشت سکه · رد درخواست');
  else add(0,'تأیید فروش '+s.amount+' سکه توسط مدیر');
  await storage.put({wallet:w,['sale:'+s.id]:{...s,owner:b.owner}});dirty=false
 }
 if(b.action==='entry'){
  if(w.balance<b.fee)return json({error:'سکه کافی نیست'},409);
  add(-b.fee,'ورودی مسابقه');
 }
 if(b.action==='return'){
  if(!await storage.get('entry:'+b.op))return json({error:'پرداخت یافت نشد'},409);
  add(b.fee,'بازگشت ورودی');
 }
 if(b.action==='adjust'){
  if(w.balance+b.amount<0)return json({error:'موجودی کافی نیست'},409);
  add(b.amount,'اصلاح مدیریت · '+b.reason.trim().slice(0,64));
 }
 if(b.action==='reward'){w.invites++;add(50,'دعوت موفق')}
 if(b.action==='finish'){
  w.first??=b.op;w[b.result.won?'wins':'losses']++;
  w.points=Math.max(0,w.points+b.result.change);
  w.recent=[{...b.result,at:now},...w.recent].slice(0,10);dirty=true;
 }
 if(b.action==='buy'){
  const i=b.pack;
  if(!Number.isInteger(i)||!packs[i])return json({error:'بسته نامعتبر'},400);
  if(!w.owned.includes(i)){
   if(w.balance<packs[i].price)return json({error:'سکه کافی نداری'},409);
   add(-packs[i].price,packs[i].title);w.owned.push(i)
  }
 }
 if(event)await storage.put({wallet:w,[event]:b.action==='adjust'?{owner:b.owner,amount:b.amount,reason:b.reason.slice(0,64),at:now}:true});
 else if(dirty)await storage.put('wallet',w);
 const {ref:hidden,...out}=w;
 return json({...out,inviter:b.action==='finish'&&w.first===b.op?ref:null})
}
export async function create(env,b){
 for(let i=0;i<8;i++){
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
  const r=await call(env,code,'init',b);
  if(r.ok)return {code,...await r.json()}
 }
 throw Error('اتاق ساخته نشد')
}
export async function enqueue(room,b){
 const store=room.state.storage;
 const last=await store.get('queue');
 if(last?.until>Date.now()){
  const r=await call(room.env,last.code,'join',{...b,world:true});
  if(r.ok)return json({code:last.code,...await r.json()});
 }
 const until=Date.now()+60000;
 const data=await create(room.env,{...b,world:true,until});
 await store.put('queue',{code:data.code,until});return json(data)
}

export async function canEnter(env,b){
 if(!b.fee)return true;
 if(!b.telegramId||!b.account)return false;
 const r=await call(env,'wallet:'+b.account,'wallet',{});
 return r.ok&&(await r.json()).balance>=b.fee;
}
export async function begin(room){
 const d=room.data;
 if(!d.fee){start(d);return true}
 const op=crypto.randomUUID(),charged=[];
 try{
  for(const p of d.players.filter(p=>!p.bot)){
   const r=await call(room.env,'wallet:'+p.account,'wallet',{action:'entry',op,fee:d.fee});
   if(!r.ok)throw Error('موجودی کافی نیست');
   charged.push(p)
  }
 }catch{
  for(const p of charged)await call(room.env,'wallet:'+p.account,'wallet',{action:'return',op,fee:d.fee});
  for(const ws of room.sockets())room.send(ws,{type:'error',message:'شروع نشد. موجودی همه بازیکنان را بررسی کنید.'});
  if(d.world&&!d.game){d.cancelled=true;delete d.until}
  d.votes=[];return false
 }
 start(d);return true
}
