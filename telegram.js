const enc = new TextEncoder();
const hex = arr => [...new Uint8Array(arr)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function hmac(key, data) {
  const k=await crypto.subtle.importKey('raw',typeof key==='string'?enc.encode(key):key,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return crypto.subtle.sign('HMAC',k,enc.encode(data));
}
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
export async function verifyTelegram(initData,botToken,now=Date.now()){
  if(typeof initData!=='string'||initData.length>8192||!botToken)throw Error('ورود تلگرام در سرور تنظیم نشده است.');
  const p=new URLSearchParams(initData);const hash=p.get('hash');
  if(!/^[a-f0-9]{64}$/.test(hash||''))throw Error('هویت تلگرام نامعتبر است.');
  const keys=[...p.keys()];if(new Set(keys).size!==keys.length)throw Error('هویت تلگرام نامعتبر است.');
  p.delete('hash');const check=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
  const secret=await hmac('WebAppData',botToken);const expected=hex(await hmac(secret,check));
  if(!equal(hash,expected))throw Error('هویت تلگرام نامعتبر است.');
  const seconds=Number(p.get('auth_date'));const age=Math.floor(now/1000)-seconds;
  if(!Number.isSafeInteger(seconds)||age< -60||age>86400)throw Error('برای ورود مجدد، بازی را از تلگرام دوباره باز کنید.');
  let u;try{u=JSON.parse(p.get('user'));}catch{}
  if(!Number.isSafeInteger(u?.id)||u.id<=0)throw Error('شناسه تلگرام نامعتبر است.');
  return {telegramId:String(u.id),name:[u.first_name,u.last_name].filter(x=>typeof x==='string').join(' ').trim().slice(0,20)||'بازیکن'};
}
export async function playerIdentity(b,env){
  if(b?.initData)return verifyTelegram(b.initData,env.TELEGRAM_BOT_TOKEN);
  if(env.TELEGRAM_ONLY==='1')throw Error('از طریق ربات تلگرام وارد بازی شوید.');
  return {name:String(b?.name||'بازیکن').trim().slice(0,20)||'بازیکن'};
}
export async function botAPI(token,method,payload,fetcher=fetch){
  const res=await fetcher('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
  const d=await res.json().catch(()=>({}));if(!res.ok||!d.ok)throw Error('Telegram API failed: '+method+' ('+res.status+')');return d.result;
}
export async function telegramWebhook(req,env,fetcher=fetch){
  if(req.method!=='POST')return new Response('Method not allowed',{status:405});
  if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_WEBHOOK_SECRET)return new Response('Not configured',{status:503});
  if(!equal(req.headers.get('X-Telegram-Bot-Api-Secret-Token'),env.TELEGRAM_WEBHOOK_SECRET))return new Response('Unauthorized',{status:401});
  const update=await req.json().catch(()=>null);const msg=update?.message;
  if(msg?.chat?.type!=='private'||!Number.isSafeInteger(msg.chat.id)||typeof msg.text!=='string')return new Response('OK');
  const match=msg.text.match(/^\/(start|play)(?:@\w+)?(?:\s+(\d{6}))?\s*$/);
  if(!match)return new Response('OK');
  const origin=new URL(req.url).origin;const url=new URL('/',origin);
  if(match[2])url.searchParams.set('room',match[2]);
  try{await botAPI(env.TELEGRAM_BOT_TOKEN,'sendMessage',{chat_id:msg.chat.id,text:'به بازی حکم خوش آمدید! برای ایجاد اتاق یا بازی با دوستان، دکمه زیر را بزنید.',reply_markup:{inline_keyboard:[[{text:'♠️ شروع بازی حکم',web_app:{url:url.href}}]]}},fetcher);}
  catch{return new Response('Bot delivery failed',{status:502});}
  return new Response('OK');
}
