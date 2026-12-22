export function round520(prev,repeat=false){
 const deck=[];
 for(let s=0;s<4;s++)for(let r=2;r<=14;r++)if(r!==2||s===0||s===3)deck.push({s,r,id:s*20+r});
 deck.push({id:80,s:4,r:15},{id:81,s:5,r:16});
 const rand=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
 for(let i=51;i>0;i--){let j=rand(i+1);[deck[i],deck[j]]=[deck[j],deck[i]]}
 const first=prev?(prev.hakem+(repeat?0:1))%4:rand(4), hands=[[],[],[],[]];
 for(const size of [5,4,4])for(let i=0;i<4;i++)hands[(first+i)%4].push(...deck.splice(0,size));
 return {mode:'520',hands,hakem:first,trump:0,stage:'bid',turn:first,deadline:Date.now()+30000,
 score:prev?.score||[0,0],eight:prev?.eight||[false,false],log:prev?.log||[],bids:[],target:[0,0],
 piles:[0,0,0,0],tricks:[0,0],trick:[],met:[],black:false,last:null,winner:null};
}
export function valid520(g,p){
 const h=g.hands[p],last=h.length===1,black=h.find(c=>c.s===4);
 if(black&&h.length<=4)return [black];
 const lead=g.trick.find(t=>!t.card.burn)?.card.s;
 const same=h.some(c=>c.s===lead);
 return h.filter(c=>c.s===4?g.trick.length>0:c.s===5?g.black&&(g.trick.length>0||last):!same||c.s===lead);
}
export function best(trick,trump){
 let b;
 for(const t of trick){
  const c=t.card;if(c.burn)continue;
  if(!b||c.s===b.card.s&&c.r>b.card.r||c.s>=4&&c.s>b.card.s||c.s===trump&&b.card.s!==trump&&b.card.s<4)b=t;
 }
 return b;
}
export function bid(g,p,n){
 if(g.stage!=='bid'||g.turn!==p||!Number.isInteger(n)||n<2||n>11)throw Error('اعلام نامعتبر');
 g.bids.push({p,n});g.target[p%2]+=n;g.turn=(p+1)%4;g.deadline=Date.now()+30000;
 if(g.bids.length===4){
  if(g.target[0]+g.target[1]<11){g.stage='redeal';g.turn=-1;g.deadline=Date.now()+3200}
  else{g.stage='play';g.deadline=Date.now()+10000}
 }
}
export function score520(g,w){
 const t=w%2;
 if(g.tricks[t]===g.target[t])g.met.push(t);
 if(g.tricks[0]+g.tricks[1]<13){g.turn=w;g.stage='play';return}
 const delta=g.target.map((n,i)=>n*(g.tricks[i]>=n?10:-10));
 g.log.push({target:g.target,delta});
 delta.forEach((v,i)=>{g.score[i]+=v;if(v>=80)g.eight[i]=true});
 g.turn=-1;g.stage='end';g.winner=delta[0]>0&&delta[1]<0?0:delta[1]>0&&delta[0]<0?1:null;
 const first=g.met.find(i=>g.score[i]>=520);
 if(first!==undefined){g.stage='finished';g.failedEight=!g.eight[first];g.winner=g.failedEight?1-first:first}
}
// Remember completed tricks only. No inference from a joker discard.
export function remember(g){
 const lead=g.trick.find(t=>!t.card.burn)?.card.s;
 const mem=g.memory??={seen:[],void:[0,0,0,0]};
 for(const {p,card:c} of g.trick){
  mem.seen.push(c.id);
  if(lead<4&&c.s<4&&c.s!==lead)mem.void[p]|=1<<lead;
 }
}
function evaluateBid(g,h,p){
 const t=p%2,partner=g.target[t],trumps=h.filter(c=>!c.s).length;
 let power=h.reduce((v,c)=>v+(c.s===5?1:c.s===4?.86:!c.s?(c.r>=12?.84:trumps>=5?.45:.29):c.r===14?.72:c.r===13?.19:0),0);
 const need=!g.eight[t]&&g.score[t]>=380;
 let n=Math.max(2,Math.round(power));
 if(partner&&need&&partner+n<8&&partner+power>=6.5)n=8-partner;
 else if(need&&!partner&&power>=3.45)n=Math.max(n,4);
 if(partner>=5&&partner+n>8&&power<n+.1)n=Math.max(2,n-1);
 if(g.bids.length===3&&g.target[0]+g.target[1]===8&&power>2.1)n=Math.max(n,3);
 return Math.min(11,n);
}
export function botAction(g){
 const p=g.turn,h=g.hands[p];
 if(g.stage==='bid')return {type:'bid',n:evaluateBid(g,h,p)};
 if(g.stage==='trump'){
  const weights=[0,0,0,0];for(const c of h.slice(0,5))weights[c.s]+=1+c.r/12;
  return {type:'trump',s:weights.indexOf(Math.max(...weights))};
 }
 const trick=g.trick,tr=g.trump,lead=trick.find(t=>!t.card.burn)?.card.s;
 const same=h.filter(c=>c.s===lead),cards=g.mode==='520'?valid520(g,p):same.length?same:h;
 if(cards.length===1)return {type:'play',id:cards[0].id};
 const seen=new Set([...(g.memory?.seen||[]),...trick.map(t=>t.card.id)]);
 const known=new Set([...seen,...h.map(c=>c.id)]);
 const lacks=(i,s)=>!!(g.memory?.void[i]&(1<<s))||trick.some(t=>t.p===i&&t.card.s<4&&t.card.s!==lead);
 const mate=(p+2)%4,enemies=[(p+1)%4,(p+3)%4],team=p%2;
 const count=s=>h.filter(c=>c.s===s).length;
 const outside=s=>Array.from({length:13},(_,j)=>s*20+j+2).filter(id=>!known.has(id)&&!(g.mode==='520'&&[22,42].includes(id)));
 const master=c=>c.s<4&&!outside(c.s).some(id=>id%20>c.r);
 const cost=c=>c.s===4&&h.length<=5?1:c.r+(c.s>=4?45:c.s===tr?20:0)+(master(c)?6:0)-(count(c.s)===1&&c.s!==tr&&c.r<11?2:0);
 const current=best(trick,tr);
 const crucial=g.mode==='520'?g.target[team]-g.tricks[team]>=h.length-1||g.tricks[1-team]+1===g.target[1-team]:g.tricks.includes(6);
 function value(c){
  if(!current){
   const cut=c.s!==tr&&outside(tr).length&&enemies.some(i=>lacks(i,c.s)&&!lacks(i,tr));
   const pull=c.s===tr&&count(tr)>=3&&outside(tr).length&&count(tr)*2>=outside(tr).length;
   const feed=c.s!==tr&&lacks(mate,c.s)&&!lacks(mate,tr);
   const draw=c.s===tr&&outside(tr).length>0;
   const solo=c.s!==tr&&count(c.s)===1&&count(tr)>0&&!cut;
   const protect=count(c.s)===2&&h.some(k=>k.s===c.s&&k.r===13)&&!master(c);
   return (master(c)?50:0)+(pull?25:0)+(feed&&!master(c)?20:0)+(solo?9:0)-(cut?58:0)-(draw&&!pull?51:0)-(protect?10:0)-cost(c)*.4;
  }
  const wins=best([...trick,{card:c,p}],tr)?.p===p;
  if(current.p===mate){
   const safe=trick.length===3||master(current.card)||current.card.s!==lead;
   if(!safe&&wins&&c.s===lead&&master(c)&&!lacks((p+1)%4,lead))return 12;
   return -cost(c)-(wins?30:0);
  }
  if(!wins)return -cost(c);
  const behind=enemies.filter(i=>!trick.some(t=>t.p===i));
  const risk=behind.length>0&&!master(c)&&c.s<4;
  if(trick.length===1&&c.s===lead&&!master(c)&&c.r>=11&&current.card.r<9&&!crucial&&cards.some(x=>x.s===lead&&x.r<current.card.r))return -cost(c);
  const reserved=c.s>=4&&h.length>5&&!crucial&&trick.length===1&&c.s===5;
  return (reserved?15:100)-cost(c)+(risk?c.r*1.35:0)+(behind.length&&master(c)&&c.s===lead?16:0);
 }
 const ranked=cards.map(c=>({c,v:value(c)})).sort((a,b)=>b.v-a.v);
 return {type:'play',id:ranked[0].c.id};
}
export function think(g,persona=0,rand=Math.random){
 const h=g.hands[g.turn],lead=g.trick.find(t=>!t.card.burn)?.card.s;
 const n=g.stage!=='play'?5:g.mode==='520'?valid520(g,g.turn).length:h.filter(c=>c.s===lead).length||h.length;
 const base=g.stage!=='play'?2100:n===1?900:n<4?1380:1850;
 return Math.min(4100,Math.round(base+persona*135+rand()*(n===1?750:1550)));
}
export function reaction(g,players,memory,packs,now=Date.now(),rand=Math.random){
 if(g.trick.length!==4||now-(memory.last??-Infinity)<19500)return null;
 const win=best(g.trick,g.trump),w=win.p;
 const drama=g.trick.some(t=>t.card.s>=4)||win.card.s===g.trump&&g.trick[0].card.s!==g.trump||g.trick.some(t=>t.card.r===14&&t!==win);
 const milestone=g.mode==='520'?g.tricks[w%2]+1===g.target[w%2]:g.tricks[w%2]===6;
 if(!drama&&!milestone)return null;
 const seats=players.map((x,i)=>x.bot?i:-1).filter(i=>i>=0);
 if(!seats.length)return null;
 const seat=seats.includes(w)&&rand()<.6?w:seats[Math.floor(rand()*seats.length)];
 const style=players[seat].style??seat;
 if(rand()>[.12,.29,.18,.36,.22][style])return null;
 const recent=memory.recent||[];
 const options=seat===w&&rand()<.43&&packs.length?packs.flatMap(p=>p.lines):seat%2===w%2?['👏','😎','🔥','🙌','👑','🤝','😍']:['😅','😮','😂','👏'];
 const pool=options.filter(x=>!recent.includes(x));
 if(!pool.length)return null;
 const text=pool[Math.floor(rand()*pool.length)];
 memory.last=now;memory.recent=[text,...recent].slice(0,6);
 return {type:'phrase',seat,text};
}
