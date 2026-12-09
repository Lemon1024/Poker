const test=require("node:test"),assert=require("node:assert/strict");
const N=require("../tools/river-nodes-v22-r2.cjs"),A=require("../battle/river-r2")(N.R);
test("R2 fast paired path equals full recomputation and rejects private dependencies",async()=>{
  let count=0;
  for(let i=0;i<120;i++){
    const n=N.facing("fixedExplore",i);if(!n)continue;
    const {v,p,seed}=n,original=structuredClone(v);
    const expected=A.adjustRiver(v,p,N.R.decide(v,p,seed));
    const trap=()=>{throw Error("private access");};
    for(const k of ["deck","burns","rngState","future"])Object.defineProperty(v,k,{get:trap});
    for(const q of v.players)if(q.seat!==v.seat)Object.defineProperty(q,"hole",{get:trap});
    assert.deepEqual(A.decide(v,p,seed),expected);
    assert.deepEqual(await A.decideWorker(original,p,seed),expected);
    assert.deepEqual(structuredClone(v),original);count++;
  }
  assert(count>=10);
});
