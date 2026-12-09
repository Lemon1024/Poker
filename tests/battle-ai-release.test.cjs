const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),vm=require("node:vm");
const B=require("../.work/ai-quality-v2-baseline/battle/bots"),C=require("../battle/bots");
const E=require("../battle/engine"),{fixture}=require("../tools/calibrate-humanization.cjs");
test("offline default agrees with frozen B, experimental selection is explicit",()=>{
  const load=search=>{
    const box={URLSearchParams,location:{search},BattleBots:{...C},BattleEngine:E,createPokerEngine:require("../web/equity"),
      BattlePreflopPolicy:require("../battle/preflop-policy"),BattleShowdownPolicy:require("../battle/showdown-policy"),
      createBattleAnalysis:require("../battle/review").createBattleAnalysis};
    vm.runInNewContext(fs.readFileSync(require.resolve("../battle/stable-bots.js"),"utf8"),box);
    return box.BattleBots;
  };
  const normal=load(""),candidate=load("?aiQuality=v2"),other=load("?aiQuality=other");
  assert.equal(candidate.decide,C.decide);assert.notEqual(normal.decide,C.decide);
  let distinct=0;
  const compare=d=>JSON.stringify([d.action,d.rngState,d.basis]);
  for(const n of [2,3,4])for(const street of ["preflop","flop","turn","river"])for(const depth of [18,40,100,160]){
    const v=E.view(fixture(6,depth,n,street,false,417),0);
    const p={role:"standard",ability:1,sizing:0,appetite:0};
    const args=[v,p,1972],frozen=compare(B.decide(...args));
    assert.equal(compare(normal.decide(...args)),frozen);assert.equal(compare(other.decide(...args)),frozen);
    distinct+=Number(compare(candidate.decide(...args))!==frozen);
  }
  assert.ok(distinct>0);
});
