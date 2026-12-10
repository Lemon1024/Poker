const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine"),V=require("../battle/value-release"),Lab=require("../research/v24/range-lab");
function spot(size,seed=148){
  let h=E.startHand({stacks:Array(size).fill(200),button:0,sb:1,bb:2,seed,handId:"test"});
  while(h.street!=="river"&&!h.finished)h=E.act(h,{type:E.legalActions(h).check?"check":"call"});
  return E.view(h,h.actor);
}
for(const size of [6,9])test("physical posterior and decision boundary "+size,()=>{
  const v=spot(size),p=V.roster(1,size,37)[1],d=Lab.diagnose(v,p,114);
  const ranges=Lab.ranges(v);
  assert.equal(ranges.length,size-1);
  for(const r of ranges){
    assert.equal(r.rows.length,990);
    assert.equal(new Set(r.rows.map(h=>h.hand.join())).size,990);
    assert(r.rows.every(x=>x.weight>=0&&x.hand.every(c=>![...v.hole,...v.board].includes(c))));
    assert(Math.abs(r.rows.reduce((s,x)=>s+x.weight,0)-1)<1e-10);
    assert(r.audit.some(r=>r.type==="turn")&&r.audit.some(r=>r.type==="action"));
    assert(r.audit.every(r=>r.posterior.ess>0));
  }
  assert(d.actionCandidates.length>=2);
  for(const a of d.actionCandidates.filter(a=>a.branches)){
    const xs=Object.values(a.branches);assert(xs.every(x=>x>=0&&x<=1));assert(Math.abs(xs.reduce((a,b)=>a+b)-1)<1e-8);
    assert(Number.isFinite(a.ev)&&a.uncertainty>=0);
  }
  assert.doesNotMatch(JSON.stringify(d),/"(hole|seed|deck|burns|rngState|players|rows)"/);
  const normalize=x=>({...x,computeTime:0});
  assert.deepEqual(normalize(Lab.diagnose(v,p,114)),normalize(d));
  assert.throws(()=>Lab.diagnose({...v,deck:[1]},p,1));
  assert.throws(()=>Lab.diagnose({...v,legal:{...v.legal,extra:[1]}},p,1));
  assert.throws(()=>Lab.diagnose(v,{...p,hand:[3,5]},1));
  const bad=structuredClone(v);bad.players[(v.seat+1)%size].hole=[1,2];
  assert.throws(()=>Lab.ranges(bad));
  const reads=Array.from({length:size},()=>({vpip:{mean:1,samples:1}}));
  const few=Lab.ranges({...v,reads})[0];
  assert(few.rows.reduce((n,x,i)=>n+Math.abs(x.weight-ranges[0].rows[i].weight),0)<.05);
  assert.equal(Lab.diagnose(v,p,114,{samples:0}).fallbackReason,"budget");
});
test("only settlement updates observations, replay is stable, extra cards are ignored",()=>{
  const v=spot(6),roster=V.roster(1,6,45);
  const r={...v,id:"h1",sessionId:"isolated",finished:true,showdown:true,startStacks:v.players.map(x=>x.startStack),
    shown:v.players.map(({seat})=>({seat}))};
  const accept=x=>Lab.observe(null,"isolated",roster,x);
  const a=accept(r);
  assert.deepEqual(accept({...r,purchased:[1,5],shown:r.shown.map(x=>({...x,hole:[0,1]}))}),a);
  assert.deepEqual(Lab.observe(a,"isolated",roster,r),a);
  assert.throws(()=>accept({...r,finished:false}));
  assert.throws(()=>accept({...r,history:r.history.concat({seat:1,street:"river",type:"fold"})}));
  assert.equal(accept({...r,showdown:false}).seats[0].stats.wtsd.numerator,0);
});
test("prior replay, profile configuration and explicit routes",()=>{
  assert.equal(Object.keys(Lab.profiles).length,6);
  const v=spot(6);
  for(const role of Object.keys(Lab.profiles)){
    const p={...V.roster(1,6,8)[1],role};
    const normal=V.decide(v,p,92);
    const d=Lab.diagnose(v,p,92,{decision:normal,version:"v21"});
    assert.deepEqual(d.selectedAction,normal.action);
  }
  assert.equal(require("../battle/route-r2")().version,"v21");
});
