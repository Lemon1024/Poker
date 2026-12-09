const test=require("node:test"),assert=require("node:assert/strict");
const S=require("../tools/simulate-ai-population.cjs"),M=require("../tools/ai-simulation-metrics.cjs");
test("disjoint seed streams, rotating seats/button, all fields, reproducible blocks",()=>{
  for(const n of [6,9]){
    const configs=Array.from({length:400},(_,i)=>S.config(391,n,40,i));
    for(const [key,nUnique] of [["hero",n],["role",6],["level",6],["mode",3],["field",6]])
      assert.equal(new Set(configs.map(x=>x[key])).size,nUnique,key);
    assert.equal(new Set(configs.flatMap(x=>Array.from({length:50},(_,i)=>S.seeds(x,i).deal))).size,20000);
    const c=configs[0],a=S.block(c,10),b=S.block(c,10);
    assert.deepEqual(a.rows,b.rows);assert.ok(a.elapsed.length>0);
    assert.equal(new Set(a.rows.map(r=>r.position)).size,n);
    for(const {b,c} of a.rows)for(const x of [b,c])assert.ok(Number.isFinite(x.net)&&x.decisions>0);
    assert.notEqual(S.seeds(c,0).deal,S.seeds(c,0).decision);
  }
});
test("block resampling preserves paired signs and null opportunities",()=>{
  const input=[{count:2,sum:2},{count:3,sum:3},{count:4,sum:4}];
  assert.deepEqual(M.interval(input,47),[100,100]);
  assert.equal(M.interval(input.slice(0,1),47),null);
  assert.deepEqual(M.interval(input.map(x=>({...x,sum:0})),37),[0,0]);
  assert.equal(M.ratio(1,0),null);
});
test("smoke and standard share immutable checkpoints, resumed results reject drift",()=>{
  const c=S.config(47,6,18,1),b=S.block(c,3);
  assert.ok(S.matches(b,c,3));assert.ok(!S.matches(b,{...c,seed:43},3));
  assert.ok(!S.matches({...b,rows:b.rows.slice(1)},c,3));
  assert.ok(!S.matches({...b,signature:"old"},c,3));
});
test("chip, refund and side awards are checked after settlement",()=>{
  const E=require("../battle/engine");
  let h=E.startHand({stacks:[20,10,5],button:0,sb:1,bb:2,seed:47,handId:"layers"});
  while(!h.finished)h=E.act(h,{type:"allin"});
  S.verify(h);const bad=structuredClone(h);bad.result.pots[0].awards[0].amount++;
  assert.throws(()=>S.verify(bad));h.result.refunds[0].amount++;assert.throws(()=>S.verify(h));
});
