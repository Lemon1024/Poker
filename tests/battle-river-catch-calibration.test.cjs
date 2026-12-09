const test=require("node:test"),assert=require("node:assert/strict");
const N=require("../tools/river-nodes-v22-r2.cjs"),{metrics,settle}=require("../tools/calibrate-river-response-v22-r2.cjs");
const A=require("../battle/river-r2")(N.R),O=require("../battle/river-observer-r2")(N.O);
function sample(){
  for(let i=0;i<250;i++){
    const n=N.facing("fixedExplore",i);
    if(n&&A.decide(n.v,n.p,n.seed).diagnostic.calibration)return n;
  }
  throw Error("no qualifying hand");
}
test("showdown rates count public cards only, have denominators and shrink sparse data",()=>{
  const {h,v}=sample(),end=N.act(h,"call"),seat=end.result.shown.find(x=>x.seat!==v.seat).seat;
  const roster=v.players.map(p=>({name:"seat"+p.seat})),record={handId:h.id,board:end.board,bb:h.bb,history:end.history,
    button:h.button,startStacks:h.players.map(p=>p.startStack),shown:[]};
  const hidden=O.update(null,"session",roster,record);
  const read=s=>O.read(s,"session",roster)[seat].riverR2;
  assert.equal(read(hidden).shownBluff.samples,0);
  assert.equal(read(hidden).bet.numerator,1);
  const publicResult={...record,shown:end.result.shown};
  const state=O.update(null,"session",roster,publicResult),a=read(state);
  assert.equal(a.shownBluff.samples,1);
  assert.equal(a.shownValue.numerator+a.shownBluff.numerator,1);
  assert.equal(a.small.numerator+a.medium.numerator+a.large.numerator,1);
  assert(a.shownBluff.mean>0&&a.shownBluff.mean<1);
  assert.deepEqual(O.update(state,"session",roster,publicResult),state);
  assert.equal(O.read(state,"new",roster)[seat].riverR2.shownValue.samples,0);
  assert(!JSON.stringify(state).includes("hole"));
});
test("counterfactual is priced at the call, not from the beginning of the hand",()=>{
  const {h,v,p,seed,role}=sample(),d=N.R.decide(v,p,seed),a=A.decide(v,p,seed);
  const c=a.diagnostic.calibration,prob=c.probabilities;
  assert.equal(c.foldEV,0);
  assert(Math.abs(prob.bluff+prob.tie+prob.value-1)<1e-10);
  assert(Math.abs(c.callEV-(c.share*(v.pot+v.legal.callAmount)-v.legal.callAmount))<1e-8);
  assert.equal(a.rngState,d.rngState);
  const r=settle(h,v,d,a,role,"sample");
  assert.equal(r.actual,(N.act(h,"call").players[v.seat].stack-h.players[v.seat].stack)/v.bb);
  assert.equal(metrics([r]).actual.mean,r.actual);
  assert.equal(metrics([r]).uncertain,true);
  const reads=structuredClone(v.reads),who=d.diagnostic.aggressor;
  reads[who].aggression={mean:.95,samples:96};
  const rich=A.decide({...v,reads},p,seed).diagnostic.calibration;
  assert(Math.abs(rich.probabilities.bluff-prob.bluff)<1e-8);
});
test("odds, blockers and confidence are distinct inputs, no hidden showdown access",()=>{
  const {v,p,seed}=sample(),reads=structuredClone(v.reads);
  const d=A.decide(v,p,seed),who=d.diagnostic.aggressor;
  reads[who].riverR2={shownBluff:{samples:64,mean:.52},missedDraw:{samples:40,mean:.28}};
  const a=A.decide({...v,reads},p,seed);
  assert(a.diagnostic.calibration.confidence>d.diagnostic.calibration.confidence);
  assert(a.diagnostic.calibration.probabilities.bluff>=d.diagnostic.calibration.probabilities.bluff);
  assert.equal(a.diagnostic.calibration.potOdds,v.legal.callAmount/(v.pot+v.legal.callAmount));
});
