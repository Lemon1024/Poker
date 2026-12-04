const test = require("node:test");
const assert = require("node:assert/strict");
const training = require("../training/session.js");
const map = require("../training/map.js");
const ranges = require("../preflop/ranges.js");
const strategy = require("../preflop/strategy-data.js");
const published = require("../preflop/public-examples.js");
const fixture = require("./play-learn-fixtures.cjs");

const near = (actual, expected, message) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) < 1e-10,
  (message || "value") + ": expected " + expected + ", got " + actual);
const validated = data => strategy.validateDataset(data);

const fixedSpot = {mode:"vsOpen", hero:"BTN", opponent:"UTG"};
let clock = 1000;
function answer(state, accepted = true) {
  const q = state.round.questions[state.round.index];
  const advice = ranges.recommend(training.getSpot(q), q.hand);
  const move = accepted ? advice.primary : Object.keys(advice.tiers).find(action => advice.tiers[action] === "avoid");
  assert.ok(move, "the fixture contains an available action of the requested grade");
  assert.equal(training.submit(state, move, ++clock), true);
  assert.equal(training.next(state, ++clock), true);
}
function round(state, grades = Array(10).fill(true), spot = fixedSpot) {
  assert.equal(training.start(state, "fixed", spot, undefined, () => 0.413, ++clock), true);
  grades.forEach(grade => answer(state, grade));
}

test("training map has 35 distinct supported scenarios and does not write progress", () => {
  const state = training.fresh(), before = JSON.stringify(state);
  const result = map.progress(state);
  assert.equal(map.nodes.length, 35);
  assert.equal(new Set(map.nodes.map(node => node.id)).size, 35);
  assert.deepEqual(map.phases.map(phase => map.nodes.filter(node => node.mode === phase.id).length), [5, 15, 15]);
  assert.deepEqual([result.answers, result.attempted, result.completedRounds, result.mastered], [0, 0, 0, 0]);
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(map.progress(state), result);
});

test("partial official rounds count answers but become complete only after ten valid submissions", () => {
  const state = training.fresh();
  assert.equal(training.start(state, "fixed", fixedSpot, undefined, () => 0.413, ++clock), true);
  for (let i = 0; i < 3; i++) answer(state);
  const partial = map.progress(state).entries.get(map.key(fixedSpot));
  assert.deepEqual([partial.attempts, partial.accepted, partial.completedRounds, partial.mastered], [3, 3, 0, false]);
  // Reading the map cannot advance the unfinished session.
  const saved = JSON.stringify(state);
  map.progress(state);
  assert.equal(JSON.stringify(state), saved);
  while (training.ongoing(state.round)) answer(state);
  const complete = map.progress(state).entries.get(map.key(fixedSpot));
  assert.deepEqual([complete.attempts, complete.completedRounds, complete.mastered], [10, 1, false]);
});

test("mastery uses recent results, ignores other range versions, and deduplicates repeated event ids", () => {
  const state = training.fresh();
  round(state);
  round(state, [false, false, ...Array(8).fill(true)]);
  const result = map.progress(state).entries.get(map.key(fixedSpot));
  assert.deepEqual([result.attempts, result.recentCount, result.recentAccepted, result.recentRate, result.mastered], [20, 10, 8, 80, true]);
  const noisy = structuredClone(state);
  noisy.events.push(structuredClone(noisy.events[0]), {...noisy.events[0], id:"older-version-event", rangeVersion:"older-version"});
  noisy.archives.push(structuredClone(noisy.archives[0]));
  assert.deepEqual(map.progress(noisy), map.progress(state));
  round(state, Array(10).fill(false));
  const weaker = map.progress(state).entries.get(map.key(fixedSpot));
  assert.deepEqual([weaker.attempts, weaker.recentAccepted, weaker.recentRate, weaker.mastered], [30, 0, 0, false]);
});

test("changing an unfinished scenario does not award a completed round to either node", () => {
  const state = training.fresh();
  assert.equal(training.start(state, "fixed", fixedSpot, undefined, () => 0.413, ++clock), true);
  answer(state);
  const other = {mode:"open", hero:"CO"};
  assert.equal(training.start(state, "fixed", other, undefined, () => 0.537, ++clock), true);
  answer(state);
  const result = map.progress(state);
  assert.equal(result.completedRounds, 0);
  assert.equal(result.entries.get(map.key(fixedSpot)).attempts, 1);
  assert.equal(result.entries.get(map.key(other)).attempts, 1);
  assert.equal(result.answers, 2);
});

