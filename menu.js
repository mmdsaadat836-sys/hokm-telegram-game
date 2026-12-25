import {profiles} from './social.js';
import {packs} from './club.js';

const fa=n=>Number(n).toLocaleString('fa-IR');
const league=n=>['برنز','نقره','طلا','الماس','استاد','افسانه‌ای'][[500,1000,2000,3500,5000].filter(v=>n>=v).length];
const buttons=[
 ['🎮 شروع بازی','👤 پروفایل من'],
 ['🏆 جدول رتبه‌بندی','🛒 فروشگاه'],
 ['🪙 سکه','🎁 دعوت دوستان'],
 ['➕ خرید سکه','➖ فروش سکه'],
 ['📚 قوانین بازی','🎧 پشتیبانی']
];
const actions=['play','profile','rank','shop','wallet','invite','buyinfo','sellinfo','rules','support'];
export async function botMenu(msg,env,origin){
 const input=msg.text.trim(),command=input.match(/^\/(start|play|profile|rank|shop|wallet|invite|rules|support|admin|menu)(?:@reghabathokmbot)?(?:\s+(\d{6}|ref_[a-f0-9]{12}))?$/i);
 const key=command?.[1]?.toLowerCase()||(input==='⚙️ پنل مدیریت'?'admin':actions[buttons.flat().indexOf(input)]);
 if(!key)return [];
 if(msg.from&&msg.from.id!==msg.chat.id)return [];
 const id=String(msg.chat.id),name=[msg.from?.first_name,msg.from?.last_name].filter(Boolean).join(' ').replace(/[\r\n]/g,' ').slice(0,20)||'بازیکن';
 const arg=command?.[2]||'';
 const app=new URL('/',origin);
 if(/^\d{6}$/.test(arg))app.searchParams.set('room',arg);
 const launch=(label,page)=>{
  const link=new URL(app);if(page)link.searchParams.set('panel',page);
  return {text:label,web_app:{url:link.href}}
 };
 const inline=(text,...keys)=>({text,reply_markup:{inline_keyboard:keys.map(k=>[k])}});
 const play=launch('🎮 شروع بازی');
 if(!env.ROOMS)return [inline('♠️ رقابت حکم و ۵۲۰',play)];
 const me={telegramId:id,account:'tg-'+id,name};
 const response=await profiles(env,me,{initData:new URLSearchParams({start_param:arg}).toString()});
 if(!response.ok)throw Error('Profile unavailable');
 if(key==='play')return [inline('♠️ رقابت حکم و ۵۲۰',play)];
 const w=await response.json(),total=w.wins+w.losses;
 const rank=w.rank?fa(w.rank):'بدون رتبه';
 const card=['👋 سلام '+name,'🆔 شناسه بازی  '+w.code,'🏆 رتبه جهانی  '+rank+'  •  لیگ '+league(w.points)+'  •  '+fa(w.points)+' امتیاز','🪙 سکه  '+fa(w.balance),'🎮 مسابقات آنلاین  '+fa(total),'برد '+fa(w.wins)+'  •  باخت '+fa(w.losses)+'  •  '+fa(total?100*w.wins/total:0)+'٪ برد'].join('\n');
 const support={text:'🎧 پشتیبانی',url:'https://t.me/MMD6525'};
 if(key==='start'||key==='menu'){
  const rows=buttons.map(row=>row.map(text=>({text})));
  if(w.admin)rows.push([{text:'⚙️ پنل مدیریت'}]);
  return [{text:'♠️ رقابت حکم و ۵۲۰\n\n'+card,reply_markup:{keyboard:rows,resize_keyboard:true,is_persistent:true}},inline(arg.match(/^\d/)?'کد اتاق '+arg:'برای بازی روی دکمه زیر بزن.',play)]
 }
 if(key==='admin')return w.admin?[inline('مدیریت اختصاصی سکه',launch('⚙️ پنل مدیریت','admin'))]:[inline('دسترسی مدیریت ندارید.',play)];
 if(key==='rank')return [inline('🏆 رتبه شما  '+rank+'\n\n'+(w.board.slice(0,10).map((p,i)=>fa(i+1)+'  ·  '+(p.code===w.code?'شما':p.code)+'  ·  '+fa(p.points)+' امتیاز').join('\n')||'هنوز مسابقه جهانی ثبت نشده.'),launch('نمایش جدول لیگ','board'))];
 if(key==='profile')return [inline(card,launch('پروفایل من','profile'))];
 if(key==='shop')return [inline('🛒 بسته‌های کل‌کل\n'+packs.map((p,i)=>p.title+'  ·  '+(w.owned.includes(i)?'خریداری شده':fa(p.price)+' سکه')).join('\n')+'\nایموجی‌ها رایگان‌اند.',launch('باز کردن فروشگاه','shop'))];
 if(key==='wallet')return [inline('🪙 موجودی  '+fa(w.balance)+' سکه\n'+w.history.slice(0,5).map(x=>x.label+'  '+fa(x.amount)).join('\n'),launch('گردش سکه','wallet'))];
 if(key==='invite')return [inline('🎁 '+fa(w.invites)+' دعوت موفق\nبرای اولین مسابقه کامل آنلاین هر دوست جدید ۵۰ سکه می‌گیری.\nhttps://t.me/reghabathokmbot?startapp=ref_'+w.code,launch('دعوت دوستان','invite'))];
 if(key==='rules')return [inline('♠️ حکم\nخال شروع را در صورت امکان دنبال کن. ۷ دست برای برد دور و ۷ امتیاز برای برد مسابقه لازم است.\n\n۵۲۰\nپیک همیشه حکم است. هر نفر ۲ تا ۱۱ دست اعلام می‌کند. مجموع زیر ۱۱ باعث پخش مجدد می‌شود. برای برد باید حداقل یک تعهد ۸ دستی یا بیشتر را ببری و به ۵۲۰ برسی.',play)];
 if(key==='buyinfo')return [inline('خرید پولی سکه فعلاً فعال نیست. با هر دعوت موفق ۵۰ سکه می‌گیری.',support,launch('دعوت دوستان','invite'))];
 if(key==='sellinfo')return [inline('حداقل فروش ۱۰۰۰ سکه است. درخواست برای بررسی مدیر ثبت می‌شود. پرداخت خودکار انجام نمی‌شود.',launch('ثبت و پیگیری درخواست فروش','sell'))];
 return [inline('برای پیگیری حساب، شناسه بازی '+w.code+' را همراه توضیح مشکل بفرست.',support)]
}
