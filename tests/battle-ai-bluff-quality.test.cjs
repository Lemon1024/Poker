const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../battle/engine'),B=require('../battle/bots'),O=require('../battle/opponent-model');
const {fixture}=require('../tools/calibrate-humanization.cjs');
const profile={role:'maniac',ability:1,appetite:0,sizing:0};
test('off-chart steal attempts have positive EV and bounded exposure, even with a full cache',()=>{
  let raised=0;
  for(const size of [6,9])for(const n of [2,3,4]){
    const h=fixture(size,40,n,'preflop',false,127);
    const reads=h.players.map(()=>({foldSteal:{mean:.94,samples:60},threeBet:{mean:.02,samples:60}}));
    const v={...E.view(h,0),reads};
    const d=B.decide(v,profile,1972,{cacheSize:1});
    if(d.action.type==='raise'){
      raised++;
      const row=d.diagnostic.candidates.find(a=>a.raiseTo===d.action.raiseTo);
      assert.ok(row.value>0 && !row.jam && !row.rejected);
      assert.equal(d.basis.strategyClass,'steal');
    }
    assert.ok(B.cacheStats().size<=1);
    assert.ok(E.validate(E.act(h,d.action)));
  }
  assert.ok(raised>0);
});
test('public turn decision is invariant to hidden cards, future river, burns and statistics queries',()=>{
  const h=fixture(9,100,2,'turn',false,107);
  const before=B.decide(E.view(h,0),profile,763);
  const copy=structuredClone(h);
  [copy.players[2].hole[1],copy.burns[0],copy.deck[copy.deck.length-2]]=
    [copy.burns[0],copy.deck.at(-2),copy.players[2].hole[1]];
  assert.ok(E.validate(copy));O.read(null,'x',[null,{name:'A'}]);
  assert.deepEqual(B.decide(E.view(copy,0),profile,763),before);
  assert.equal(before.rngState,(Math.imul(763,1664525)+1013904223)>>>0);
  assert.doesNotMatch(JSON.stringify(before.basis),/hole|deck|seed|burn|samples/);
});
test('equity samples can fail safely, and a retry is reproducible',()=>{
  const v=E.view(fixture(6,40,2,'flop',false,123),0);
  const options={cacheSize:0};
  // An incompatible projected range is represented by an exhausted sampler.
  const analysis=require('../battle/review');
  const original=analysis.createBattleAnalysis;
  const id=require.resolve('../battle/bots'),cached=require.cache[id];
  try {
    analysis.createBattleAnalysis=()=>({estimate(){throw Object.assign(Error('empty'),{code:'RANGE_SAMPLES_INSUFFICIENT'});}});
    delete require.cache[id];
    const result=require(id).decide(v,profile,7,options);
    assert.equal(result.diagnostic.fallback,'RANGE_SAMPLES_INSUFFICIENT');
    assert.equal(result.action.type,'check');
  } finally {analysis.createBattleAnalysis=original;require.cache[id]=cached;}
  assert.deepEqual(B.decide(v,profile,7,options),B.decide(v,profile,7,options));
});
