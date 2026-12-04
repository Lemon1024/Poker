const test = require("node:test");
const assert = require("node:assert/strict");
const G = require("../training/grading.js");

const move = (action,frequency,evBB,deltaBB=0,drift=0) => ({action,frequency,evBB,deltaBB,drift});
function question(i=0,actions=[move("fold",0,0),move("call",.339,1.188),move("raise",.661,1.187)]) {
  return {questionId:"q"+i,modelHash:"m",resultId:"r",nodeId:"after-bet",heroSeat:"BTN",
    familyId:"SRP-BTN-BB",heroView:"IP",street:"river",topics:["R02"],originTableSize:null,
    syllabusVersion:"sc1",resultVersion:"sc1",curriculumNamespace:"custom",sourceKind:"local_equilibrium",
    gradingEligibility:"ev",actualInfosetReach:.1,status:"ready",quality:{exploitabilityBB:.01,iterations:50},actions};
}

test("conditional sizing average retains missing, known zero and single-size EV",()=>{
  const raw=[move("fold",.2,0),move("call",.3,1),move("raise",.3,2),move("raise",.2,3)];
  const group=()=>G.aggregate(raw).at(-1);
  assert.equal(group().frequency,.5);
  assert.ok(Math.abs(group().evBB-2.4)<1e-12);
  raw[3].evBB=null;
  assert.equal(group().evBB,null);
  raw[3].frequency=0;raw[2].frequency=.5;
  assert.equal(group().evBB,2);
  raw[2].frequency=0;raw[1].frequency=.8;
  assert.equal(group().frequency,0);assert.equal(group().evBB,null);
  raw.pop();assert.equal(group().evBB,2);
  raw[2].frequency=null;
  assert.throws(group);
});

test("action scores the exact combination, never a hand-class EV ordering",()=>{
  const a=question(0,[move("raise",1,5),move("call",0,4)]);
  const b=question(1,[move("raise",0,-4),move("call",1,1)]);
  assert.equal(G.action(a,"raise").kind,"accepted");
  assert.equal(G.action(b,"raise").loss,5);
  assert.equal(G.action(b,"call").kind,"accepted");
  assert.throws(()=>G.action(b,"bet"));
});

test("positive mixes, exact zeros, residuals and uncertain values are distinguished",()=>{
  const q=question();
  assert.equal(G.action(q,"call").kind,"accepted");
  assert.equal(G.action(q,"raise").kind,"accepted");
  assert.equal(G.action(q,"fold").kind,"loss");
  q.actions[0].evBB=1.17;
  assert.equal(G.action(q,"fold").kind,"equivalent");
  q.actions[0].evBB=1.16;
  q.actions.forEach(a=>a.deltaBB=.005);
  assert.equal(G.action(q,"fold").kind,"reference");
  q.actions[0].evBB=1.15;
  assert.equal(G.action(q,"fold").kind,"loss");
  q.actions[0].evBB=null;
  assert.equal(G.action(q,"fold").loss,null);
  q.actions[0].evBB=0;q.actions[1].deltaBB=null;
  assert.equal(G.action(q,"fold").kind,"reference");
  const residual=question(1,[move("check",.00001,0,0,.0001),move("bet",.99999,3)]);
  assert.equal(G.action(residual,"check").residual,true);
  assert.equal(G.action(residual,"check").kind,"loss");
  residual.actions[0].drift=.04;
  assert.equal(G.action(residual,"check").kind,"reference");
  for(const patch of [{actualInfosetReach:0},{actualInfosetReach:1e-11},{status:"budget_exhausted"},{gradingEligibility:"reference_only"}]){
    assert.equal(G.action({...question(),...patch},"fold").kind,"reference");
  }
  const pub={...question(),sourceKind:"public_example",gradingEligibility:"frequency_reference"};
  assert.equal(G.action(pub,"fold").kind,"reference");
  assert.match(G.action(pub,"call").label,/采用|策略内/);
});

test("frequency inputs enforce integers, sum and tied optimal rounding without altering TV",()=>{
  const q=question();
  q.actions.forEach(a=>a.frequency=1/3);
  for(const u of [[34,33,33],[33,34,33],[33,33,34]]) {
    const g=G.frequency(q,u);
    assert.equal(g.matched,true);
    assert.ok(Math.abs(g.similarity-99.33333333333)<1e-9);
  }
  for(const u of [[33,33,33],[34,34,34],[-1,1,100],[.5,99.5,0],[100,0],[null,50,50],["0",0,100]]) {
    assert.throws(()=>G.frequency(q,u));
  }
  assert.equal(G.frequency(q,[30,30,40]).matched,false);
  q.actions[0].frequency=null;
  assert.throws(()=>G.frequency(q,[30,30,40]));
});

