import {best,valid520,bid,score520,remember} from './five.js';
export const TEAM = p=>p%2;
function random(n){const a=new Uint32Array(1);const limit=2**32-(2**32%n);do{crypto.getRandomValues(a)}while(a[0]>=limit);return a[0]%n;}
export function newRound(score=[0,0],hakem=random(4)){
 const d=[];for(let s=0;s<4;s++)for(let r=2;r<=14;r++)d.push({s,r,id:s*20+r});
 for(let i=d.length-1;i>0;i--){const j=random(i+1);[d[i],d[j]]=[d[j],d[i]];}
 return {piles:[0,0,0,0],deadline:Date.now()+15000,score,hakem,hands:Array.from({length:4},(_,p)=>d.slice(p*13,p*13+13)),trump:null,tricks:[0,0],trick:[],stage:'trump',turn:hakem,winner:null,last:null};
}
export function legal(g,p){if(g.mode==="520")return valid520(g,p);const h=g.hands[p];if(!g.trick.length)return h;const same=h.filter(c=>c.s===g.trick[0].card.s);return same.length?same:h;}
export function winner(g){return best(g.trick,g.trump).p;}
export function action(g,p,m){
 if(g.mode==='520'&&m.type==='bid')return bid(g,p,m.n);
 if(m.type==='trump'){if(g.stage!=='trump'||p!==g.hakem||!Number.isInteger(m.s)||m.s<0||m.s>3)throw Error('انتخاب حکم نامعتبر است.');g.deadline=Date.now()+10000;g.trump=m.s;g.stage='play';g.turn=g.hakem;return;}
 if(m.type==='play'){if(g.stage!=='play'||g.turn!==p)throw Error('نوبت شما نیست.');const c=legal(g,p).find(c=>c.id===m.id);if(!c)throw Error('این کارت مجاز نیست.');g.deadline=Date.now()+10000;g.hands[p]=g.hands[p].filter(x=>x.id!==c.id);if(c.s===4){g.black=true;if(!g.trick.length)c.burn=true}g.trick.push({p,card:c});if(g.trick.length===4){g.stage='collect';g.turn=-1;g.collectAt=Date.now()+1400;}else g.turn=(p+1)%4;return;}
 throw Error('درخواست نامعتبر.');
}
export function collect(g){
 if(g.stage!=='collect')return; const w=winner(g);remember(g);g.tricks[TEAM(w)]++;g.deadline=Date.now()+10000;(g.piles??=[0,0,0,0])[w]++;g.last=w;g.trick=[];delete g.collectAt;
 if(g.mode==="520")return score520(g,w);
 if(g.tricks[TEAM(w)]===7){const t=TEAM(w);const pts=g.tricks[1-t]===0?2:1;g.score[t]+=pts;g.winner=t;g.points=pts;if(TEAM(g.hakem)!==t)g.hakem=(g.hakem+1)%4;g.stage=g.score[t]>=7?'finished':'end';g.turn=-1;}
 else{g.stage='play';g.turn=w;}
}
export function view(g,p){
 if(!g)return null;return {mode:g.mode,bids:g.bids,target:g.target,eight:g.eight,failedEight:g.failedEight,log:g.log,legal:g.stage==="play"&&g.turn===p?legal(g,p).map(c=>c.id):[],taking:g.stage==="collect"?winner(g):null,piles:g.piles,deadline:g.deadline,score:g.score,hakem:g.hakem,trump:g.trump,tricks:g.tricks,trick:g.trick,stage:g.stage,turn:g.turn,winner:g.winner,points:g.points,last:g.last,
  hand:g.stage==='trump'?(p===g.hakem?g.hands[p].slice(0,5):[]):g.hands[p],counts:g.hands.map(h=>g.stage==='trump'?5:h.length)};
}
