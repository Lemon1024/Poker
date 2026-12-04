const test=require("node:test");
const assert=require("node:assert/strict");
const training=require("../training/session.js");
const backup=require("../web/backup.js");
const checkpoints=require("../web/checkpoint-store.js");
const engine=require("../web/equity.js")();
const chart=require("../preflop/ranges.js");
const solver=require("../strategy/solver.js");
const fixture=require("../docs/archive/poker_next_iteration/fixtures/gto_river_small_v1.json");
const memory=()=>{
  const values=new Map();
  return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
};
const q={mode:"open",hero:"BTN",hand:"AA"};
const request={mode:"fixed",hero:["As","Ah"],villain:["Ks","Kh"],board:[],samples:100,seed:5};
const record={time:"2026-11-29T00:00:00Z",name:"晚间",note:"复盘",request,result:engine.analyze(request)};
function event(question=q) {
  return {id:"old/0",roundId:"old",time:1,rangeVersion:"0.1",question,action:"fold",tier:"high",source:"fixed",elapsedMs:null};
}
test("WebView native null or undefined falls back to a resumable v6 checkpoint; a tombstone suppresses it",()=>{
  // Captured from the solver in the original v6 desktop ZIP after one iteration.
  const legacy=String.raw`{"model":{"board":["2c","3d","7h","9s","Jc"],"root_pot":100,"remaining_stacks":{"oop":100,"ip":100},"oop_range":[{"cards":["Ad","As"],"weight":1}],"ip_range":[{"cards":["Qd","Qh"],"weight":1}],"betting_model":{"open_bets":[50],"raise_to_after_open":{}}},"checkpoint":{"algorithm":"simultaneous-cfr-v1","signature":"[\"2c 3d 7h 9s Jc\",100,100,[[[\"Ad As\",1]],[[\"Qd Qh\",1]]],[[\"root\",[\"check\",\"bet:50\"]],[\"check\",[\"check\",\"bet:50\"]],[\"check/bet:50\",[\"fold\",\"call\"]],[\"bet:50\",[\"fold\",\"call\"]]]]","iterations":1,"regrets":[-18.75,18.75,-6.25,6.25,-37.5,37.5,12.5,-12.5],"average":[0.5,0.5,0.5,0.5,0.25,0.25,0.5,0.5]},"maxIterations":100,"seconds":2,"preset":"custom"}`;
  const store=memory();
  store.setItem(checkpoints.key,legacy);
  let nativeValue;
  const bridge={readActiveCheckpoint:()=>nativeValue,readRanges:()=>"{}",page:()=>'{"records":[],"total":0}'};
  for (const absent of [undefined,null]) {
    nativeValue=absent;
    assert.equal(checkpoints.read(store,bridge),legacy);
    const [entry]=backup.collect(store,bridge).checkpoints;
    const resumed=solver(entry.model,entry.checkpoint);
    resumed.iterate(1);
    assert.equal(resumed.checkpoint().iterations,2);
    nativeValue=JSON.stringify({...entry,checkpoint:resumed.checkpoint()});
    assert.equal(checkpoints.read(store,bridge),nativeValue);
  }
  nativeValue="";
  assert.equal(checkpoints.read(store,bridge),null);
  assert.deepEqual(backup.collect(store,bridge).checkpoints,[]);
  assert.equal(store.getItem(checkpoints.key),legacy);
});
test("native checkpoint storage preserves a legacy read, native export/restore, and explicit deletion",()=>{
  const store=memory(),dest=memory();
  let stored=null;
  const bridge={readActiveCheckpoint:()=>stored,writeActiveCheckpoint:value=>{stored=value;return true;},
    page:()=>JSON.stringify({records:[],total:0}),readRanges:()=>"{}"};
  const model=fixture.input??fixture.model??fixture;
  const game=solver(model);game.iterate(2);
  const initial={model,checkpoint:game.checkpoint(),maxIterations:100,seconds:2,preset:"custom"};
  const legacy=JSON.stringify(initial);
  store.setItem(checkpoints.key,legacy);
  assert.equal(checkpoints.read(store,bridge),legacy);
  game.iterate(3);
  checkpoints.write(store,bridge,JSON.stringify({...initial,checkpoint:game.checkpoint()}));
  assert.equal(store.getItem(checkpoints.key),legacy);
  const exported=backup.collect(store,bridge);
  assert.equal(exported.checkpoints[0].checkpoint.iterations,5);
  checkpoints.write(store,bridge,null);
  assert.equal(checkpoints.read(store,bridge),null);
  assert.deepEqual(backup.collect(store,bridge).checkpoints,[]);
  backup.restore(dest,bridge,exported);
  assert.equal(JSON.parse(checkpoints.read(dest,bridge)).checkpoint.iterations,5);
  assert.equal(dest.getItem(checkpoints.key),null);
});
test("resuming a different checkpoint preserves the other model and never deletes a newer snapshot",()=>{
  const store=memory();
  const original={model:{root_pot:111},checkpoint:{signature:"A",algorithm:"CFR",iterations:10}};
  const imported={model:{root_pot:100},checkpoint:{signature:"B",algorithm:"CFR",iterations:15}};
  const stale={...original,checkpoint:{...original.checkpoint,iterations:4}};
  assert.ok(checkpoints.save(store,null,original));
  assert.equal(checkpoints.clearIfCurrent(store,null,imported),false);
  assert.equal(checkpoints.clearIfCurrent(store,null,stale),false);
  assert.equal(checkpoints.save(store,null,stale),false);
  assert.deepEqual(JSON.parse(checkpoints.read(store,null)),original);
  assert.ok(checkpoints.save(store,null,imported));
  assert.deepEqual(JSON.parse(checkpoints.readLibrary(store,null)),[original]);
  assert.ok(checkpoints.clearIfCurrent(store,null,imported));
  assert.equal(checkpoints.read(store,null),null);
  assert.deepEqual(JSON.parse(checkpoints.readLibrary(store,null)),[original]);
});
test("range upgrade keeps raw recovery, isolates old grades and retires the old round exactly once",()=>{
  const store=memory(),raw=JSON.stringify({rangeVersion:"0.1",round:{type:"fixed",questions:[q],answers:["fold"],index:0},
    mistakes:[q,{...q,hand:"bad"}],events:[event()]});
  store.setItem(training.key,raw);
  const migrated=training.read(store);
  assert.equal(store.getItem(training.key+".before.1.0.1"),raw);
  assert.equal(migrated.rangeVersion,chart.version);
  assert.deepEqual(migrated.mistakes,[q]);assert.equal(migrated.round,null);
  assert.deepEqual(migrated.events,[event()]);assert.equal(training.learning(migrated).size,0);
  assert.deepEqual(migrated.rechecks,[training.questionKey(q)]);
  assert.equal(migrated.archives[0].reason,"range-upgrade");
  assert.deepEqual(training.read(store),migrated);
  const broken={...store,getItem:k=>k===training.key?raw:null,setItem:()=>{throw Error("quota");}};
  assert.equal(training.write(training.read(broken),broken),false);
  assert.equal(broken.getItem(training.key),raw);
});
test("answered events survive round changes and restart; spaced reviews reappear after one then three days",()=>{
  const state=training.fresh(),store=memory(),day=86400000;
  state.round={id:"r1",type:"fixed",questions:[q],answers:[],index:0,shown:1000};
  const advice=chart.recommend(training.getSpot(q),q.hand);
  assert.equal(training.submit(state,"fold",1400),true);
  assert.equal(training.submit(state,"fold",1401),false);
  assert.equal(state.events[0].elapsedMs,400);assert.equal(state.events.length,1);
  training.next(state,1500);training.write(state,store);
  const restored=training.read(store);assert.equal(restored.archives.length,1);
  assert.equal(training.start(restored,"weak",null,null,Math.random,1600),true);
  assert.equal(training.start(restored,"review",null,null,Math.random,1700),true);
  assert.equal(training.submit(restored,advice.primary,2000),true);training.next(restored,2100);
  assert.deepEqual(training.reviewQueue(restored,day+1999),[]);
  assert.deepEqual(training.reviewQueue(restored,day+2000),[q]);
  assert.equal(training.start(restored,"review",null,null,Math.random,day+2000),true);
  training.submit(restored,advice.primary,day+2300);
  assert.deepEqual(training.reviewQueue(restored,4*day+2299),[]);
  assert.deepEqual(training.reviewQueue(restored,4*day+2300),[q]);
  assert.equal(restored.events.length,3);assert.equal(training.learning(restored).get(training.questionKey(q)).misses,1);
});
test("backup restores old results and exercises duplicate import, conflicting range and incompatible checkpoint",()=>{
  const src=memory(),dest=memory(),keys=backup.keys;
  src.setItem(keys.history,JSON.stringify([{...record,result:{...record.result,engineVersion:undefined}}]));
  src.setItem(keys.ranges,JSON.stringify({btn:"As Ks 1",co:"Ac Ad 0.5"}));
  dest.setItem(keys.ranges,JSON.stringify({btn:"Ah Kh 0.25"}));
  const old={rangeVersion:"0.1",mistakes:[q],round:null,events:[event()]};
  src.setItem(keys.training,JSON.stringify(old));
  const model=fixture.input??fixture.model??fixture;
  const game=solver(model);game.iterate(1);
  const compatible={model,checkpoint:game.checkpoint(),maxIterations:100,seconds:2,preset:"equal"};
  src.setItem(keys.checkpoint,JSON.stringify(compatible));
  src.setItem(keys.library,JSON.stringify([{...compatible,checkpoint:{algorithm:"old-cfr"}}]));
  const bundle=backup.collect(src);bundle.schemaVersion=1;
  assert.deepEqual(backup.restore(dest,null,bundle),{history:1,ranges:1,events:1});
  assert.deepEqual(JSON.parse(dest.getItem(keys.ranges)),{btn:"Ah Kh 0.25",co:"Ac Ad 0.5"});
  const rebuilt=backup.collect(dest);
  assert.equal(rebuilt.history[0].result.engineVersion,"legacy-unversioned");
  assert.equal(rebuilt.history[0].note,"复盘");assert.equal(rebuilt.training.events[0].tier,"high");
  assert.deepEqual(rebuilt.checkpoints[0].checkpoint,compatible.checkpoint);
  assert.deepEqual(rebuilt.checkpoints[1].model,model);assert.equal(rebuilt.checkpoints[1].checkpoint,null);
  assert.deepEqual(backup.restore(dest,null,bundle),{history:0,ranges:0,events:0});
  assert.deepEqual(backup.collect(dest),rebuilt);
});
test("corrupt sections and failed persistence leave prior data intact",()=>{
  const store=memory(),bundle=backup.collect(store);
  store.setItem(backup.keys.ranges,JSON.stringify({existing:"As Ks 1"}));
  bundle.history=[record];
  for (const bad of [{schemaVersion:9},{ranges:{broken:"oops"}},{training:{...bundle.training,events:[{}]}},
    {history:[{...record,result:{...record.result,equity:-1}}]},{checkpoints:[{model:{}}]}]) {
    const before=[...store.values];
    assert.throws(()=>backup.restore(store,null,{...bundle,...bad}));assert.deepEqual([...store.values],before);
  }
  const before=[...store.values],put=store.setItem;
  store.setItem=(k,v)=>{if (k===backup.keys.history) throw Error("quota");put(k,v);};
  assert.throws(()=>backup.restore(store,null,bundle));assert.deepEqual([...store.values],before);
});
test("2,400 history records search, edit and delete in pages; native list requests only one small page",()=>{
  const store=memory(),count=2400;
  const records=Array.from({length:count},(_,i)=>({...record,id:String(i),name:"第"+i+"局",note:i%13?"":"目标"}));
  store.setItem(backup.keys.history,JSON.stringify(records));
  const filtered=backup.listPage(store,null,"目标",12,12);
  assert.equal(filtered.total,Math.ceil(count/13));assert.equal(filtered.records.length,12);
  assert.equal(filtered.records[0].id,String(12*13));
  backup.modifyLocal(store,"156",{name:"单局",note:"稀有搜索词"});
  assert.equal(backup.listPage(store,null,"稀有搜索词",0,12).total,1);
  backup.modifyLocal(store,"156",null);assert.equal(backup.listPage(store,null,"稀有搜索词",0,12).total,0);
  const calls=[],native={page:(q,offset,limit)=>{calls.push([q,offset,limit]);return JSON.stringify({total:2400,records:records.slice(offset,offset+limit)});}};
  assert.equal(backup.listPage(memory(),native,"",24,12).records.length,12);
  assert.deepEqual(calls,[["",24,12]]);
});
test("backup cross-validates exact counts, methods, next-card blockers, seed and sample budget before writing",()=>{
  const store=memory(),b=backup.collect(store),r={mode:"range",hero:["As","Ks"],board:["2s","7s","Td"],
    range:"weighted",rangeText:"9c 9d 1"};
  const exact={...record,request:r,result:engine.analyze(r)};
  b.history=[exact];backup.validate(b);
  const damaged=[
    s=>{s.method="showdown";},
    s=>{const row=s.rows[0];row.wins*=2;row.ties*=2;row.losses*=2;row.total*=2;},
    s=>{s.nextCards[0].combos++;},
    s=>{s.nextCards[0].probability=0;},
    s=>{s.nextCards[0].deltaPoints=200;},
    s=>{s.currentCounts.losing=99;},
    s=>{s.nextCards=undefined;}
  ];
  for (const mutate of damaged) {
    const bad=structuredClone(b); mutate(bad.history[0].result);
    assert.throws(()=>backup.restore(store,null,bad));assert.equal(store.values.size,0);
  }
  for (const change of [{samples:1000},{seed:10},{prng:"test"},{standardError:1}]) {
    const bad={...record,result:{...record.result,sampling:{...record.result.sampling,...change}}};
    assert.throws(()=>backup.restore(store,null,{...b,history:[bad]}));assert.equal(store.values.size,0);
  }
});
test("same-round restore advances to recorded answers and prevents scoring a synced question twice",()=>{
  const local=memory(),remote=memory(),state=training.fresh();
  training.start(state,"mixed");
  training.write(state,local);
  const first=state.round.questions[0],move=chart.recommend(training.getSpot(first),first.hand).primary;
  training.submit(state,move);training.write(state,remote);
  backup.restore(local,null,backup.collect(remote));
  const merged=training.read(local);
  assert.deepEqual(merged.round.answers,[move]);assert.equal(merged.events.length,1);
  assert.equal(training.submit(merged,move),false);
  training.next(state);
  training.write(state,remote);
  backup.restore(local,null,backup.collect(remote));
  assert.equal(training.read(local).round.index,1);
});
test("same-chart legacy migration archives an unusable round and retains verifiable answers by original index",()=>{
  const store=memory();
  const old={rangeVersion:chart.version,mistakes:[q],round:{type:"mixed",index:2,
    questions:[q,{...q,hand:"bad"},q],answers:["fold","fold","open"]}};
  old.round.answers[2]=chart.recommend(training.getSpot(q),q.hand).primary;
  const raw=JSON.stringify(old);store.setItem(training.key,raw);
  const migrated=training.read(store);
  assert.equal(migrated.round,null);
  assert.equal(migrated.archives.length,1);assert.equal(migrated.archives[0].reason,"invalid-round");
  assert.equal(migrated.archives[0].answered,3);
  const roundId=migrated.archives[0].id;
  assert.deepEqual(migrated.events.map(e=>[e.id,e.action,e.tier,e.time]),[
    [roundId+"/0","fold","avoid",null],[roundId+"/2",old.round.answers[2],"high",null]]);
  assert.deepEqual(migrated.mistakes,[q]);
  assert.equal(store.getItem(training.key+".before.1."+chart.version),raw);
  assert.deepEqual(training.read(store),migrated);
  assert.deepEqual(backup.validate(backup.collect(store)).training,migrated);
});

test("compatible checkpoint beyond iteration budget is rejected before any backup mutation",()=>{
  const store=memory(),before=backup.collect(store),model=fixture.input??fixture.model??fixture;
  const game=solver(model);game.iterate(2);
  const entry={model,checkpoint:game.checkpoint(),maxIterations:1,seconds:2,preset:"custom"};
  assert.throws(()=>backup.restore(store,null,{...before,ranges:{sample:"As Ks 1"},checkpoints:[entry]}));
  assert.equal(store.values.size,0);
  const equalBudget={...entry,maxIterations:2};
  backup.restore(store,null,{...before,checkpoints:[equalBudget]});
  assert.equal(backup.collect(store).checkpoints[0].checkpoint.iterations,2);
});
