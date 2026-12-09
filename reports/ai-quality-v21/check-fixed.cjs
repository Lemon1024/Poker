// Deterministic spot and cache checks. Paired hand results live in simulation-extended.json.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {cases}=require("../../tools/calibrate-humanization.cjs");
const B=require("../../battle/stable-bots"),C=require("../../battle/value-bots")(B),E=require("../../battle/engine");
const out={cases:0,changed:0,changedOutsideFlop:0,fallback:0,priorRaisesLost:0,classes:{},strong:{n:0,b:0,c:0},flop:{n:0,b:0,c:0}};
for(const {view,profile,seed,value,h} of cases()){
  const args=[view,profile,seed],b=B.decide(...args),a=C.decide(...args);
  const cold=C.decide(...args,{cacheSize:0});
  assert.deepEqual([a.action,a.basis,a.rngState],[cold.action,cold.basis,cold.rngState]);
  assert.equal(a.rngState,b.rngState);
  E.act(h,a.action);
  out.cases++;out.fallback+=Number(!!a.diagnostic.fallback);
  if(JSON.stringify(a.action)!==JSON.stringify(b.action)){
    out.changed++;
    if(view.street!=="flop")out.changedOutsideFlop++;
    if(b.action.type==="raise")out.priorRaisesLost++;
    const key=a.basis.strategyClass;
    out.classes[key]=(out.classes[key]||0)+1;
  }
  if(value){
    for(const group of [out.strong,...(view.street==="flop"?[out.flop]:[])]){
      group.n++;group.b+=Number(b.action.type==="raise");group.c+=Number(a.action.type==="raise");
    }
  }
}
assert.equal(out.cases,10368);assert.equal(out.changedOutsideFlop+out.fallback+out.priorRaisesLost,0);
assert.ok(out.changed&&out.flop.c>=out.flop.b);
out.sharedCache=B.cacheStats();
console.log(out);fs.writeFileSync(path.join(__dirname,"fixed.json"),JSON.stringify(out,null,2));
