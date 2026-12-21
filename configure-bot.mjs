import {botAPI} from './telegram.js';
const token=process.env.TELEGRAM_BOT_TOKEN;
const secret=process.env.TELEGRAM_WEBHOOK_SECRET;
const origin=process.env.APP_URL;
if(!token||!secret||!origin){console.error('Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and APP_URL via secret environment variables.');process.exit(1);}
try{
 const u=new URL(origin);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('APP_URL must be an HTTPS origin.');
 if(!/^[A-Za-z0-9_-]{1,256}$/.test(secret))throw Error('Invalid webhook secret format.');
 const health=await fetch(new URL('/api/health',u)).then(r=>r.json());
 if(health.version!==3||!health.telegramConfigured)throw Error('Worker v3 and both secrets must be deployed first.');
 const bot=await botAPI(token,'getMe',{});
 if(bot?.username?.toLowerCase()!=='reghabathokmbot')throw Error('Token belongs to a different bot.');
 await botAPI(token,'setChatMenuButton',{menu_button:{type:'web_app',text:'شروع بازی حکم',web_app:{url:u.href}}});
 await botAPI(token,'setMyCommands',{commands:[{command:'start',description:'شروع بازی حکم'},{command:'play',description:'باز کردن بازی'}]});
 await botAPI(token,'setWebhook',{url:new URL('/api/telegram/webhook',u).href,secret_token:secret,allowed_updates:['message']});
 const info=await botAPI(token,'getWebhookInfo',{});
 if(info.url!==new URL('/api/telegram/webhook',u).href)throw Error('Webhook verification failed.');
 console.log('Bot menu and webhook configured: @'+bot.username);
}catch(e){console.error('Setup failed. Check bot identity, HTTPS URL and secrets.');process.exit(1);}
