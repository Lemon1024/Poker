const test=require("node:test"),assert=require("node:assert/strict");
const B=require("../battle/bots"),E=require("../battle/engine"),O=require("../battle/opponent-model");
test("private permutations and repeated diagnostics leave sampled multiplayer decisions invariant",()=>{
  const roster=B.roster(3,9,23);
  let h=E.startHand({stacks:Array(9).fill(80),sb:1,bb:2,button:0,seed:193,handId:"hidden"});
  while(h.street!=="flop")h=E.act(h,{type:E.legalActions(h).check?"check":"call"});
  const v=E.view(h,h.actor),p=roster[h.actor];
  const d=B.decide(v,p,887,{cacheSize:0});
  assert.ok(!d.diagnostic.fallback);
  const other=structuredClone(h);
  [other.players[2].hole[0],other.burns[0],other.deck[0],other.deck[1]]=
    [other.burns[0],other.deck[0],other.deck[1],other.players[2].hole[0]];
  assert.ok(E.validate(other));
  O.read({schema:1,hands:Infinity,seats:[]},"x",roster);
  assert.deepEqual(B.decide(E.view(other,h.actor),p,887,{cacheSize:0}),d);
  assert.doesNotMatch(JSON.stringify(d.diagnostic),/"(hole|burns|deck|hands|dealRngState)"/);
  assert.equal(d.rngState,(Math.imul(887,1664525)+1013904223)>>>0);
});