test("completion records with too few events or a mixed-scenario round do not award a fixed node", () => {
  const state = training.fresh();
  round(state);
  const missing = structuredClone(state);
  missing.events.pop();
  assert.equal(map.progress(missing).completedRounds, 0);
  const mixed = structuredClone(state);
  mixed.events[0].question = {...mixed.events[0].question, mode:"open", hero:"CO"};
  delete mixed.events[0].question.opponent;
  assert.equal(map.progress(mixed).completedRounds, 0);
});

test("a hand class aggregates frequency and conditional action EV with its own reach and strategy weights", () => {
  const input = fixture.dataset(), before = JSON.stringify(input);
  const data = validated(input);
  const hand = strategy.handDetail(data, "btn-vs-utg", "AKs");
  assert.equal(JSON.stringify(input), before, "validation must not mutate the caller's object");
  assert.deepEqual([hand.totalCombos, hand.activeCombos, hand.status], [4, 2, "available"]);
  near(hand.reachWeight, 1.5);
  near(hand.actions.fold.frequency, 1 / 3);
  near(hand.actions.call.frequency, 7 / 30);
  near(hand.actions.raise.frequency, 13 / 30);
  near(hand.actions.fold.ev, 0, "zero EV is a known value, not a missing value");
  near(hand.actions.call.ev, -3 / 7);
  near(hand.actions.raise.ev, 66 / 13, "positive raise EVs use this hand's strategy mixture, not a global average");
  near(Object.values(hand.actions).reduce((sum, action) => sum + action.frequency, 0), 1);
  near(strategy.handDetail(data, "btn-vs-utg", "AA").actions.raise.ev, 99);
});

test("missing positive-weight action EV remains unknown without suppressing the known frequency", () => {
  const input = fixture.dataset(), node = input.nodes[0];
  fixture.combo(node, ["As", "Ks"]).actions.find(action => action.id === "raise_1000").ev = null;
  const hand = strategy.handDetail(validated(input), node.id, "AKs");
  near(hand.actions.raise.frequency, 13 / 30);
  assert.equal(hand.actions.raise.ev, null, "do not renormalize around missing EVs");
  near(hand.actions.call.ev, -3 / 7);
});

test("zero strategy frequency, unreachable combinations, and illegal actions remain distinct", () => {
  const input = fixture.dataset(), node = input.nodes[0];
  fixture.setCombo(node, ["As", "Ks"], 1, [0, 1, 0, 0], [0, 0, 5, 17]);
  fixture.setCombo(node, ["Ah", "Kh"], 0.5, [0, 1, 0, 0], [0, 0, 9, 23]);
  const data = validated(input), hand = strategy.handDetail(data, node.id, "AKs");
  assert.equal(hand.actions.raise.available, true);
  near(hand.actions.raise.frequency, 0);
  assert.equal(hand.actions.raise.ev, null, "an unplayed multi-size raise has no defined strategy mixture");
  near(hand.actions.call.ev, 0);
  const unreachable = strategy.handDetail(data, node.id, "72o");
  assert.equal(unreachable.status, "unreachable");
  assert.equal(unreachable.reachWeight, 0);
  for (const action of Object.values(unreachable.actions)) {
    assert.equal(action.frequency, null);
    assert.equal(action.ev, null);
  }
  const opening = validated(fixture.openingDataset());
  const openingHand = strategy.handDetail(opening, "utg-unopened", "AKs");
  assert.deepEqual(openingHand.actions.call, {available:false, frequency:null, ev:null});
});

test("a single unplayed action may retain a fully specified counterfactual EV", () => {
  const input = fixture.openingDataset(), node = input.nodes[0];
  fixture.setCombo(node, ["As", "Ks"], 1, [1, 0], [0, 5]);
  fixture.setCombo(node, ["Ah", "Kh"], 0.5, [1, 0], [0, 9]);
  const hand = strategy.handDetail(validated(input), node.id, "AKs");
  near(hand.actions.raise.frequency, 0);
  near(hand.actions.raise.ev, 19 / 3);
  fixture.combo(node, ["Ah", "Kh"]).actions[1].ev = null;
  assert.equal(strategy.handDetail(validated(input), node.id, "AKs").actions.raise.ev, null);
});

