// Offline publication gate for our two restricted solver formats.
"use strict";
const fs=require("node:fs"), crypto=require("node:crypto"), assert=require("node:assert/strict");
const syllabus=require("../training/scenarios.js"), grading=require("../training/grading.js");
const out="data/training/", reports="reports/scenario-training/";
function hash(input) {
  const canonical=(key,v)=>v && typeof v==="object" && !Array.isArray(v) ?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v;
  return crypto.createHash("sha256").update(JSON.stringify(input,canonical)).digest("hex");
}
const positive=n=>Number.isFinite(n) && n>0;
function cards(list,n) {
  assert.equal(list.length,n);
  assert.ok(list.every(c=>/^[2-9TJQKA][cdhs]$/.test(c)) && new Set(list).size===n,"invalid cards");
}
function validateModel(m) {
  const f=syllabus.families.find(f=>f.id===m.familyId);
  assert.ok(f?.IP && m.preflopLine.includes(f.IP) && m.preflopLine.includes(f.OOP));
  assert.equal(m.playersEligibleForPot??2,2);
  assert.ok(m.originTableSize==null && !m.sidePots?.length && !m.rake);
  assert.ok([3,5].includes(m.board.length));
  cards(m.board,m.board.length);
  assert.ok([m.potBB,m.stackBB,m.bigBlindInModelUnits].every(positive));
  const sides=[m.game.oop_range,m.game.ip_range];
  for(const entries of sides) {
    const unique=new Set();
    assert.ok(entries.length>0 && entries.length<=64);
    for(const row of entries) {
      cards([...m.board,...row.cards],m.board.length+2);
      assert.ok(positive(row.weight) && row.weight<=1);
      unique.add([...row.cards].sort().join(""));
    }
    assert.equal(unique.size,entries.length);
  }
  assert.ok(sides[0].some(a=>sides[1].some(b=>!a.cards.some(c=>b.cards.includes(c)))));
  return f;
}
function validateDecision(q,m) {
  const n=q.board.length;
  assert.ok(q.nodeId && q.history && q.category && q.topics.length);
  assert.equal(q.street,({3:"flop",4:"turn",5:"river"})[n]);
  assert.ok(q.topics.every(t=>syllabus.topics[t] && t[0]===q.street[0].toUpperCase()));
  assert.deepEqual(q.board.slice(0,m.board.length),m.board);
  cards([...q.board,...q.heroCards],n+2);
  assert.ok(["IP","OOP"].includes(q.heroView));
  assert.ok(m.game[q.heroView.toLowerCase()+"_range"].some(r=>r.cards.every(c=>q.heroCards.includes(c))));
  assert.ok(positive(q.actualInfosetReach) && q.actualInfosetReach<=1);
  assert.ok(positive(q.ownBB) && Number.isFinite(q.otherBB) && q.otherBB>=0);
  assert.equal(q.callBB,q.ownBB-q.otherBB);
  assert.equal(q.potBB,m.potBB+2*m.stackBB-q.ownBB-q.otherBB);
  grading.validate(q.actions);
  const names=q.actions.map(a=>a.action);
  assert.deepEqual(names,q.callBB ? (q.otherBB>0 && names.includes("raise")?["fold","call","raise"]:["fold","call"]):["check","bet"]);
  for(const a of q.actions) {
    assert.ok(a.rawActionIds.length && a.rawActionIds.every(id=>id.split(":")[0]===a.action));
    assert.ok(a.evBB===null || Number.isFinite(a.evBB) && a.evBB>=-q.ownBB-1e-8 && a.evBB<=q.potBB+q.otherBB+1e-8);
    if(a.action==="fold") assert.equal(a.evBB,0);
  }
}
function atomic(path,body) {
  const tmp=path+"."+process.pid+".tmp";
  fs.writeFileSync(tmp,body);
  fs.renameSync(tmp,path);
}
const unique=items=>[...new Set(items)].sort();
function compile(records) {
  const models=[],questions=[],seen=new Set();
  for(const {model:m,policy,quality,questions:rows} of records) {
    const f=validateModel(m);
    assert.ok(quality.termination==="converged" && quality.exploitabilityBB>=0 && quality.exploitabilityBB<=.02 &&
      Number.isSafeInteger(quality.iterations) && quality.iterations>0 && policy && rows.length);
    const extended=quality.algorithm==="delayed-lines-1";
    const limitations=["自定义双人范围，忽略弃牌者的条件牌张分布。",m.board.length===5?
      "翻转过牌后直接假设河牌范围，有限下注树。":extended?
      "各街先由无位置方过牌，模型仅在翻牌包含加注。":"翻牌起算，每街仅保留一种下注，后续发牌及行动均纳入求解。"];
    const model={...m,schemaVersion:1,positions:{IP:f.IP,OOP:f.OOP},playersEligibleForPot:2,
      originTableSize:null,sourceKind:"local_equilibrium",rules:"HU-NLHE-v1",rake:0,ante:0,blindsBB:[.5,1],
      jointRangeConstruction:"product weights conditioned on disjoint cards; folded cards marginalized without bunching",
      evReference:"incremental_from_current_decision",limitations};
    const modelHash=hash(model),strategyChecksum=hash(policy);
    const engine=m.board.length===5?"river-dcfr-sc1":extended?"delayed-lines-1":"streets-dcfr-sc1";
    const resultId=hash({modelHash,engine,build:quality.engineBuild,iterations:quality.iterations,average:"DCFR(1.5,0,2)",seed:null,strategyChecksum});
    models.push({modelHash,resultId,model,engine,strategyChecksum,quality});
    for(const row of rows) {
      const heroSeat=f[row.heroView],groupingVersion="direction-v1";
      const identity=[row.nodeId,heroSeat,[...row.heroCards].sort(),groupingVersion];
      const questionId=resultId+"."+hash(identity).slice(0,24);
      assert.ok(!seen.has(questionId),"duplicate question");
      seen.add(questionId);
      const q={board:m.board,street:"river",...row,questionId,modelHash,resultId,heroSeat,groupingVersion,
        familyId:m.familyId,preflopLine:m.preflopLine,sourceKind:model.sourceKind,originTableSize:null,
        gradingEligibility:"ev",status:"ready",limitations,syllabusVersion:syllabus.version,resultVersion:"sc1",
        curriculumNamespace:"custom",samplingMode:"curriculum_balanced",texture:m.texture,
        quality:{exploitabilityBB:quality.exploitabilityBB,iterations:quality.iterations}};
      validateDecision(q,m);
      if(!grading.assess(q).eligible) q.gradingEligibility="reference_only";
      questions.push(q);
    }
  }
  return {models,questions};
}
function publish(records,m1=false) {
  const {models,questions}=compile(records);
  const files=new Map();
  const cells=syllabus.units.map(({id,familyId,heroView,street,plannedTableSize})=>{
    const batch=questions.filter(q=>q.familyId===familyId && q.street===street);
    const qs=batch.filter(q=>q.heroView===heroView);
    const topics=unique(qs.flatMap(q=>q.topics)),categories=unique(qs.map(q=>q.category));
    const textures=unique(qs.map(q=>q.texture)),resultIds=unique(qs.map(q=>q.resultId));
    const file=batch.length?hash(batch)+".js":null;
    if(file) files.set(file,"ScenarioProvider.register("+JSON.stringify(batch)+");\n");
    const missingReason=qs.length<12?"不足 12 题":categories.length<3?"手牌类别不足":textures.length<3?"纹理不足":null;
    return {id,curriculumNamespace:"custom",familyId,heroView,street,plannedTableSize,originTableSize:null,
      sourceKind:"local_equilibrium",topics,categories,modelCount:unique(qs.map(q=>q.modelHash)).length,
      distinctQuestionCount:qs.length,evGradedCount:qs.filter(q=>q.gradingEligibility==="ev").length,
      boardTextureCount:textures.length,textures,qualityStatus:qs.length?"converged":"missing",
      missingReason,stackBB:unique(models.filter(m=>resultIds.includes(m.resultId)).map(m=>m.model.initialStackBB)),resultIds,file};
  });
  const total=(rows,key)=>rows.reduce((s,r)=>s+r[key],0);
  const summarize=rows=>({units:rows.filter(c=>!c.missingReason).length,target:rows.length,
    questions:total(rows,"distinctQuestionCount"),evGraded:total(rows,"evGradedCount")});
  const river=cells.filter(c=>c.street==="river");
  const coverage={modelCoverage:{M1:summarize(river),M2:summarize(cells),cells},
    sourcedTableCoverage:{units:0,target:66,cells:cells.map(c=>({id:c.id,familyId:c.familyId,street:c.street,
      heroView:c.heroView,plannedTableSize:c.plannedTableSize,originTableSize:c.plannedTableSize,
      curriculumNamespace:"sourced",sourceKind:null,topics:[],modelCount:0,distinctQuestionCount:0,evGradedCount:0,
      boardTextureCount:0,qualityStatus:"missing",missingReason:"没有可核验的标准桌范围与前序策略"}))}};
  const {M1,M2}=coverage.modelCoverage;
  console.log({M1,M2});
  const missing=(m1?river:cells).filter(c=>c.missingReason);
  assert.equal(missing.length,0,JSON.stringify(missing.map(c=>[c.id,c.categories,c.distinctQuestionCount,c.textures])));
  fs.mkdirSync(out,{recursive:true}); fs.mkdirSync(reports,{recursive:true});
  for(const [file,body] of files) atomic(out+file,body);
  const json=v=>JSON.stringify(v,null,2)+"\n";
  atomic(reports+"coverage.json",json(coverage));
  atomic(reports+"quality.json",json(models));
  atomic(reports+"syllabus.json",json(syllabus));
  atomic(reports+"COVERAGE.md",["# 自定义双人范围 · 内容覆盖","",
    "M1 河牌 "+M1.units+"/22，"+M1.questions+" 题。M2 全街 "+M2.units+"/66，"+M2.questions+" 题，可评 EV "+M2.evGraded+" 题。",
    "标准桌来源 0/66（六人 0/60，九人 0/6）。计划桌型只定义位置。下表每行均来自本地受限模型，质量按完整模型独立最佳应对验收。",
    "","|课题|计划桌型|模型|纹理|类别|题数|可评 EV|主题|状态|","|---|---:|---:|---:|---:|---:|---:|---|---|",
    ...cells.map(c=>"|"+[c.id,c.plannedTableSize,c.modelCount,c.boardTextureCount,c.categories.length,c.distinctQuestionCount,
      c.evGradedCount,c.topics.join("、"),c.missingReason||c.qualityStatus].join("|")+"|"),""].join("\n"));
  // Content-addressed chunks are immutable. Only the final rename switches the live catalog.
  atomic(out+"index.js","const ScenarioIndex = "+JSON.stringify(cells)+";\n");
}
function read(path) {
  assert.ok(fs.statSync(path).size<128*1024*1024,"package too large");
  return JSON.parse(fs.readFileSync(path,"utf8"));
}
if(require.main===module) {
  const m1=process.argv.includes("--m1");
  publish([...read(".work/scenario-river.json"),...m1?[]:[...read(".work/scenario-streets.json"),...read(".work/scenario-lines.json")]],m1);
}
module.exports={hash,validateModel,validateDecision,compile,publish,read,atomic};