test("root quality gates local results but never supplies local uncertainty",()=>{
  const q={...question(),quality:{exploitabilityBB:.019,iterations:50}};
  assert.equal(G.assess(q).eligible,true);
  q.quality.exploitabilityBB=.021;
  assert.equal(G.assess(q).eligible,false);
  q.quality.exploitabilityBB=.00001;
  q.actions[2].deltaBB=null;
  assert.equal(G.assess(q).eligible,false);
});

const S=require("../training/scenario-state.js");
const legacy=require("../training/session.js");
const pool=Array.from({length:14},(_,i)=>question(i));
const start=(state=S.fresh(),params={})=>S.reduce(state,{type:"start",mode:"action",count:10,questions:pool,...params});
const submit=(state,answer="call")=>S.reduce(state,{type:"submit",answer});
const next=state=>S.reduce(state,{type:"next"});
const skip=state=>S.reduce(state,{type:"skip"});

test("fallback preserves serialized legacy exercise and backup identity",()=>{
  const old=legacy.fresh();
  legacy.start(old,"mixed");legacy.submit(old,"fold");
  const raw=JSON.stringify(old);
  const restored=legacy.migrate(JSON.parse(raw),true);
  assert.equal(legacy.sourceKind(restored.events[0]),"legacy_teaching");
  assert.equal(JSON.stringify(restored),raw);
  assert.deepEqual(S.fresh().events,[]);
});

test("3/10 restore preserves answer snapshots, duplicate and stale commits are rejected",()=>{
  const bank=structuredClone(pool);
  let state=start(undefined,{questions:bank});
  bank.forEach(q=>q.actions[0].evBB=100);
  for(let i=0;i<3;i++) state=next(submit(state));
  const restored=JSON.parse(JSON.stringify(state));
  assert.equal(restored.round.index,3);
  assert.equal(restored.round.questions[3].actions[0].evBB,0);
  assert.equal(restored.events.length,3);
  const answered=submit(restored);
  assert.throws(()=>submit(answered));
  assert.throws(()=>S.reduce(answered,{type:"next"},restored.revision),{code:"stale"});
  assert.throws(()=>start(answered));
  const switched=start(answered,{replace:true});
  assert.equal(switched.archives[0].answered,4);
  assert.equal(switched.events.length,4);
  assert.equal(switched.round.index,0);
});

test("skips rotate into frozen reserves, wrong answers count, repeat coverage cannot grow",()=>{
  let state=start(undefined,{questions:[...pool,pool[0]]});
  const initial=state.round.questions[0];
  state=skip(state);
  assert.notEqual(state.round.questions[0].questionId,initial.questionId);
  assert.equal(state.events.length,0);
  for(let i=0;i<10;i++) state=next(submit(state,"fold"));
  assert.equal(S.ongoing(state),false);
  assert.equal(S.summary(state.round).loss,10);
  assert.equal(state.archives.length,1);
  assert.equal(S.progress(state,pool,"action").completed,true);
  assert.equal(S.progress(state,pool,"frequency").distinct,0);
  assert.equal(S.progress(state,pool.map(q=>({...q,resultVersion:"new"})),"action").distinct,0);
  const redo=S.review(state,pool,"action");
  assert.equal(redo.length,14);
  assert.ok(!state.events.some(e=>e.question.questionId===redo[0].questionId));
  assert.equal(S.review(state,pool,"action",true).length,10);
  state=start(state,{questions:redo,review:true});
  for(let i=0;i<10;i++) state=next(submit(state));
  assert.equal(S.progress(state,pool,"action").distinct,10);
  assert.equal(state.events[0].grade.kind,"loss");
  assert.equal(S.review(state,pool,"action",true).length,4);
});

test("short rounds, favorites and mode-specific diagnostics respect first attempts",()=>{
  assert.throws(()=>start(undefined,{count:20}));
  let state=start(undefined,{questions:[pool[0],pool[0]],mode:"frequency"});
  assert.equal(state.round.count,1);
  state=skip(state);
  state=S.reduce(state,{type:"favorite"});
  state=next(submit(state,[0,34,66]));
  assert.deepEqual(state.events[0].answer,[0,.34,.66]);
  assert.equal(S.summary(state.round).matched,1);
  assert.equal(S.review(state,pool,"action",true).length,1);
  assert.match(S.progress(state,pool,"frequency").diagnosis,/样本不足/);
  assert.equal(S.progress(state,pool,"frequency").completed,false);
  const more=Array.from({length:30},(_,i)=>question(i));
  state=S.fresh();
  for(let i=0;i<3;i++) {
    state=start(state,{questions:more.slice(10*i,10*i+10)});
    for(let j=0;j<10;j++) state=next(submit(state,"raise"));
  }
  const p=S.progress(state,more,"action");
  assert.match(p.diagnosis,/加注偏多/);
  assert.ok(Math.abs(p.expectedRaises-19.83)<1e-10);
  assert.equal(p.actualRaises,30);
});