test("complete physical combination coverage sums to 1326 and reaches are never inferred from absent records", () => {
  const data = validated(fixture.dataset()), node = data.nodes[0];
  const summaries = ranges.hands.map(hand => strategy.handDetail(data, node.id, hand));
  assert.equal(summaries.reduce((sum, hand) => sum + hand.totalCombos, 0), 1326);
  near(summaries.reduce((sum, hand) => sum + hand.reachWeight, 0), 2.5);
  for (const hand of summaries) assert.equal(hand.totalCombos, hand.hand.length === 2 ? 6 : hand.hand.endsWith("s") ? 4 : 12);
  const missing = fixture.dataset(); missing.nodes[0].combos.pop();
  assert.throws(() => validated(missing));
  const duplicate = fixture.dataset();
  duplicate.nodes[0].combos[1] = {...duplicate.nodes[0].combos[0], cards:[...duplicate.nodes[0].combos[0].cards].reverse()};
  assert.throws(() => validated(duplicate), "reversed hole-card order is the same physical combination");
});

test("numeric imports reject bad frequency, nonfinite values, missing EV fields and incompatible EV units", () => {
  const mutations = [
    data => {fixture.combo(data.nodes[0], ["As", "Ks"]).actions[0].frequency += 0.0001;},
    data => {fixture.combo(data.nodes[0], ["As", "Ks"]).actions[0].frequency = -0.1;},
    data => {fixture.combo(data.nodes[0], ["As", "Ks"]).actions[1].frequency = NaN;},
    data => {fixture.combo(data.nodes[0], ["As", "Ks"]).actions[1].ev = Infinity;},
    data => {delete fixture.combo(data.nodes[0], ["As", "Ks"]).actions[1].ev;},
    data => {fixture.combo(data.nodes[0], ["As", "Ks"]).reachWeight = 1.01;},
    data => {fixture.combo(data.nodes[0], ["As", "Ks"]).actions[0].ev = -2.5;},
    data => {data.evDefinition.unit = "chips";},
    data => {data.evDefinition.reference = "hand_start_net";}
  ];
  for (const mutate of mutations) {const data = fixture.dataset(); mutate(data); assert.throws(() => validated(data));}
});

test("context and supported action trees are validated, and scene matching cannot borrow another table's data", () => {
  const data = validated(fixture.dataset());
  assert.equal(strategy.matchingNodes(data, {tableSize:6, mode:"vsOpen", hero:"BTN", opponent:"UTG"}).length, 1);
  assert.equal(strategy.matchingNodes(data, {tableSize:9, mode:"vsOpen", hero:"BTN", opponent:"UTG"}).length, 0);
  assert.equal(strategy.matchingNodes(data, {tableSize:6, mode:"vsOpen", hero:"BTN", opponent:"CO"}).length, 0);
  assert.equal(strategy.matchingNodes(data, {tableSize:6, mode:"open", hero:"BTN", opponent:null}).length, 0);
  const missingHistory = fixture.dataset(); missingHistory.nodes[0].context.history.pop();
  assert.throws(() => validated(missingHistory));
  const stringTable = fixture.dataset(); stringTable.nodes[0].context.tableSize = "6";
  assert.throws(() => validated(stringTable), "the persisted table-size type must match the numeric lookup contract");
  const badCall = fixture.dataset(); badCall.nodes[0].actions.find(action => action.kind === "call").toBB = 1;
  assert.throws(() => validated(badCall));
  const limping = fixture.openingDataset();
  limping.nodes[0].actions.push({id:"call", kind:"call", toBB:1});
  for (const combo of limping.nodes[0].combos) combo.actions.push({id:"call", frequency:0, ev:null});
  assert.throws(() => validated(limping), "this imported tree explicitly excludes limping");
  limping.nodes[0].context.openingPolicy = "limp_allowed";
  assert.equal(strategy.handDetail(validated(limping), "utg-unopened", "AKs").actions.call.available, true,
    "limping is a supported explicit tree choice, not an illegal poker action");
});

