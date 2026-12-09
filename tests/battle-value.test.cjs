const test=require("node:test"),assert=require("node:assert/strict");
const B=require("../battle/stable-bots"),E=require("../battle/engine");
const {fixture}=require("../tools/calibrate-humanization.cjs");
const profile={role:"standard",ability:1,sizing:0,appetite:0};
test("simulation incumbent matches the actual frozen offline policy",()=>{
  const fs=require("node:fs"),vm=require("node:vm");
  const box={URLSearchParams,location:{search:""},BattleBots:{},BattleEngine:E,createPokerEngine:require("../web/equity"),
    BattlePreflopPolicy:require("../battle/preflop-policy"),BattleShowdownPolicy:require("../battle/showdown-policy"),
    createBattleAnalysis:require("../battle/review").createBattleAnalysis};
  vm.runInNewContext(fs.readFileSync(require.resolve("../.work/ai-quality-v21-baseline/battle/stable-bots"),"utf8"),box);
  for(const n of [2,3,4])for(const street of ["preflop","flop","turn","river"])for(const depth of [18,40,100,160]){
    const args=[E.view(fixture(6,depth,n,street,false,417),0),profile,1972];
    assert.equal(JSON.stringify(B.decide(...args)),JSON.stringify(box.BattleBots.decide(...args)));
  }
});

const create=require("../battle/value-bots"),C=create(B,"combined");
function flop(n,depth,seed) {
  let h=E.startHand({stacks:Array(6).fill(depth*2),button:0,bb:2,sb:1,handId:"value",seed});
  while(h.actor!==0)h=E.act(h,{type:"fold"});
  h=E.act(h,{type:"raise",raiseTo:5});
  while(h.street==="preflop")h=E.act(h,{type:n===2&&h.actor===1?"fold":"call"});
  while(h.actor!==0)h=E.act(h,{type:"check"});
  return E.view(h,0);
}
test("first bets keep the baseline immutable, legal, reproducible and affordable",async()=>{
  const counts={};
  for(const n of [2,3])for(const depth of [18,40])for(let i=1;i<=120;i++){
    const v=flop(n,depth,i),d=B.decide(v,profile,i),saved=JSON.stringify(d);
    const r=C.adjust(v,profile,d);
    assert.equal(JSON.stringify(d),saved);
    if(r===d)continue;
    const {action:a,diagnostic:g,basis:b}=r;
    assert.equal(d.action.type,"check");assert.equal(a.type,"raise");
    assert.ok(a.raiseTo>=v.legal.minRaiseTo&&a.raiseTo<v.legal.maxRaiseTo);
    assert.equal(g.activeJam,false);assert.equal(g.callOff,false);
    assert.equal(b.selectedSize,a.raiseTo);
    assert.equal(r.rngState,d.rngState);
    const row=g.candidates.find(x=>x.raiseTo===a.raiseTo);
    assert.ok(row.value>0&&row.edge>0&&!row.rejected);
    assert.deepEqual(await C.decideWorker(v,profile,i),r);
    assert.equal(create(B,g.change).adjust(v,profile,d).action.raiseTo,a.raiseTo);
    counts[g.change]=(counts[g.change]||0)+1;
  }
  for(const key of ["passive","multi","pressure"])assert.ok(counts[key]>0,key);
});
test("locked pots, no budget, non-flop decisions and unrelated switches keep B",()=>{
  const v=flop(2,18,42);
  for(const opts of [{samples:0},{samples:24}])assert.deepEqual(C.decide(v,profile,37,opts),B.decide(v,profile,37,opts));
  for(const street of ["preflop","turn","river"]){
    const args=[E.view(fixture(6,40,3,street,false,23),0),profile,232];
    assert.deepEqual(C.decide(...args),B.decide(...args));
  }
  const d=B.decide(v,profile,37);d.diagnostic.locked=[2];
  assert.equal(C.adjust(v,profile,d),d);
  assert.throws(()=>create(B,"typo"));
});

test("a paired board alone is not private value, and a made straight is",()=>{
  const v={hole:[0,5],board:[12,13,24]};
  assert.equal(C.made(v,{hand:{category:1}}),false);
  assert.equal(C.made({...v,hole:[0,14]},{hand:{category:3}}),true);
  assert.equal(C.made({...v,board:[8,12,16]},{hand:{category:4}}),true);
});
test("only a real raiser's tendency affects the re-raise adjustment",()=>{
  const v=flop(3,40,81);
  const d=B.decide(v,profile,7);
  v.hole=[24,25];v.legal={...v.legal,call:true,check:false,fold:true};
  const g=d.diagnostic;
  Object.assign(g,{hand:{category:1,relative:null,draw:0},share:.45,price:.26,realized:.85,standardError:.02,
    pressure:[{seat:1,raiseShift:0},{seat:2,raiseShift:0}],raises:2,aggressor:1,terminal:false,locked:[]});
  d.action={type:"call"};
  assert.equal(C.adjust(v,profile,d).action.type,"fold");
  assert.equal(create(B,"multi").adjust(v,profile,d),d);
  g.pressure[1].raiseShift=.35;
  assert.equal(C.adjust(v,profile,d).action.type,"fold");
  g.pressure[0].raiseShift=.35;
  assert.equal(C.adjust(v,profile,d),d);
  g.pressure[0].raiseShift=0;g.hand.draw=.16;
  assert.equal(C.adjust(v,profile,d),d);
  g.hand.draw=0;g.hand.relative=.99;
  assert.equal(C.adjust(v,profile,d),d);
});
test("future cards and hidden holes cannot affect value decisions",()=>{
  for(const seed of [1,17,31,93]){
    const v=flop(3,18,seed),before=structuredClone(v);
    const a=C.decide(v,profile,seed,{cacheSize:0});
    const b=C.decide({...v,id:"independent",deck:[4,7],burns:[19],players:v.players.map(p=>
      p.seat===v.seat?p:{...p,hole:[24,30]})},profile,seed,{cacheSize:0});
    assert.deepEqual([a.action,a.basis,a.rngState],[b.action,b.basis,b.rngState]);
    assert.deepEqual(v,before);
  }
});
