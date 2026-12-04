const test=require('node:test'), assert=require('node:assert/strict');
const {families,topics,units}=require('../training/scenarios.js');
test('fixed 12 chapters and independent 60+6 course targets',()=>{
  assert.equal(families.length,12);
  assert.equal(Object.keys(topics).length,25);
  assert.equal(new Set(units.map(u=>u.id)).size,66);
  assert.equal(units.filter(u=>u.plannedTableSize===6).length,60);
  assert.deepEqual(families.slice(1).map(f=>[f.IP,f.OOP,f.opener,f.aggressor].join('/')),[
    'BTN/BB/BTN/BTN','BB/SB/SB/SB','HJ/BB/HJ/HJ','UTG/BB/UTG/UTG','BTN/UTG/UTG/UTG','BTN/LJ/LJ/LJ',
    'BTN/BB/BTN/BB','BTN/SB/BTN/SB','BB/SB/SB/BB','UTG/BB/UTG/BB','BTN/UTG/UTG/BTN']);
  for(const u of units) assert.ok(u.topics.length && u.topics.every(t=>topics[t]));
});
test('river drill uses grouped actions and omits recommended amounts',()=>{
  const src=require('fs').readFileSync('strategy/learn.js','utf8');
  assert.doesNotMatch(src,/exactLabel|允许尺度|加到 /);
  assert.match(src,/actions.filter/);
});
const {hash,validateModel,validateDecision}=require('../tools/scenario-pack.cjs');
test('canonical hashes bind game conditions, not object order',()=>{
  const input={board:['As','Kd','Qc'],history:'check',rake:0,range:[1,2],stack:11,tree:[5]};
  assert.equal(hash(input),hash(Object.fromEntries(Object.entries(input).reverse())));
  for(const key in input) assert.notEqual(hash(input),hash({...input,[key]:null}));
});
test('reject bad amounts, board, joint blockers and additional eligible players',()=>{
  const game={oop_range:[{cards:['Ac','Kc'],weight:1}],ip_range:[{cards:['Ah','Kh'],weight:1}]};
  const m={familyId:'SRP-BTN-BB',board:['As','Kd','Qc'],potBB:5.5,stackBB:17.5,bigBlindInModelUnits:2,game,preflopLine:'BTN 开池，BB 跟注'};
  validateModel(m);
  for(const bad of [{potBB:-1},{stackBB:NaN},{board:['As','As','Qc']},{playersEligibleForPot:3},{game:{...game,ip_range:game.oop_range}}])
    assert.throws(()=>validateModel({...m,...bad}));
});
const {archive,install}=require('../tools/scenario-exchange.cjs');
test("offline strategy transfer validates the entire pack before switching catalog",()=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"scenario-transfer-"));
  const pack=archive();
  install(pack,dir);
  const index=()=>fs.readFileSync(path.join(dir,'index.js'),'utf8');
  const original=index();
  assert.equal(original,fs.readFileSync('data/training/index.js','utf8'));
  const rows=Object.values(pack.chunks)[0],q=rows[0];
  for(const edit of [{heroCards:[q.board[0],q.board[1]]},{ownBB:-1},{callBB:1e4},{history:"invalid"},
      {nodeId:"other"},{resultId:"missing"},{actions:q.actions.map(a=>({...a,frequency:0}))}]){
    rows[0]={...q,...edit};
    assert.throws(()=>install(pack,dir));
    assert.equal(index(),original);
  }
});
test("published evidence matches every unique, reachable decision and exact model",()=>{
  const report=require('../reports/scenario-training/coverage.json');
  const quality=require('../reports/scenario-training/quality.json');
  const pool=Object.values(archive().chunks).flat();
  assert.equal(report.sourcedTableCoverage.units,0);
  assert.equal(report.sourcedTableCoverage.cells.length,66);
  assert.equal(new Set(pool.map(q=>q.questionId)).size,pool.length);
  assert.deepEqual([...new Set(pool.flatMap(q=>q.topics))].sort(),Object.keys(topics).sort());
  for(const u of units){
    const rows=pool.filter(q=>q.familyId===u.familyId && q.street===u.street && q.heroView===u.heroView);
    const cell=report.modelCoverage.cells.find(c=>c.id===u.id);
    assert.ok(rows.length>=12 && rows.length===cell.distinctQuestionCount);
    assert.equal(rows.filter(q=>q.gradingEligibility==='ev').length,cell.evGradedCount);
    assert.ok(new Set(rows.map(q=>q.texture)).size>=3);
    assert.ok(new Set(rows.map(q=>q.category)).size>=3);
    assert.ok(rows.every(q=>q.actualInfosetReach>0 && q.originTableSize===null && q.sourceKind==="local_equilibrium"));
  }
  for(const r of quality){
    assert.ok(r.quality.upperBoundBB<=.02 && r.quality.termination==="converged");
    assert.ok(Math.abs(2*r.quality.exploitabilityBB-r.quality.nashConvBB)<1e-10);
    assert.equal(r.model.playersEligibleForPot,2);
    assert.equal(r.model.originTableSize,null);
  }
});
