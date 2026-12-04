// Transfer audited decision blocks between offline installations. Only the
// locally trusted release manifest can authorize a model or a new digest.
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {read,hash,validateModel,validateDecision,atomic}=require("./scenario-pack.cjs");
const reports="reports/scenario-training/",dest="data/training/";
const cells=read(reports+"coverage.json").modelCoverage.cells;
const files=[...new Set(cells.map(c=>c.file).filter(Boolean))];
const prefix="ScenarioProvider.register(";
function archive(){
  const chunks={};
  for(const file of files) {
    const body=fs.readFileSync(path.join(dest,file),"utf8").trim();
    assert.ok(body.startsWith(prefix) && body.endsWith(");"));
    chunks[file]=JSON.parse(body.slice(prefix.length,-2));
  }
  return {schema:"offline-decisions-v1",source:"local_equilibrium",chunks};
}
function install(pkg,dir=dest) {
  assert.equal(pkg.schema,"offline-decisions-v1");
  assert.equal(pkg.source,"local_equilibrium");
  const models=new Map(read(reports+"quality.json").map(record=>[record.resultId,record]));
  const seen=new Set();
  assert.deepEqual(Object.keys(pkg.chunks).sort(),[...files].sort());
  for(const file of files) {
    assert.match(file,/^[a-f0-9]{64}\.js$/);
    const batch=pkg.chunks[file],units=cells.filter(c=>c.file===file);
    assert.equal(batch.length,units.reduce((s,c)=>s+c.distinctQuestionCount,0));
    for(const q of batch) {
      const entry=models.get(q.resultId);
      assert.ok(entry && q.sourceKind===pkg.source && !seen.has(q.questionId));
      seen.add(q.questionId);
      const {model,modelHash,quality}=entry;
      assert.equal(hash(model),modelHash);
      assert.equal(q.modelHash,modelHash);
      assert.equal(q.quality.exploitabilityBB,quality.exploitabilityBB);
      assert.ok(quality.termination==="converged" && quality.exploitabilityBB<=.02);
      assert.ok(units.some(u=>u.heroView===q.heroView && u.street===q.street && u.familyId===q.familyId && u.resultIds.includes(q.resultId)));
      validateModel(model);
      validateDecision(q,model);
    }
    // Covers exact history, invisible tree references and values even when
    // a tampered action is arithmetically plausible.
    assert.equal(hash(batch)+".js",file);
  }
  fs.mkdirSync(dir,{recursive:true});
  for(const file of files) atomic(path.join(dir,file),prefix+JSON.stringify(pkg.chunks[file])+");\n");
  atomic(path.join(dir,"index.js"),"const ScenarioIndex = "+JSON.stringify(cells)+";\n");
  return seen.size;
}
module.exports={archive,install};
if(require.main===module) {
  const [mode,file]=process.argv.slice(2);
  if(mode==="export" && file) fs.writeFileSync(file,JSON.stringify(archive()),{flag:"wx"});
  else if(mode==="import" && file) console.log("Validated and installed",install(read(file)),"questions");
  else throw Error("usage: node tools/scenario-exchange.cjs export|import path.json");
}