test("full betting history constrains minimum raises and an all-in node permits only fold or call", () => {
  const tooSmall=fixture.dataset();
  tooSmall.nodes[0].actions.find(action=>action.kind==="raise").toBB=3.5;
  assert.throws(()=>validated(tooSmall),"after a 2.5 BB open the full minimum raise is to 4 BB");
  const fourBet=fixture.dataset(), node=fourBet.nodes[0];
  node.context.mode="vsThreeBet";node.context.hero="UTG";node.context.opponent="BTN";
  node.context.history=[
    {position:"UTG",action:"raise",toBB:2.5},{position:"HJ",action:"fold",toBB:null},
    {position:"CO",action:"fold",toBB:null},{position:"BTN",action:"raise",toBB:8},
    {position:"SB",action:"fold",toBB:null},{position:"BB",action:"fold",toBB:null}
  ];
  node.actions[1].toBB=8;node.actions[2].toBB=13.5;node.actions[3].toBB=100;
  assert.doesNotThrow(()=>validated(fourBet));
  node.actions[2].toBB=12;
  assert.throws(()=>validated(fourBet),"an 8 BB 3-bet after a 2.5 BB open requires a 5.5 BB minimum increment");
  const allIn=fixture.dataset(), allInNode=allIn.nodes[0];
  allInNode.context.hero="BB";allInNode.context.opponent="BTN";
  allInNode.context.history=[
    {position:"UTG",action:"fold",toBB:null},{position:"HJ",action:"fold",toBB:null},
    {position:"CO",action:"fold",toBB:null},{position:"BTN",action:"raise",toBB:100},
    {position:"SB",action:"fold",toBB:null}
  ];
  allInNode.actions=[{id:"fold",kind:"fold",toBB:null},{id:"call",kind:"call",toBB:100}];
  for (const row of allInNode.combos) row.actions=[row.actions[0],{id:"call",
    frequency:row.actions.slice(1).reduce((sum,action)=>sum+action.frequency,0),ev:null}];
  const detail=strategy.handDetail(validated(allIn),allInNode.id,"AKs");
  assert.deepEqual(detail.actions.raise,{available:false,frequency:null,ev:null});
  assert.equal(detail.actions.call.available,true);
});

test("five attributed public cases preserve the published frequencies, EVs and known zero-action EVs", () => {
  // Checked against the original author's article on 2026-12-03.
  assert.equal(published.source.url,"https://poker.academy/blog/post/what-is-gto-in-poker");
  assert.match(published.source.model,/GGPoker NL200.*100 BB/);
  assert.match(published.source.rake,/未详列/);
  assert.match(published.source.ev,/BB.*弃牌.*0/);
  assert.match(published.source.note,/LJ.*UTG/);
  assert.equal(published.examples.length,5);
  const expected=[
    ["bb-vs-btn","KQs",[0,0.339,0.661],[0,1.188,1.187]],
    ["bb-vs-btn","AA",[0,0,1],[0,6.19,10.47]],
    ["bb-vs-btn","A2s",[0,1,0],[0,0.46,0.43]],
    ["btn-open","J3s",[0.483,null,0.517],[0,null,0]],
    ["utg-open","QJo",[0.416,null,0.584],[0,null,0]]
  ];
  for (const [node,hand,frequencies,evs] of expected) {
    const detail=published.handDetail(node,hand);
    assert.equal(detail.status,"available");assert.equal(detail.partial,true);
    assert.deepEqual(["fold","call","raise"].map(kind=>detail.actions[kind].frequency),frequencies);
    assert.deepEqual(["fold","call","raise"].map(kind=>detail.actions[kind].ev),evs);
    near(Object.values(detail.actions).reduce((sum,action)=>sum+(action.frequency||0),0),1);
  }
});

test("published examples do not become a full range or leak into a different seat, table or uncovered hand", () => {
  assert.equal(published.matchingNodes({tableSize:6,mode:"vsOpen",hero:"BB",opponent:"BTN"}).length,1);
  for (const query of [
    {tableSize:9,mode:"vsOpen",hero:"BB",opponent:"BTN"},
    {tableSize:6,mode:"vsOpen",hero:"BB",opponent:"UTG"},
    {tableSize:6,mode:"open",hero:"CO",opponent:null}
  ]) assert.equal(published.matchingNodes(query).length,0);
  const missing=published.handDetail("bb-vs-btn","72o");
  assert.equal(missing.status,"missing");assert.equal(missing.partial,true);
  for (const action of Object.values(missing.actions)) {
    assert.equal(action.frequency,null);assert.equal(action.ev,null);
  }
  assert.equal(published.handDetail("btn-open","J3s").actions.call.available,false);
  assert.equal(published.handDetail("bb-vs-btn","J3s").status,"missing");
  assert.throws(()=>strategy.validateDataset(published),"a handful of sourced cases is not a complete imported solver node");
});
