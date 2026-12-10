const test=require("node:test"),assert=require("node:assert/strict");
const F=require("../web/full-backup");
const S=require("../training/scenario-state");
const source={platform:"web",appVersion:"V2.4"};
test("validated solver cache, original range imports and live checkpoints round-trip",async()=>{
  const d=F.empty(),r=d.research;
  r.models=[require("../strategy/local-results")[0]];
  r.datasets=[require("./play-learn-fixtures.cjs").dataset()];
  const model=require("../docs/archive/poker_next_iteration/fixtures/gto_river_small_v1.json");
  const solver=require("../strategy/solver")(model);solver.iterate(3);
  r.active={model,checkpoint:solver.checkpoint(),maxIterations:500,seconds:10};
  const result=await F.decode(await F.encode(d,source));
  assert.deepEqual(result.data.research,JSON.parse(JSON.stringify(r)));
  assert.equal(require("../strategy/solver")(model,result.data.research.active.checkpoint).checkpoint().iterations,3);
  r.datasets[0].nodes[0].combos.pop();
  await assert.rejects(F.validate(d));
});
test("large research file keeps annotations, archived answers, pending rounds and previous versions",async()=>{
  const d=F.empty(),engine=require("../web/equity")();
  const request={mode:"fixed",hero:["As","Ah"],villain:["Ks","Kh"],board:[],samples:100,seed:5};
  const result=engine.analyze(request);
  d.research.history=Array.from({length:4000},(_,i)=>({id:"id"+i,time:"2026-11-29T00:00:00Z",name:"晚间",note:"复盘",request,result}));
  d.preflopTraining.previous["river-notes.training.v1.before.1.0.9"]={rangeVersion:"0.9",mistakes:[],round:null};
  const q={questionId:"q1",status:"ready",sourceKind:"local_equilibrium",actualInfosetReach:.1,
    quality:{exploitabilityBB:.01},gradingEligibility:"frequency_reference",
    actions:["fold","call"].map(action=>({action,frequency:.5,evBB:null,deltaBB:0,drift:0}))};
  let s=S.reduce(S.fresh(),{type:"start",mode:"action",questions:[q]},0,11);
  s=S.reduce(s,{type:"submit",answer:"fold"},1,12);
  d.scenarioTraining=s;
  const file=await F.encode(d,source);
  assert(file.length>1000000);
  const restored=(await F.decode(file)).data;
  assert.deepEqual(restored.scenarioTraining,s);
  assert.equal(restored.research.history.length,4000);
  assert.equal(restored.research.history[3999].note,"复盘");
  s.round.answers[0]={...s.round.answers[0],roundId:"foreign"};
  await assert.rejects(F.validate(d));
});
test("full file checks canonical digest and validates even rehashed invalid records",async()=>{
  const a=F.empty();
  const file=await F.encode(a,source);
  assert.deepEqual((await F.decode(file)).data,a);
  assert.equal(await F.hash({a:2,b:1}),await F.hash({b:1,a:2}));
  await assert.rejects(F.decode("{"));
  const doc=JSON.parse(file);
  doc.sections.profile.data.name="新名字";
  await assert.rejects(F.decode(JSON.stringify(doc)),/SHA/);
  for(const change of [b=>delete b.sections.profile,b=>b.schemaVersion=99,b=>b.sections.battle.complete=false,
    b=>b.sections.preferences.bytes++,b=>b.sections.profile.recordCount++,b=>b.sections.research.schemaVersion++]) {
    const {integrity,...b}=JSON.parse(file);
    change(b);integrity.payloadHash=await F.hash(b);
    await assert.rejects(F.decode(JSON.stringify({...b,integrity})),String(change));
  }
  for(const change of [d=>d.profile.avatar="other",d=>d.preferences.fast="yes",d=>d.preferences.audio={},
    d=>d.scenarioTraining={...S.fresh(),events:[{id:"1"}]},d=>d.preflopTraining.previous.foo={},
    d=>d.research.models=[{modelHash:"bad"}],d=>d.battle.events.push({})]){
    const d=F.empty();change(d);await assert.rejects(F.encode(d,source));
  }
});
test("merge keeps local preferences, unions favorites, remains idempotent and protects divergent rounds",async()=>{
  const a=F.empty(),b=F.empty();
  a.profile.name="本机"; b.profile.name="外机";b.profile.avatar="star";
  a.scenarioTraining={...S.fresh(),revision:1,favorites:["a"]};
  b.scenarioTraining={...S.fresh(),revision:2,favorites:["b"]};
  const {data,rows}=F.plan(a,b,"merge");
  assert.equal(rows.profile.conflicts,1);
  assert.deepEqual(data.profile,{name:"本机",avatar:"star"});
  assert.deepEqual(data.scenarioTraining.favorites,["a","b"]);
  assert.deepEqual(F.plan(data,b,"merge").data,data);
  assert.deepEqual(F.plan(a,b,"replace").data,b);
  assert.equal(a.scenarioTraining.favorites.length,1);
  for(const [i,d] of [a,b].entries())d.scenarioTraining.round={id:"r"+i,status:"active",answers:[]};
  assert.deepEqual(F.plan(a,b,"merge").blocked,["scenarioTraining"]);
  assert.equal(F.plan(a,b,"merge",{scenarioTraining:"local"}).data.scenarioTraining.round.id,"r0");
});
