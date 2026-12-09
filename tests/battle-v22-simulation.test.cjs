const test=require("node:test"),assert=require("node:assert/strict");
const S=require("../tools/simulate-ai-v22.cjs");
test("historical, development, exploration and confirmation keys cannot overlap",()=>{
  const proof=S.proof();
  assert.equal(proof.prefixes.length,S.revision?39:24);
  assert.equal(new Set(proof.prefixes).size,proof.prefixes.length);
  assert.throws(()=>S.proof({...S.domains,confirmation:0x6600a17d}));
  assert.throws(()=>S.proof({...S.domains,confirmation:260209}));
  assert.throws(()=>S.proof({...S.domains,confirmation:0x1100a17e}));
});
test("river revision reserves every earlier seed and settled probes never write to the supplied state",()=>{
  const {settled}=require("../tools/river-probe-v22.cjs"),E=require("../battle/engine");
  const {fixture}=require("../tools/calibrate-humanization.cjs");
  if(S.revision)for(const old of [0x4400c0de,0x5500beef,0x7700cdf1,0x6b77ac43])
    assert.throws(()=>S.proof({...S.domains,confirmation:old^0x40000000}));
  let h=fixture(6,100,2,"turn",false,123);
  h=E.act(h,{type:"raise",raiseTo:6});h=E.act(h,{type:"call"});h=E.act(h,{type:"raise",raiseTo:20});
  const x={stack:h.players[0].stack,type:"fold"},snapshot=JSON.stringify(h);
  assert.throws(()=>settled([{h,x}],h,0));
  settled([{h,x}],E.act(h,{type:"fold"}),0);
  assert.equal(x.ifCall,E.act(h,{type:"call"}).players[0].stack-x.stack);
  assert.equal(JSON.stringify(h),snapshot);
});
test("paired public-play blocks replay deterministically and reject a changed chip",()=>{
  const c=S.config(S.domains.exploration,6,40,1);
  const a=S.block(c,4),b=S.block(c,4);
  assert.deepEqual(a.rows,b.rows);
  assert.ok(S.verifyBlock(a,c,4));
  a.rows[0].a.net++;
  assert.throws(()=>S.verifyBlock(a,c,4));
});
