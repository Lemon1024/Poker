const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const E=require("../battle/engine"),B=require("../battle/value-release"),C=require("../battle/strategy-evaluator")(B);
const {cases,quantiles}=require("./calibrate-humanization.cjs");
const simulation=require("./simulate-ai-v22.cjs"),dir=simulation.out;
if(!simulation.revision)simulation.freeze();
const out={cases:0,changes:{},fallback:{},strong:{},classes:{},examples:{}},stats={},times=[];
const digest=d=>[d.action,d.rngState,d.basis];
for(const {view,profile,seed,h,value} of cases()){
  const b=B.decide(view,profile,seed);
  const start=performance.now(),a=C.adjust(view,profile,b,{stats});
  times.push(performance.now()-start);
  assert.equal(a.rngState,b.rngState);
  if(out.cases%37===0)assert.deepEqual(digest(a),digest(C.decide(view,profile,seed,{cacheSize:0})));
  E.act(h,a.action);
  const g=a.diagnostic,street=view.street,k=a.basis.strategyClass;
  if(g.fallback)out.fallback[g.fallback]=(out.fallback[g.fallback]||0)+1;
  if(value){
    const row=out.strong[street]??={n:0,v21:0,v22:0,lost:0};
    row.n++;row.v21+=+(b.action.type==="raise");row.v22+=+(a.action.type==="raise");
    row.lost+=+(b.action.type==="raise"&&a.action.type!=="raise");
  }
  out.cases++;out.classes[k]=(out.classes[k]||0)+1;
  if(JSON.stringify(a.action)!==JSON.stringify(b.action)){
    const key=street+"/"+b.action.type+"→"+a.action.type;
    out.changes[key]=(out.changes[key]||0)+1;
    out.examples[key]??={seed,profile,view,v21:{action:b.action,candidates:b.diagnostic.candidates},
      v22:{action:a.action,candidates:g.candidates}};
  }
}
out.incrementalMs=quantiles(times);out.baselineCache=B.cacheStats();
assert.equal(out.cases,10368);
assert.ok(stats.streets.flop&&stats.streets.turn&&stats.streets.river);
fs.writeFileSync(path.join(dir,"fixed-calibration.json"),JSON.stringify({...out,stats},null,2));
console.log({...out,examples:Object.keys(out.examples),stats});
