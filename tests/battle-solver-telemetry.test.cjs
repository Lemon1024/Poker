const test=require("node:test"),assert=require("node:assert/strict");
const {R}=require("../tools/river-nodes-v22-r2.cjs"),B=require("../battle/river-r2")(R);
const profile={role:"lag",ability:1,appetite:0,sizing:0};
const ids=s=>s.split(" ").map(x=>"23456789TJQKA".indexOf(x[0])*4+"cdhs".indexOf(x[1]));
test("R2 only counts actual preset requests, exceptions are separate",async()=>{
  const r=require("../strategy/local-results")[2];
  const v={riverStudy:{id:"blocker",hash:r.modelHash},street:"river",board:ids(r.model.board.join(" ")),hole:ids("Ks As"),
    seat:1,button:0,actor:1,bb:2,history:[],currentBet:0,pot:20,
    players:[0,1].map(seat=>({seat,stack:30,streetBet:0,contribution:10,folded:false})),
    legal:{canRaise:true,call:false,callAmount:0,check:true,fold:true,minRaiseTo:2,maxRaiseTo:30}};
  const stats={},d=B.decide(v,profile,1,{stats});
  assert.equal(d.basis.type,"solver");assert.deepEqual(d,await B.decideWorker(v,profile,1));
  for(const change of [{pot:21},{rake:1},{riverStudy:{id:"blocker",hash:"bad"}},{riverStudy:null}])
    assert.equal(B.decide({...v,...change},profile,1,{stats}).basis.type,"heuristic");
  const bad={get id(){throw Error("broken preset");}};
  assert.ok(B.decide({...v,riverStudy:bad},profile,1,{stats}).basis.reasonCodes.includes("solver-error"));
  assert.deepEqual([stats.solverNotRequested,stats.solverAttempted,stats.solverHit,stats.solverRejected,
    stats.heuristicDefault,stats.heuristicFallback],[1,5,1,3,4,1]);
  assert(!("solverMisses" in stats));
});
