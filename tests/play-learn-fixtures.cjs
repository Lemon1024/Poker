// Synthetic arithmetic fixtures only. These values are not solver output or poker advice.
const ranks = "23456789TJQKA", suits = "cdhs";
const cards = [...ranks].flatMap(rank => [...suits].map(suit => rank + suit));
const cardKey = pair => [...pair].sort().join("/");
function dataset() {
  const actions = [
    {id:"fold", kind:"fold", toBB:null},
    {id:"call", kind:"call", toBB:2.5},
    {id:"raise_750", kind:"raise", toBB:7.5},
    {id:"raise_1000", kind:"raise", toBB:10}
  ];
  const combos = cards.flatMap((first, i) => cards.slice(i + 1).map(second => ({
    cards:[first, second], reachWeight:0,
    actions:actions.map(action => ({id:action.id, frequency:0, ev:action.kind === "fold" ? 0 : null}))
  })));
  const node = {id:"btn-vs-utg", label:"Synthetic BTN versus UTG arithmetic test", context:{
    game:"NLHE", tableSize:6, mode:"vsOpen", hero:"BTN", opponent:"UTG", effectiveStackBB:100,
    smallBlindBB:0.5, bigBlindBB:1, anteBB:0, straddleBB:0,
    rake:{type:"none", percent:0, capBB:0, noFlopNoDrop:true}, openingPolicy:"raise_or_fold",
    history:[{position:"UTG", action:"raise", toBB:2.5}, {position:"HJ", action:"fold", toBB:null},
      {position:"CO", action:"fold", toBB:null}]
  }, actions, combos};
  const result = {schemaVersion:1, id:"synthetic-test-fixture-not-a-poker-strategy", label:"Synthetic fixture — not solver data",
    source:{name:"Synthetic arithmetic test", solver:"test-harness", solverVersion:"1", origin:"https://example.invalid/test-fixture",
      license:"Synthetic test fixture only; not poker advice", generatedAt:"2026-12-03T00:00:00Z"},
    evDefinition:{unit:"bb", reference:"decision_incremental"}, nodes:[node]};
  setCombo(node, ["As", "Ks"], 1, [0.2, 0.3, 0.3, 0.2], [0, -1, 4, 10]);
  setCombo(node, ["Ah", "Kh"], 0.5, [0.6, 0.1, 0.1, 0.2], [0, 3, 6, -2]);
  // A different hand class has a large raise EV, to catch use of global weights.
  setCombo(node, ["Ac", "Ad"], 1, [0, 0, 0, 1], [0, 0, 0, 99]);
  return result;
}
function combo(node, pair) {
  const result = node.combos.find(record => cardKey(record.cards) === cardKey(pair));
  if (!result) throw Error("Fixture combination missing");
  return result;
}
function setCombo(node, pair, weight, frequencies, evs) {
  const record = combo(node, pair);
  record.reachWeight = weight;
  record.actions = node.actions.map((action, i) => ({id:action.id, frequency:frequencies[i], ev:evs[i]}));
  return record;
}
function openingDataset() {
  const result = dataset(), node = result.nodes[0];
  node.id = "utg-unopened";
  node.context = {...node.context, mode:"open", hero:"UTG", opponent:null, history:[]};
  node.actions = [{id:"fold", kind:"fold", toBB:null}, {id:"raise_250", kind:"raise", toBB:2.5}];
  for (const record of node.combos) {
    record.reachWeight = 0;
    record.actions = node.actions.map(action => ({id:action.id, frequency:0, ev:action.kind === "fold" ? 0 : null}));
  }
  setCombo(node, ["As", "Ks"], 1, [0.25, 0.75], [0, 2]);
  return result;
}
module.exports = {dataset, openingDataset, combo, setCombo, cardKey};
