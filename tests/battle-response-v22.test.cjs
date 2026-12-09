const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine"),R=require("../battle/response-model");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" vs "+b);

function river(stacks){
  let h=E.startHand({stacks:stacks.map(n=>n+2),button:stacks.length-1,sb:1,bb:2,seed:93,handId:"response"});
  while(h.street!=="river")h=E.act(h,{type:E.legalActions(h).check?"check":"call"});
  assert.equal(h.actor,0);
  return h;
}
function run(h,probability,share,options={}){
  return R.evaluate(E.view(h,0),20,{extended:true,trace:true,probability,
    equity:()=>({share,error:0}),...options});
}
function normalized(r){
  close(r.fold+r.call+r.reraise,1);
  close(r.branches.reduce((s,b)=>s+b.probability,0),1);
  close(r.branches.reduce((s,b)=>s+b.probability*b.ev,0),r.raiseEV);
  for(const p of r.responses)close(p.fold+p.call+p.raise,1);
}

test("V2.2 earlier caller can fold to a short shove without reopening the action",()=>{
  const h=river([100,100,24]),visits=[];
  const r=run(h,({seat,revisit,canRaise})=>{
    visits.push([seat,revisit,canRaise]);
    if(seat===2)return [0,0,1];
    return revisit?[.6,.4,0]:[0,1,0];
  },1);
  let replay=h;
  for(const a of [{type:"raise",raiseTo:20},{type:"call"},{type:"raise",raiseTo:24},{type:"call"}])
    replay=E.act(replay,a);
  assert.equal(replay.actor,1);
  assert.equal(E.legalActions(replay).canRaise,false);
  assert.deepEqual(visits,[[1,false,true],[2,false,true],[1,true,false]]);
  const ev=type=>E.act(replay,{type}).result.pots.reduce((s,p)=>s+p.amount,0)-24;
  close(r.raiseEV,.6*ev("fold")+.4*ev("call"));
  assert.ok(r.branches.every(b=>b.heroAction==="call"));
  normalized(r);
});

test("V2.2 uses more than the minimum response size and permits a legal value re-raise",()=>{
  const h=river([200,200]);
  const response=({revisit})=>revisit?[0,1,0]:[0,0,1];
  const win=run(h,response,1),lose=run(h,response,0);
  assert.ok(win.branches.some(b=>b.heroAction==="raise"));
  assert.ok(lose.branches.every(b=>b.heroAction==="fold"));
  close(lose.raiseEV,-20);
  // At 49% it pays to call every legal size here, but each further chip
  // the rival will always match reduces expected profit by 0.02.
  const marginal=run(h,response,.49);
  assert.ok(marginal.branches.every(b=>b.heroAction==="call"));
  assert.ok(new Set(marginal.branches.map(b=>b.ev)).size>1);
  for(const r of [win,lose,marginal])normalized(r);
});

test("V2.2 exact and sampled five-responder trees agree within sampling error",()=>{
  const h=river([120,50,70,24,16,90]),probability=()=>[.42,.58,0];
  const exact=run(h,probability,.4,{sampled:false});
  const sample=seed=>run(h,probability,.4,{sampled:true,seed,samples:128});
  assert.equal(exact.samples,0);
  close(exact.fold,.42**5);
  close(exact.standardError,0);
  normalized(exact);
  for(const seed of [71,519,7203,15937]){
    const r=sample(seed);
    assert.equal(r.samples,128);
    assert.ok(r.standardError>0);
    assert.ok(Math.abs(r.raiseEV-exact.raiseEV)<4*r.standardError);
    assert.deepEqual(r,sample(seed));
    normalized(r);
  }
});

test("sampling a larger raise consumes one size draw even when later seats act",()=>{
  const r=run(river([180,180,180,180]),()=>[.2,.45,.35],.6,{sampled:true,samples:64});
  normalized(r);
});
