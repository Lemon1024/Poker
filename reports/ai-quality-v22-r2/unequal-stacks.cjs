// Additional rules coverage only. No changes to the confirmation matrix.
const N=require("../../tools/river-nodes-v22-r2.cjs"),assert=require("node:assert/strict");
const A=require("../../battle/river-r2")(N.R);
let count=0,refunds=0,side=0,locked=0;
for(const size of [6,9])for(let i=0;i<100;i++){
  const seed=N.mix(N.domains.fixedExplore^(350000+count)),stacks=Array(size).fill(100);
  stacks[1]=6;stacks[2]=16;
  let h=N.E.startHand({stacks,button:0,sb:1,bb:2,seed,handId:"side-"+count});
  const play=(type,to)=>h=N.act(h,type,to);
  while(h.actor!==0)play("fold");
  play("raise",6);play("call");play("call");
  play("raise",6);play("call");play("check");play("check");
  assert.equal(h.street,"river");
  if(i%2){play("check");play("raise",28);}else play("raise",4);
  const v=N.publicView(h,[]),p={role:"standard",ability:1,sizing:0,appetite:0};
  const r=N.R.decide(v,p,121),a=A.decide(v,p,121);
  assert.equal(a.diagnostic.opponents,2);
  assert(a.diagnostic.locked.includes(1));locked++;
  assert.equal(a.diagnostic.calibration,undefined);assert.deepEqual(r.action,a.action);
  assert(!a.diagnostic.fallback);
  const bot=N.E.act(h,a.action);N.verify(bot);
  play("call");N.verify(h);
  assert.equal(h.result.pots.length,2);side++;
  assert(!h.result.pots[1].eligible.includes(1));
  if(i%2){assert.deepEqual(h.result.refunds,[{seat:0,amount:24}]);refunds++;}
  else assert.equal(h.result.refunds.length,0);
  count++;
}
N.json("unequal-stacks.json",{domain:"fixedExplore",start:350000,count,refunds,side,locked});console.log({count,refunds,side,locked});
