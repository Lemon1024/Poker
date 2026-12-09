const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../battle/response-model"),B=require("../battle/bots");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+" vs "+b);
function view(n){
  return {seat:0,actor:0,button:1,bb:2,hole:[40,41],street:"flop",board:[1,5,10],history:[],currentBet:0,
    pot:n*10,players:Array.from({length:n},(_,seat)=>({seat,stack:200,contribution:10,streetBet:0,folded:false})),
    legal:{canRaise:true,minRaiseTo:2,maxRaiseTo:200,callAmount:0,check:true,fold:true}};
}
test("complete finite tree, normalized probability, two genuine reraises",()=>{
  for(let n=2;n<=5;n++){
    const v=view(n),r=R.evaluate(v,5,{probability:()=>[.2,.5,.3],equity:()=>({share:.5,error:0}),trace:true});
    close(r.fold, .2**(n-1));close(r.reraise,1-.7**(n-1));
    assert.equal(r.branches.length,3**(n-1));
    close(r.branches.reduce((s,b)=>s+b.probability,0),1);
    close(r.raiseEV,r.branches.reduce((s,b)=>s+b.probability*b.ev,0));
    if(n>=3)assert.ok(r.branches.some(b=>b.raisers.length>=2));
  }
});
test("larger tables sample reproducibly, report error and honor the cap",()=>{
  const v=view(9),options={probability:()=>[.6,.3,.1],equity:()=>({share:.4,error:0}),samples:64};
  const r=R.evaluate(v,6,options);
  assert.deepEqual(r,R.evaluate(v,6,options));assert.equal(r.samples,64);
  assert.ok(r.standardError>0);close(r.fold+r.call+r.reraise,1);
  assert.throws(()=>R.evaluate(v,6,{...options,samples:0}));
  assert.throws(()=>R.evaluate(v,6,{...options,samples:1e6}));
  assert.throws(()=>R.evaluate(v,6,{...options,probability:()=>[.6,.6,.1]}));
});
test("position, price, player evidence and stack produce distinct valid probabilities",()=>{
  const v=view(4);v.players[2].stack=5;v.history=[{seat:3,type:"raise",street:"preflop",amount:5}];
  const c=B.context(v);
  const r=R.evaluate(v,10,{probability:R.probabilities(c,1,.6),equity:()=>({share:.3,error:.04})});
  assert.equal(r.responses.length,3);
  for(const p of r.responses){close(p.fold+p.call+p.raise,1);assert.ok(Math.min(p.call,p.fold,p.raise)>=0);}
  assert.equal(r.responses.find(x=>x.seat===2).raise,0);
  assert.equal(new Set(r.responses.map(x=>x.fold)).size,3);
});