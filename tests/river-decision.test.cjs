const test = require("node:test");
const assert = require("node:assert/strict");
const {compare} = require("../strategy/decision.js");
const local = require("../strategy/local-model.js");
const insights = require("../strategy/insights.js");
const rows = [
  {action:"check",frequency:.8,ev:-1},
  {action:"bet:10",frequency:.2,ev:1},
  {action:"bet:20",frequency:0,ev:0}
];
test("frequency and EV have independent leaders, with zero-frequency actions retained", () => {
  const view = compare(rows,true);
  assert.equal(view.best.action,"bet:10");
  assert.equal(view.common.action,"check");
  assert.deepEqual(view.actions.map(a=>a.gap),[2,0,1]);
  assert.equal(view.actions[2].frequency,0);
  assert.equal(view.totals.bet,.2);
  assert.equal(view.highlight,true);
});
test("budget, missing, unreachable or indistinguishable rows cannot produce a unique highlight", () => {
  const budget = compare(rows,false);
  assert.equal(budget.highlight,false);
  assert.equal(budget.best,null);
  assert.equal(budget.actions[1].gap,0);
  const unavailable = compare(rows.map(a=>({...a,frequency:null,ev:null})),true);
  assert.equal(unavailable.common,null);
  assert.equal(unavailable.actions[0].gap,null);
  assert.equal(unavailable.totals.bet,null);
  assert.equal(compare([...rows,{action:"bet:30",frequency:0,ev:null}],true).best,null);
  assert.equal(compare([{...rows[0],ev:.99999},...rows.slice(1)],true).highlight,false);
});
test("real local-model decision EV preserves its own BB origin and legal size totals", () => {
  const fs = require("node:fs"), vm = require("node:vm");
  const bundle = vm.runInNewContext(fs.readFileSync(require.resolve("../strategy/local-results.js"),"utf8")+"; PokerLocalRiverResults");
  const record = bundle.find(r=>r.context.chipsPerBB===2);
  const query = insights(record);
  for (const node of local.decisions(record)) for (const hand of node.combos.filter(c=>c.status==="available")) {
    const current = local.query(record,node.history,hand.combo);
    const raw = query(node.history,hand.combo);
    const view = compare(current.choices.map(c=>({...c,ev:c.evBB})),record.quality.trainingReady);
    assert.ok(Math.abs(Object.values(view.totals).reduce((a,b)=>a+b,0)-1)<1e-8);
    for (const group of current.actions.filter(g=>g.available)) assert.equal(view.totals[group.kind],group.frequency);
    for (const row of view.actions) {
      const source=raw.actions.find(a=>a.action===row.action);
      assert.ok(Math.abs(source.ev/2+current.context.ownPaidBB-row.ev)<1e-8);
      assert.ok(Math.abs(source.gap/2-row.gap)<1e-8);
      assert.ok(row.gap>=0);
    }
  }
});
