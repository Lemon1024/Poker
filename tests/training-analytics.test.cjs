"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const A=require("../training/analytics.js"),S=require("../training/scenario-state.js"),T=require("../training/session.js");

const NOW=Date.UTC(2026,11,10),DAY=86400000;
const options={now:NOW};
function teaching(id,patch={}){
  return {id,roundId:"teach",rangeVersion:"1.0.0",source:"quick",time:NOW-DAY,tier:"high",action:"raise",
    question:{mode:"open",hero:"BTN",hand:"AKs"},...patch};
}
function scenario(id,changes={},patch={}){
  const question={questionId:id,curriculumNamespace:"custom",syllabusVersion:"sc1",sourceKind:"local_equilibrium",
    sourceType:"solver",datasetId:"camp-custom-hu",datasetVersion:"sc1",resultVersion:"sc1",qualityStatus:"converged",
    originTableSize:null,familyId:"SRP-BTN-BB",heroView:"IP",heroSeat:"BTN",street:"river",modelHash:"model",
    resultId:"result",nodeId:"node-"+id,groupingVersion:"direction-v1",board:["2d","3c","4s","6c","7c"],
    heroCards:["As","Kd"],history:"无人下注",gradingEligibility:"ev",status:"ready",
    actions:[{action:"check",frequency:1,evBB:1,deltaBB:.001},{action:"bet",frequency:0,evBB:.5,deltaBB:.001}],
    ...changes};
  return {id,roundId:"scene",mode:"action",sourceKind:question.sourceKind,time:NOW-DAY,question,
    review:false,hinted:false,repeated:false,answer:"bet",
    grade:{kind:"loss",loss:.5,lower:.498,upper:.502},rules:{version:"interval-v1",epsilonBB:.02},...patch};
}
const teachingState=events=>({...T.fresh(),events});
const sceneState=events=>({...S.fresh(),events});
const measure=(teaching,scene,filter=options)=>A.analyze(teaching,scene,filter);
const freeze=x=>{
  if(x&&typeof x==="object"&&!Object.isFrozen(x)){Object.freeze(x);Object.values(x).forEach(freeze);}
  return x;
};

test("翻前教学按范围版本和首次非复习事件分组，时间过滤发生在去重后",()=>{
  const a=teaching("a",{time:NOW-31*DAY,tier:"avoid"});
  const u=teaching("unknown",{rangeVersion:undefined,time:null,tier:"low",question:{mode:"open",hero:"CO",hand:"QQ"}});
  const state=freeze(teachingState([teaching("later"),teaching("review",{source:"review",time:NOW-45*DAY}),
    a,{...a,tier:"high",time:NOW},u,teaching("other-version",{rangeVersion:"2.0.0",tier:"low",time:NOW-30*DAY})]));
  const all=measure(state,sceneState([])).teaching;
  assert.equal(all.first,3);
  assert.equal(all.groups.find(g=>g.rangeVersion==="1.0.0").avoid,1);
  assert.equal(all.groups.find(g=>g.rangeVersion==="2.0.0").low,1);
  assert.equal(all.groups.find(g=>g.legacy).first,1);
  assert.equal(all.groups[0].breakdown.every(x=>x.hero&&x.mode&&x.handGroup),true);
  const recent=measure(state,sceneState([]),{...options,period:"last30"}).teaching;
  assert.equal(recent.first,1);
  assert.equal(recent.groups[0].rangeVersion,"2.0.0");
});

test("场景排除复习、提示和重复，按 ID 与精确局面去重，保留最早记录",()=>{
  const a=scenario("a",{}, {time:NOW-31*DAY});
  const alias=scenario("alias",{...a.question,questionId:"alias",heroCards:["Kd","As"]},{grade:{kind:"accepted",loss:0,lower:0,upper:.001}});
  const sameQuestionNewRules={...a,id:"rescore",time:NOW,rules:{version:"v2"}};
  const result=measure(null,freeze(sceneState([alias,sameQuestionNewRules,
    scenario("a",{}, {time:NOW}),a,
    scenario("review",{}, {review:true}),scenario("hint",{}, {hinted:true}),scenario("repeat",{}, {repeated:true})])));
  assert.equal(result.teaching,null);
  assert.equal(result.action.first,1);
  assert.equal(result.action.groups[0].loss,1);
  assert.equal(measure(null,sceneState([alias,a]),{...options,period:"last30"}).action.first,0);
});

test("桌型、模型、结果版本、数据集、评分规则和街道不能混为一个单元",()=>{
  const events=[scenario("baseline")];
  const variants=[{originTableSize:6},{modelHash:"v2"},{resultId:"r2"},{datasetVersion:"sc2"},
    {datasetId:"alt"},{street:"turn",board:["2d","3c","4s","6c"]},{heroView:"OOP"},
    {familyId:"3BP-BTN-BB"},{sourceKind:"public_example",sourceType:"public"}, {groupingVersion:"direction-v2"}];
  for(const [i,v] of variants.entries())events.push(scenario("q"+i,{...v,questionId:"baseline"}));
  events.push(scenario("other-rules",{}, {rules:{version:"interval-v2",epsilonBB:.03}}));
  const action=measure(null,sceneState(events)).action;
  assert.equal(action.groups.length,events.length);
  assert.equal(action.first,events.length);
  assert.ok(action.groups.every(g=>g.sample==="insufficient"&&g.first===1));
});

