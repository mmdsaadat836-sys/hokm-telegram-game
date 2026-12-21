import test from 'node:test';
import assert from 'node:assert/strict';
import {newRound,view,legal,action,collect,winner} from './game.js';
test('four hands total 52 unique cards; first five only for hakem',()=>{
 const g=newRound([0,0],2);assert.equal(new Set(g.hands.flat().map(c=>c.id)).size,52);
 for(let p=0;p<4;p++){assert.equal(g.hands[p].length,13);assert.equal(view(g,p).hand.length,p===2?5:0);assert.ok(!('hands' in view(g,p)));}
 assert.throws(()=>action(g,1,{type:'trump',s:0}));action(g,2,{type:'trump',s:0});
 for(let p=0;p<4;p++)assert.equal(view(g,p).hand.length,13);
 assert.throws(()=>action(g,3,{type:'play',id:g.hands[3][0].id}));
});
test('follow suit and trump winner',()=>{
 const g=newRound([0,0],0);g.stage='play';g.trump=0;g.turn=1;g.hands[1]=[{s:1,r:5,id:25},{s:0,r:14,id:14}];g.trick=[{p:0,card:{s:1,r:14,id:34}}];
 assert.throws(()=>action(g,1,{type:'play',id:14}));action(g,1,{type:'play',id:25});assert.equal(winner(g),0);
});
test('simulate 100 full matches, all moves legal, score reaches 7',()=>{
 for(let i=0;i<100;i++){let g=newRound();let rounds=0;while(g.stage!=='finished'){
 if(g.stage==='end'){g=newRound(g.score,g.hakem);continue;}
 if(g.stage==='trump'){rounds++;action(g,g.hakem,{type:'trump',s:i%4});}
 else if(g.stage==='play'){const p=g.turn;const c=legal(g,p)[0];assert.ok(c);action(g,p,{type:'play',id:c.id});}
 else if(g.stage==='collect'){assert.equal(g.trick.length,4);collect(g);}
 else assert.fail(g.stage);
 assert.ok(rounds<15);
 }assert.ok(Math.max(...g.score)>=7);}
});
test('kot doubles points, losing hakem rotates',()=>{let g=newRound([0,0],1);g.stage='collect';g.trump=0;g.tricks=[6,0];g.trick=[{p:0,card:{s:0,r:14}},{p:1,card:{s:0,r:2}},{p:2,card:{s:0,r:3}},{p:3,card:{s:0,r:4}}];collect(g);assert.deepEqual(g.score,[2,0]);assert.equal(g.hakem,2);assert.equal(g.stage,'end');});
