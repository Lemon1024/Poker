/* Read only historical solver evidence. Publishing requires new, non-existing paths. */
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const S=require("../strategy-data/schema"),L=require("../preflop/library"),chart=require("../preflop/ranges");
const pub=require("../preflop/public-examples"),G=require("../training/grading");
const root=path.resolve(__dirname,".."),read=f=>fs.readFileSync(path.join(root,f),"utf8").trim();
const cells=JSON.parse(read("data/training/index.js").replace(/^const ScenarioIndex = /,"").slice(0,-1));
function readChunk(file){
  assert.match(file,/^[0-9a-f]{64}\.js$/);
  const text=read("data/training/"+file);
  assert(text.startsWith("ScenarioProvider.register(")&&text.endsWith(");"));
  return JSON.parse(text.slice("ScenarioProvider.register(".length,-2));
}
function spots(){
  const rows=[];
  for(const size of [6,9])for(const mode of Object.keys(chart.modes))for(const hero of L.heroOptions(size,mode)){
    for(const opponent of mode==="open"?[null]:L.opponentOptions(size,mode,hero)){
      const spot=L.getSpot(size,mode,hero,opponent);
      rows.push({size,mode,hero,opponent,version:spot.metadata.version,actions:spot.actions,
        inPosition:spot.inPosition??null,sizing:[spot.openTo??null,spot.threeBetTo??null,spot.raiseTo??null],
        values:chart.hands.map(h=>L.recommend(spot,h))});
    }
  }
  return rows;
}
async function generate(){
  const date="2026-12-10";
  function meta(datasetId,datasetVersion,sourceType,sourceName,applicability,qualityStatus){
    return {datasetId,datasetVersion,sourceType,sourceName,sourceURL:null,sourceLicense:"项目自有内容，限随应用分发",
      retrievedAt:date,createdAt:date,validatedAt:date,applicability,qualityStatus,schemaVersion:1};
  }
  const rows=spots(),datasets={},models={},chunks={},approved={};
  for(const version of new Set(rows.map(r=>r.version))){
    const subset=rows.filter(r=>r.version===version);
    datasets[version]={...meta("camp-preflop-"+subset[0].size,version,"heuristic","项目原创翻前教学",
      ["100 BB 固定尺度","不可作为 Solver 频率或 EV"],"qualitative"),contentHash:await S.hash(subset)};
  }
  datasets.public={...meta("camp-public",pub.source.updated,"public-example",pub.source.name,
    [pub.source.model,pub.source.rake,"只适用所列示例"],"reference"),sourceURL:pub.source.url,
    sourceLicense:"原文公开展示，未授权扩展为完整策略库",retrievedAt:pub.source.retrieved,
    contentHash:await S.hash([pub.nodes,pub.examples])};
  datasets.v21={...meta("camp-battle","v21","heuristic","项目对战 V2.1",["公开局面启发式，不作为 Solver 答案"],"heuristic"),
    contentHash:await S.hash(["battle/value-release.js","battle/value-bots.js","battle/stable-bots.js"].map(read))};
  datasets.sc1=meta("camp-custom-hu","sc1","solver","项目受限双人 DCFR",
    ["20 BB 自定义双人范围","不外推到标准六人或九人桌"],"converged");
  const quality=JSON.parse(read("reports/scenario-training/quality.json"));
  for(const {model:m,modelHash,resultId,quality:q,engine,strategyChecksum} of quality){
    assert.equal(await S.hash(m),modelHash);
    assert.equal(await S.hash({modelHash,engine,build:q.engineBuild,iterations:q.iterations,
      average:"DCFR(1.5,0,2)",seed:null,strategyChecksum}),resultId);
    assert(q.termination==="converged"&&q.exploitabilityBB>=0&&q.exploitabilityBB<=.02&&q.iterations>0);
    assert(m.initialStackBB===20&&m.originTableSize===null&&m.playersEligibleForPot===2&&m.rake===0&&
      m.ante===0&&m.evReference==="incremental_from_current_decision");
    models[resultId]={familyId:m.familyId,modelHash,positions:m.positions,engine,algorithm:q.algorithm,
      iterations:q.iterations,exploitabilityBB:q.exploitabilityBB,rootBoardLength:m.board.length,
      range:{ip:m.game.ip_range,oop:m.game.oop_range},unitsPerBB:m.bigBlindInModelUnits,tree:m.game.tree||m.game.betting_model};
  }
  const catalog={schemaVersion:1,datasets,models,chunks,approved};
  const observed=[],standard=[];
  for(const file of new Set(cells.map(c=>c.file).filter(Boolean))){
    const questions=readChunk(file);
    chunks[file]={count:questions.length,contentHash:await S.hash(questions)};
    for(const q of questions){
      assert(!approved[q.questionId]);G.validate(q.actions);
      const record=S.validateBody(S.question(q,catalog));
      approved[q.questionId]=await S.hash(record);
      observed.push({id:q.questionId,tableSize:2,originTableSize:null,players:2,depth:20,positions:record.positions,
        potType:record.potType,street:q.street,heroView:q.heroView,texture:q.texture,
        actionHistory:record.actionHistory,sizings:record.betSizingTree,scorable:record.scorable});
    }
  }
  datasets.sc1.contentHash=await S.hash({models,chunks,approved});
  for(const c of cells)for(const depth of [20,40,60,100,150])standard.push({tableSize:c.plannedTableSize,
    depth,family:c.familyId,heroView:c.heroView,street:c.street,status:"missing",frequency:null,actionEV:null});
  const totals={six:rows.filter(r=>r.size===6).length,nine:rows.filter(r=>r.size===9).length,
    units:cells.length,models:Object.keys(models).length,questions:observed.length,
    ev:observed.filter(q=>q.scorable).length,frequencyOnly:observed.filter(q=>!q.scorable).length,
    standard6:cells.filter(c=>c.plannedTableSize===6).length,standard9:cells.filter(c=>c.plannedTableSize===9).length};
  assert.deepEqual(Object.values(totals),[35,80,66,134,3403,2621,782,60,6]);
  const coverage={totals,depths:[20,40,60,100,150],preflop:rows.map(({values,...r})=>({...r,depth:100,
    classes:values.length,reachable:values.filter(v=>v.reachable).length})),standard,observed,
    unsupported:["4BP","multiway"].map(potType=>({potType,status:"missing"}))};
  return {catalog,coverage};
}
if(require.main===module)generate().then(({catalog,coverage})=>{
  const dir=path.join(root,"data/strategy"),dest=path.join(dir,"catalog.js");
  const body="/* Generated from project sources with tools/strategy-catalog.cjs. */\nconst StrategyCatalog="+
    JSON.stringify(catalog)+";\nif(typeof module==='object')module.exports=StrategyCatalog;\n";
  if(process.argv.includes("--write")){
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(dest,body,{flag:"wx"});
    fs.writeFileSync(path.join(root,"reports/product-v24/phase4/coverage.json"),JSON.stringify(coverage)+"\n",{flag:"wx"});
  }else{
    assert.equal(read("data/strategy/catalog.js"),body.trim());
    assert.deepEqual(JSON.parse(read("reports/product-v24/phase4/coverage.json")),coverage);
  }
  console.log(coverage.totals);
}).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={generate,readChunk,spots};
