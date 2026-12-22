export function round520(prev,repeat=false){
 const deck=[];
 for(let s=0;s<4;s++)for(let r=2;r<=14;r++)if(r!==2||s===0||s===3)deck.push({s,r,id:s*20+r});
 deck.push({id:80,s:4,r:15},{id:81,s:5,r:16});
 const rand=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
 for(let i=51;i>0;i--){let j=rand(i+1);[deck[i],deck[j]]=[deck[j],deck[i]]}
 const first=prev?(prev.hakem+(repeat?0:1))%4:rand(4), hands=[[],[],[],[]];
 for(const size of [5,4,4])for(let i=0;i<4;i++)hands[(first+i)%4].push(...deck.splice(0,size));
 return {mode:'520',hands,hakem:first,trump:0,stage:'bid',turn:first,deadline:Date.now()+15000,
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
 g.bids.push({p,n});g.target[p%2]+=n;g.turn=(p+1)%4;g.deadline=Date.now()+15000;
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
export function botAction(g){
 const p=g.turn,h=g.hands[p];
 if(g.stage==='bid'){
  let n=Math.round(h.reduce((v,c)=>v+(c.s>=4?1:c.s===0?(c.r>=11?.78:.32):c.r===14?.69:c.r===13?.20:0),0));
  if(g.bids.length===3&&g.target[0]+g.target[1]===8)n=Math.max(n,3);
  if(!g.eight[p%2]&&g.target[p%2]&&g.target[p%2]+n===7)n++;
  return {type:'bid',n:Math.min(11,Math.max(2,n))};
 }
 if(g.stage==='trump'){
  const weights=[0,0,0,0];for(const c of h.slice(0,5))weights[c.s]+=1+c.r/12;
  return {type:'trump',s:weights.indexOf(Math.max(...weights))};
 }
 const lead=g.trick[0]?.card.s,same=h.filter(c=>c.s===lead);
 const cards=g.mode==='520'?valid520(g,p):same.length?same:h;
 const cost=c=>c.r+(c.s===g.trump?20:c.s>=4?40:0);
 cards.sort((a,b)=>cost(a)-cost(b));
 const current=best(g.trick,g.trump);
 let c=cards[0];
 if(!current)c=cards.find(x=>x.s!==g.trump&&x.r===14)||c;
 else if(current.p%2!==p%2)c=cards.find(card=>best([...g.trick,{card,p}],g.trump)?.p===p)||c;
 return {type:'play',id:c.id};
}
