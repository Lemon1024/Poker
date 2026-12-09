const test=require("node:test"),assert=require("node:assert/strict");
const {spot,divergence,kind}=require("../tools/river-first-divergence-v22-r2.cjs");
test("fixed river replays include check, rejected prices, stronger and weaker payments",()=>{
  const rows=Array.from({length:35},(_,i)=>spot("fixedExplore",i));
  // Named development fixtures cover both rare calls, independently of the
  // distribution of the first 35 exploration hands.
  const prices=rows.concat(spot("fixedDev",6),spot("fixedDev",324)).flatMap(r=>Object.values(r.options));
  assert(rows.every(r=>r.options[0]&&r.options[r.r1]&&r.options[r.r2]&&r.options[r.v21]));
  assert(prices.every(x=>Number.isFinite(x.actual)));
  assert(prices.some(x=>x.reason==="no-weaker-payment"));
  assert(prices.some(x=>x.payment==="stronger")&&prices.some(x=>x.payment==="weaker"));
  assert(rows.every(r=>r.kind==="same"||r.kind==="bet-check"));
  assert.deepEqual(rows[0],spot("fixedExplore",0));
});
test("first divergence is attributed before different later paths",()=>{
  const b={type:"raise",raiseTo:10,seat:1,street:"turn"},small={...b,raiseTo:6},check={...b,type:"check"};
  assert.equal(kind(b,small),"smaller");assert.equal(kind(small,b),"larger");
  const f=divergence([b,{...b,street:"river",seat:0}],[check],0);
  assert(f.earlier&&f.lostRiver&&f.opponent);
  assert.equal(f.change,"bet-check");assert.equal(divergence([b],[b],0),null);
});
