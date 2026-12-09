const assert=require("node:assert/strict"),test=require("node:test");
const B=require("../battle/strategy-evaluator")(require("../battle/value-release"));
const E=require("../battle/engine"),{fixture}=require("../tools/calibrate-humanization.cjs");
const profile={role:"lag",ability:1,appetite:0,sizing:0};
const ids=s=>s.split(" ").map(x=>"23456789TJQKA".indexOf(x[0])*4+"cdhs".indexOf(x[1]));
function river(board,hole,{bet=0,aggression=.33,fold=.7,seed=1}={}){
  let h=fixture(6,100,2,"turn",false,123);
  h=E.act(h,{type:"raise",raiseTo:6});h=E.act(h,{type:"call"});
  h=E.act(h,bet?{type:"raise",raiseTo:bet}:{type:"check"});
  const v=E.view(h,0);v.board=ids(board);v.hole=v.players[0].hole=ids(hole);
  v.reads=v.players.map(()=>({aggression:{mean:aggression,samples:84},foldRiver:{mean:fold,samples:64}}));
  return B.decide(v,profile,seed);
}
test("river nut blocker can bluff, blocking missed flushes or a station stops it",()=>{
  const d=river("Kh 7h 2s 4c Jh","Ah 9d");
  assert.equal(d.basis.strategyClass,"pure-bluff");assert.equal(d.basis.line,"triple-barrel");
  const x=d.diagnostic.candidates.find(r=>r.raiseTo===d.action.raiseTo);
  assert.ok(x.response.fold>x.breakEven&&x.edge>0);
  assert.equal(river("Kh 7h 2s 4c Jh","Ah 9d",{fold:.05}).action.type,"check");
  assert.equal(river("Kh 7h 2s 4c Jh","Ah 3d").action.type,"check");
  const bad=river("Kh 7h 2s 4s Jh","Ah 9s");
  assert.ok(bad.diagnostic.texture.blockers.folds>.5);
  assert.equal(bad.action.type,"check");
  assert.equal(river("Kh 7h 2s 4c Jc","Ad 3d").action.type,"check");
});
test("missed draws and reliable aggression change bluff-catching at the same price",()=>{
  const defend=aggression=>river("Kh 7h 2s 4c Jd","7d 6d",{bet:20,aggression});
  const call=defend(.95),fold=defend(.04);
  assert.equal(call.basis.strategyClass,"bluff-catch");
  assert.equal(call.action.type,"call");assert.equal(fold.action.type,"fold");
  assert.ok(call.diagnostic.plan.missed>0&&call.diagnostic.plan.bluffWeight>fold.diagnostic.plan.bluffWeight);
  assert.equal(river("Kh 7h 2s 4c Jd","7d 6d",{bet:120,aggression:.04}).action.type,"fold");
});
test("river payment, shared boards and thin value are distinct",()=>{
  for(const [board,hole] of [["Kh 7h 2s 4c Jd","5c 5d"],["Kh 7h 2s 7c Jd","9c 3d"],
    ["Ah Kc Qs Jc Td","6s 2h"],["Ah Kh Qh Jh Th","6s 2c"]]){
    const d=river(board,hole);
    assert.equal(d.action.type,"check");assert.equal(d.diagnostic.version,"v22");
  }
  const strong=river("Kh 7h 2s 4c Jd","Ks Kd");
  assert.equal(strong.basis.strategyClass,"value");
  const thin=river("Kh 7h 2s 4c Jd","Ks 5d",{fold:.2});
  assert.ok(thin.diagnostic.candidates.some(x=>x.strategyClass==="thin-value"&&x.weakerCalls>0));
});
test("river top pair prices smaller calls separately and preserves nut value",()=>{
  const d=river("Kh 7h 2s 4c Jd","Ks Ac");
  const bets=d.diagnostic.candidates.filter(r=>r.type==="raise"&&r.fraction<=1).sort((a,b)=>a.fraction-b.fraction);
  assert.ok(bets.length>=5);
  for(let i=1;i<bets.length;i++)assert.ok(bets[i].weakerCalls<bets[i-1].weakerCalls);
  assert.equal(d.action.type,"raise");
  assert.ok(d.action.raiseTo<=Math.ceil(.67*d.diagnostic.eligiblePot));
  assert.equal(river("Kh 7h 2s 4c Jd","Ks Kd").action.type,"raise");
});
test("a neutral read discounts a one-pair catch at a substantial price",()=>{
  const d=river("Kh 7h 2s 4c Jd","Ks Ac",{bet:20,aggression:.33});
  const call=d.diagnostic.candidates.find(x=>x.type==="call");
  assert.ok(call.value<0);
  assert.equal(d.action.type,"fold");
  const a=river("Kh 7h 2s 4c Jd","Ks Ac",{bet:20,aggression:.95});
  assert.ok(a.diagnostic.share>d.diagnostic.share);
});
test("a shared board pair does not turn every weaker pair into a value bettor",()=>{
  const made=river("Kh 7h 2s 4c Jd","Ks Jc",{bet:20});
  const shared=river("Kh 7h 2s 4c 7d","Ks Qh",{bet:20});
  assert.equal(shared.diagnostic.hand.category,2);
  assert.ok(shared.diagnostic.share<shared.diagnostic.price);
  assert.equal(shared.action.type,"fold");
  assert.ok(made.diagnostic.plan.weakerValueMass>0);
  assert.equal(shared.diagnostic.plan.weakerValueMass,0);
  assert.equal(made.action.type,"call");
});
test("verified preset is identical on sync and Worker paths, wrong hash or budget falls back",async()=>{
  const local=require("../strategy/local-model"),bridge=require("../battle/river-policy");
  for(const preset of local.presets)assert.equal((await local.prepare(preset.input)).modelHash,bridge.fingerprints[preset.id]);
  const r=require("../strategy/local-results")[2];
  const v={riverStudy:{id:"blocker",hash:r.modelHash},street:"river",board:ids(r.model.board.join(" ")),hole:ids("Ks As"),
    seat:1,button:0,actor:1,bb:2,history:[],currentBet:0,pot:20,
    players:[0,1].map(seat=>({seat,stack:30,streetBet:0,contribution:10,folded:false})),
    legal:{canRaise:true,call:false,callAmount:0,check:true,fold:true,minRaiseTo:2,maxRaiseTo:30}};
  const stats={},d=B.decide(v,profile,1,{stats});
  assert.equal(d.basis.modelSource,"solver");assert.equal(stats.solverHits,1);
  assert.deepEqual(d,await B.decideWorker(v,profile,1));
  for(const change of [{riverStudy:{id:"blocker",hash:"wrong"}},{pot:21},{rake:1},{bb:4}]){
    const x=B.decide({...v,...change},profile,1,{stats});
    assert.equal(x.basis.type,"heuristic");assert.ok(x.basis.reasonCodes.includes("solver-miss"));
  }
  assert.equal(stats.solverMisses,4);
  assert.ok(B.decide(v,profile,1,{samples:0}).basis.budgetFallback);
});
