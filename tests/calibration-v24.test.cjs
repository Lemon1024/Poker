const test=require("node:test"),assert=require("node:assert/strict");
const M=require("../research/v24/metrics.cjs"),C=require("../research/v24/candidate"),V=require("../battle/value-release");
test("bootstrap uses complete paired hands and fixed seeds",()=>{
  assert.deepEqual(M.ci([1,1,1],42),[100,100]);
  assert.deepEqual(M.ci([-1,0,1],27),M.ci([-1,0,1],27));
  assert.equal(M.ci([],1),null);
});
test("known response distribution and empty bins",()=>{
  const c=M.calibrate([{prob:[.5,.25,.25],truth:0,bet:[1,1,.1],check:[0,0,0],veto:false}]);
  assert.equal(c.brier,.375);assert.equal(c.ece,.5);assert.equal(c.logLoss,Math.log(2));
  assert.equal(c.bins.filter(b=>b.n===1).length,1);assert.equal(M.calibrate([]).n,0);
});
test("untriggered candidate is identical, gate fails closed",()=>{
  const [v,p,s]=require("./range-runtime.cjs").fixtures()[0];
  assert.deepEqual(C.decide(v,p,s),V.decide(v,p,s));
  assert.equal(M.gate({n:0},null,false).promote,false);
  assert.equal(require("../battle/route-r2")().version,"v21");
});
