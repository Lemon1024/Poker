const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine"),base=require("../battle/value-release");
const {fixture}=require("../tools/calibrate-humanization.cjs");
const profile={role:"lag",ability:1,sizing:0,appetite:0};
const create=()=>require("../battle/strategy-evaluator")(base);
function view(n,value,depth=100){
  return E.view(fixture(6,depth,n,"flop",value,123),0);
}
test("flop value and semi-bluff use the same conditional EV and legal size grid",()=>{
  const bot=create();
  for(const n of [2,3,4])for(const value of [true,false])for(const depth of [18,40,100,160]){
    const v=view(n,value,depth),before=JSON.stringify(v),stats={};
    const d=bot.decide(v,profile,1972,{stats}),g=d.diagnostic;
    assert.equal(JSON.stringify(v),before);
    assert.equal(d.rngState,base.decide(v,profile,1972).rngState);
    assert.deepEqual(d,bot.decide(v,profile,1972));
    const raises=g.candidates.filter(x=>x.type==="raise");
    assert.equal(stats.evaluate,raises.length);
    assert.equal(stats.streets.flop,raises.length);
    assert.ok(raises.length>=5);
    assert.equal(new Set(raises.map(x=>x.raiseTo)).size,raises.length);
    for(const row of raises){
      const {response:r,ev}=row;
      assert.equal(row.responses.length,n-1);
      assert.ok(row.raiseTo>=v.legal.minRaiseTo&&row.raiseTo<=v.legal.maxRaiseTo);
      assert.ok(Math.abs(r.fold+r.call+r.raise-1)<1e-9);
      assert.ok(Math.abs(ev.total-ev.foldBranch-ev.callBranch-ev.raiseBranch)<1e-8);
      assert.equal(row.edge,ev.total-g.passive);
    }
    assert.ok(raises.some(x=>x.strategyClass===(value?"value":"semi-bluff")));
    if(value)assert.equal(d.action.type,"raise");
    assert.equal(g.candidates.find(x=>x.type==="check").ev.total,g.passive);
  }
});
test("invalid budgets and impossible ranges return labelled, single-step safe actions",()=>{
  for(const opt of [{samples:0},{responseSamples:0},{ranges:{2:[]}}]){
    const v=view(2,false),stats={},d=create().decide(v,profile,1,{...opt,stats});
    assert.equal(d.action.type,"check");
    assert.ok(d.diagnostic.fallback);
    assert.equal(d.basis.modelSource,"fallback");
    assert.equal(d.rngState,base.decide(v,profile,1).rngState);
    assert.ok(stats.fallback);
  }
});
test("facing a flop re-raise compares call to fold from current stacks",()=>{
  let h=fixture(6,40,2,"flop",false,19);
  h=E.act(h,{type:"raise",raiseTo:6});
  h=E.act(h,{type:"raise",raiseTo:19});
  const v=E.view(h,0),d=create().decide(v,profile,1);
  const call=d.diagnostic.candidates.find(x=>x.type==="call");
  assert.equal(call.risk,13);
  assert.equal(d.diagnostic.candidates.find(x=>x.type==="fold").ev.total,0);
  assert.ok(Number.isFinite(call.ev.total));
  assert.doesNotThrow(()=>E.act(h,d.action));
});
test("pre-river passive equity uses common range draws with the incumbent",()=>{
  const bot=create();
  for(const street of ["flop","turn"]){
    let h=fixture(6,100,2,street,false,123);
    h=E.act(h,{type:"raise",raiseTo:6});h=E.act(h,{type:"raise",raiseTo:18});
    const v=E.view(h,0),b=base.decide(v,profile,31),a=bot.decide(v,profile,31);
    assert.equal(a.diagnostic.share,b.diagnostic.share);
    assert.equal(a.rngState,b.rngState);
  }
});
test("response prices change the chosen size without changing RNG or the incumbent",()=>{
  const R=require("../battle/response-model"),old=R.probabilities;
  const v=view(2,true),before=base.decide(v,profile,1972);
  try{
    const bot=create();
    function pay(large){
      R.probabilities=(_,fraction)=>()=>((fraction>.7)===large?[0,1,0]:[1,0,0]);
      return bot.decide(v,profile,1972);
    }
    const small=pay(false),big=pay(true);
    assert.equal(small.action.type,"raise");assert.equal(big.action.type,"raise");
    assert.ok(small.action.raiseTo<big.action.raiseTo);
    assert.equal(small.rngState,big.rngState);
    assert.deepEqual(base.decide(v,profile,1972),before);
  }finally{R.probabilities=old;}
});
test("hidden inputs are never read and instrumentation stays outside the public result",async()=>{
  const v=view(3,true),bot=create(),stats={};
  const clean=bot.decide(v,profile,938);
  const trap=(obj,k)=>Object.defineProperty(obj,k,{get(){throw Error("private "+k);}});
  for(const k of ["deck","burns","dealRng","rngState"])trap(v,k);
  for(const p of v.players)if(p.seat!==v.seat)trap(p,"hole");
  const result=await bot.decideWorker(v,profile,938,{stats});
  assert.deepEqual(result,clean);
  assert.ok(stats.evaluate>0);
  assert.doesNotMatch(JSON.stringify(result.basis),/stats|history|hole|diagnostic|candidates|evaluate/);
});
