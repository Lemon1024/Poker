const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../battle/bots'),R=require('../battle/river-policy');
const local=require('../strategy/local-model'),results=require('../strategy/local-results');
const id=s=>'23456789TJQKA'.indexOf(s[0])*4+'cdhs'.indexOf(s[1]);
const profile={role:'standard',ability:1,appetite:0,sizing:0};
function view(){
  const r=results[2];
  return {riverStudy:{id:'blocker',hash:r.modelHash},street:'river',board:r.model.board.map(id),hole:['Ks','As'].map(id),
    seat:1,button:0,actor:1,bb:2,history:[],currentBet:0,pot:20,
    players:[0,1].map(seat=>({seat,stack:30,streetBet:0,contribution:10,folded:false})),
    legal:{canRaise:true,call:false,callAmount:0,check:true,fold:true,minRaiseTo:2,maxRaiseTo:30}};
}
test('exact precomputed river only, no solver RNG step or private diagnostics',async()=>{
  const v=view(),r=await B.decideWorker(v,profile,1);
  assert.equal(r.basis.modelSource,'solver');assert.deepEqual(r.action,{type:'raise',raiseTo:10});
  assert.equal(r.rngState,B.decide(v,profile,1).rngState);
  assert.doesNotMatch(JSON.stringify(r.basis),/Ks|As|combo|range/);
  for(const change of [{riverStudy:null},{riverStudy:{id:'blocker',hash:'wrong'}},{pot:21},{bb:4},{rake:1},
    {hole:[0,4]},{board:v.board.slice().reverse()},{history:[{street:'river',seat:0,type:'raise',raiseTo:15}]},
    {players:[v.players[0],{...v.players[1],stack:33}]}]){
    const x={...v,...change}; assert.deepEqual(await B.decideWorker(x,profile,1),B.decide(x,profile,1));
  }
  const bad=structuredClone(results);bad[2].quality.trainingReady=false;
  assert.equal(await R.lookup(v,local,bad),null);
  assert.equal((await B.decideWorker(v,profile,1,{samples:0})).basis.modelSource,'fallback');
});