test("参考题不参与评分，EV 缺值、误差界异常、启发式、来源不符时禁用均值",()=>{
  const reliable=scenario("reliable");
  const ref=scenario("reference",{}, {grade:{kind:"reference",loss:0,lower:0,upper:.05}});
  const state=sceneState([reliable,ref]);
  let group=measure(null,state).action.groups[0];
  assert.equal(group.first,2);
  assert.equal(group.gradable,1);
  assert.equal(group.reference,1);
  assert.equal(group.averageLossBB,.5);
  const invalid=[
    scenario("invalid-grade",{}, {grade:{kind:"accepted",loss:null,lower:0,upper:.02}}),
    scenario("uncertainty", {actions:[...reliable.question.actions.slice(0,1),{action:"bet",frequency:0,evBB:.5,deltaBB:null}]}),
    scenario("mismatch",{}, {sourceKind:"public_example"}),
    scenario("heuristic",{sourceType:"heuristic"})
  ];
  for(const e of invalid){
    const groups=measure(null,sceneState([reliable,e])).action.groups;
    assert.ok(groups.some(g=>g.averageLossBB===null));
  }
});

test("动作与频率永远独立，频率缺值不按零处理",()=>{
  const a=scenario("a");
  const freq=(id,similarity,matched)=>scenario(id,{}, {mode:"frequency",grade:{kind:"frequency",similarity,matched}});
  const result=measure(teachingState([]),sceneState([a,{...freq("a",100,true),id:"f1"},
    freq("f2",80,false),freq("f3",null,false),freq("f4",105,true)]));
  assert.equal(result.action.first,1);
  assert.equal(result.frequency.first,4);
  assert.equal(result.frequency.groups[0].samples,2);
  assert.equal(result.frequency.groups[0].matched,1);
  assert.equal(result.frequency.groups[0].averageSimilarity,90);
  assert.equal(result.frequency.groups[0].averageLossBB,undefined);
});

test("统计门槛采用同一完整单元，旧记录缺来源或时间时隔离",()=>{
  const items=n=>Array.from({length:n},(_,i)=>scenario("sample"+i));
  for(const [n,expected] of [[9,"insufficient"],[10,"preliminary"],[29,"preliminary"],[30,"enough"]]){
    const state=freeze(sceneState(items(n)));
    const result=measure(null,state).action.groups[0];
    assert.equal(result.sample,expected);
    assert.equal(result.first,n);
  }
  const cross=sceneState([...items(29),scenario("version",{modelHash:"other"}),scenario("unknown",{datasetId:undefined}),
    scenario("invalidTime",{}, {time:NaN})]);
  assert.ok(measure(null,cross).action.groups.every(g=>g.sample!=="enough"));
  assert.equal(measure(null,cross).action.groups.filter(g=>g.legacy).length,2);
});

test("缺读的两套存储独立，已读空状态和原始收藏及最近时间可辨",()=>{
  assert.deepEqual(measure(null,null),{teaching:null,action:null,frequency:null,favorites:null,lastTime:null});
  const state=freeze({...sceneState([scenario("latest",{}, {time:NOW})]),favorites:["latest"]});
  const result=measure(null,state);
  assert.equal(result.action.first,1);
  assert.equal(result.frequency.first,0);
  assert.equal(result.favorites,1);
  assert.equal(result.lastTime,NOW);
  assert.equal(result.teaching,null);
});


test("单轮总结使用保存的评分，按评分条件分开展示频率均值",()=>{
  const ref=scenario("reference",{}, {grade:{kind:"reference",loss:null}});
  const action=A.summarizeRound({mode:"action",answers:[ref]});
  assert.equal(action.answered,1);
  assert.equal(action.groups[0].gradable,0);
  assert.equal(action.groups[0].reference,1);
  const freq=(id,m,similarity)=>scenario(id,{modelHash:m},{mode:"frequency",grade:{kind:"frequency",similarity,matched:false}});
  const summary=A.summarizeRound({mode:"frequency",answers:[freq("a","first",60),freq("b","second",80),freq("c","third",null)]});
  assert.equal(summary.groups.length,3);
  assert.deepEqual(summary.groups.map(g=>g.averageSimilarity),[60,80,null]);
});
test("相近新题要求同模型同节点同来源，换 ID 或使用旧版不得进入候选",()=>{
  const existing=scenario("seed",{nodeId:"node"}).question;
  const alias={...existing,questionId:"alias",heroCards:["Kd","As"]};
  const same={...existing,questionId:"new",heroCards:["Jh","Td"]};
  const otherDataset={...same,questionId:"dataset",datasetId:"other"};
  const otherNode={...same,questionId:"node",nodeId:"other-node"};
  const otherModel={...same,questionId:"model",modelHash:"different"};
  const otherBoard={...same,questionId:"board",board:["2d","3c","4s","6c","8d"]};
  const old={...existing,datasetId:undefined};
  assert.deepEqual(A.similarQuestions(existing,[existing,alias,same,otherDataset,otherNode,otherModel,otherBoard],[]),[same]);
  assert.deepEqual(A.similarQuestions(existing,[same],[{...same,questionId:"seen"}]),[]);
  assert.deepEqual(A.similarQuestions(old,[same],[]),[]);
});
