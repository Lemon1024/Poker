const {test} = require("node:test");
const assert = require("node:assert/strict");
const range = require("../web/numeric-range.js");
const engine = require("../web/equity.js")();

test("169 numeric classes partition the deck; explicit range matches every uniform turn row", () => {
  const expanded = range.parse(range.classes.join(" "));
  assert.equal(expanded.size,1326);
  const board = ["Kc","7d","2h","3s"], hero = ["As","Ah"];
  assert.deepEqual(range.counts(expanded,[...hero,...board]),{input:1326,blocked:291,active:1035});
  const request = {mode:"range",hero,board};
  const uniform = engine.analyze({...request,range:"uniform"});
  const weighted = engine.analyze({...request,range:"weighted",
    rangeText:range.entries(expanded).map(r => r.cards.join(" ")+" "+r.weight).join("\n")});
  const rows = new Map(uniform.rows.map(r => [range.key(r.cards),r]));
  assert.equal(weighted.rows.length,1035);
  for (const r of weighted.rows) assert.deepEqual(r,rows.get(range.key(r.cards)));
  for (const field of ["win","tie","loss","equity"])
    assert.ok(Math.abs(weighted[field]-uniform[field]) < 1e-12);
});

test("numeric notation preserves overrides, blockers, empty weights and rejects ambiguous overlaps",() => {
  assert.deepEqual(["AA","AKs","AKo"].map(h => range.combos.get(h).length),[6,4,12]);
  assert.equal(range.parse("TT+").size,30);
  assert.equal(range.parse("AJs+").size,12);
  const value = range.parse("KsAs@0, AKs@0.25");
  assert.deepEqual(range.counts(value,["Ah"]),{input:4,blocked:1,active:2});
  assert.deepEqual(value,range.fromRows([
    {cards:["Ad","Kd"],weight:.25},{cards:["Kc","Ac"],weight:.25},
    {cards:["Ah","Kh"],weight:.25},{cards:["As","Ks"],weight:0}
  ]));
  assert.deepEqual(range.fromRows(JSON.parse(JSON.stringify(range.entries(value)))),value);
  for (const expr of ["QQ+,AA","AsKs KsAs@0","AsKs@","AA@1.1","AAs","22@low","AsAs"])
    assert.throws(()=>range.parse(expr));
});
