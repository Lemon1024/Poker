const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../battle/engine.js");
const bots = require("../battle/bots.js");
const policy = require("../battle/preflop-policy.js");
const {BattleReview} = require("../battle/review.js");
const library = require("../preflop/library.js");

const standard = {role:"standard",ability:1,appetite:0,sizing:0};
const card = id => "23456789TJQKA".indexOf(id[0])*4 + "cdhs".indexOf(id[1]);
function start({hole,button,size=6,bb=2,stacks=Array(size).fill(100*bb)}) {
  return engine.startHand({stacks,button,sb:bb/2,bb,seed:29,handId:"teaching-policy",heroHole:hole.map(card)});
}
function play(hand,...actions) {
  return actions.reduce((before,action) => engine.act(before,typeof action === "number" ?
    {type:"raise",raiseTo:action} : {type:action}),hand);
}

test("CO 54s at a full six-handed 100BB teaching spot uses the standard chart opening",()=>{
  const hand = play(start({hole:["5c","4c"],button:1}),"fold","fold");
  assert.equal(hand.actor,0);
  const view = engine.view(hand,0);
  const spot = library.getSpot(6,"open","CO");
  assert.equal(library.recommend(spot,"54s").primary,"raise");
  assert.equal(library.recommend(spot,"54s").tiers.fold,"avoid");
  for (const seed of [0,713,2147483647,4294967295]) {
    const decision = bots.decide(view,standard,seed);
    assert.equal(decision.action.type,"raise");
    assert.equal(decision.basis.type,"teaching_range");
    assert.equal(decision.basis.sizing,"dynamic");
    assert.equal(decision.basis.version,spot.metadata.version);
    assert.equal(decision.basis.roleAdjusted,false);
    assert.ok(!decision.basis.key.includes("54s"));
    assert.equal(engine.validate(engine.act(hand,decision.action)),true);
  }
});

test("nine-handed openings and the existing blind defense use their own published teaching nodes",()=>{
  const opening = play(start({hole:["5c","4c"],button:1,size:9}),...Array(5).fill("fold"));
  assert.equal(opening.actor,0);
  const cutOff = bots.decide(engine.view(opening,0),standard,713);
  assert.equal(cutOff.action.type,"raise");
  assert.equal(cutOff.basis.sizing,"dynamic");
  assert.equal(cutOff.basis.version,"9M-1.0.0");
  assert.match(cutOff.basis.key,/^9\/100BB\/CO\/open\//);

  const defense = play(start({hole:["Ac","Ad"],button:7,size:9}),...Array(7).fill("fold"),6);
  assert.equal(defense.actor,0);
  const bigBlind = bots.decide(engine.view(defense,0),standard,713);
  assert.equal(bigBlind.action.type,"raise");
  assert.equal(bigBlind.basis.sizing,"dynamic");
  assert.match(bigBlind.basis.source,/BB 对 SB/);
  assert.ok(engine.validate(engine.act(defense,bigBlind.action)));
});

test("six-handed chart responds to BTN open and to a BTN 3-bet over CO",()=>{
  const defense = play(start({hole:["Ac","Ad"],button:4}),"fold","fold","fold",5,"fold");
  assert.equal(defense.actor,0);
  const threeBet = bots.decide(engine.view(defense,0),standard,713);
  assert.equal(threeBet.action.type,"raise");
  assert.notEqual(threeBet.action.raiseTo,20);
  assert.ok(engine.validate(engine.act(defense,threeBet.action)));
  assert.match(threeBet.basis.key,/BB\/vsOpen\/BTN/);

  const response = play(start({hole:["Ac","Ad"],button:1}),"fold","fold",5,15,"fold","fold");
  assert.equal(response.actor,0);
  const fourBet = bots.decide(engine.view(response,0),standard,713);
  assert.equal(fourBet.action.type,"raise");
  assert.notEqual(fourBet.action.raiseTo,38);
  assert.match(fourBet.basis.key,/CO\/vsThreeBet\/BTN/);
  assert.ok(engine.validate(engine.act(response,fourBet.action)));
});

test("roles choose only listed alternatives and leave the raise amount to dynamic sizing",()=>{
  const hand = play(start({hole:["Kc","6c"],button:1}),"fold","fold");
  const view = engine.view(hand,0);
  const {advice} = policy.context(view);
  assert.equal(advice.tiers.raise,"low");
  assert.equal(bots.decide(view,standard,713).action.type,advice.primary);
  const aggressive = bots.decide(view,{...standard,role:"maniac"},713);
  assert.equal(aggressive.action.type,"raise");
  assert.equal(aggressive.basis.sizing,"dynamic");
  assert.equal(aggressive.basis.roleAdjusted,true);

  const avoided = play(start({hole:["2c","7d"],button:1}),"fold","fold");
  assert.equal(bots.decide(engine.view(avoided,0),{...standard,role:"maniac"},713).action.type,"fold");
});

test("the chart keeps the action while position and sizing preference change the opening amount",()=>{
  const smallBlind = play(start({hole:["Ac","Ad"],button:5,bb:10}),"fold","fold","fold","fold");
  const button = play(start({hole:["Ac","Ad"],button:0,bb:10}),"fold","fold","fold");
  const decide = (hand,profile=standard)=>bots.decide(engine.view(hand,0),profile,713);
  const low = decide(button,{...standard,sizing:-0.08});
  const high = decide(button,{...standard,sizing:0.08});
  assert.ok(high.action.raiseTo>low.action.raiseTo);
  assert.ok(decide(smallBlind).action.raiseTo>decide(button).action.raiseTo);
  for (const [hand,result] of [[smallBlind,decide(smallBlind)],[button,low],[button,high]]) {
    assert.equal(hand.actor,0);
    assert.equal(result.action.type,"raise");
    assert.equal(result.basis.type,"teaching_range");
    assert.ok(engine.validate(engine.act(hand,result.action)));
  }
});

test("a matched 3-bet is larger out of position against the same CO opening amount",()=>{
  const inPosition = play(start({hole:["Ac","Ad"],button:0,bb:10}),"fold","fold",25);
  const outOfPosition = play(start({hole:["Ac","Ad"],button:4,bb:10}),"fold","fold",25,"fold","fold");
  const results = [inPosition,outOfPosition].map(hand=>{
    assert.equal(hand.actor,0);
    const choice = bots.decide(engine.view(hand,0),standard,713);
    assert.match(choice.basis.key,/vsOpen\/CO/);
    assert.equal(choice.action.type,"raise");
    assert.ok(engine.validate(engine.act(hand,choice.action)));
    return choice.action.raiseTo;
  });
  assert.ok(results[1]>results[0]);
});

test("a chart call is preserved and has no raise-sizing attribution",()=>{
  const hand = play(start({hole:["Kc","7c"],button:4}),"fold","fold","fold",5,"fold");
  assert.equal(hand.actor,0);
  const {action,basis} = bots.decide(engine.view(hand,0),standard,713);
  assert.deepEqual(action,{type:"call"});
  assert.equal(basis.type,"teaching_range");
  assert.equal(basis.sizing,undefined);
});

test("off-chart depths, bet sizes, callers and unavailable nine-handed nodes use fallback",()=>{
  const defense = play(start({hole:["Ac","Ad"],button:4}),"fold","fold","fold",6,"fold");
  const multiway = play(start({hole:["Ac","Ad"],button:4}),"fold","fold","fold",5,"call");
  const mixed = play(start({hole:["Ac","Ad"],button:1,stacks:[200,199,200,200,200,200]}),"fold","fold");
  const nineHanded = play(start({hole:["Ac","Ad"],button:7,size:9}),...Array(6).fill("fold"),5,"fold");
  for (const hand of [defense,multiway,mixed,nineHanded]) {
    assert.equal(hand.actor,0);
    const view = engine.view(hand,0);
    assert.equal(policy.context(view),null);
    const decision = bots.decide(view,standard,713);
    assert.notEqual(decision.basis?.type,"teaching_range");
    assert.ok(engine.validate(engine.act(hand,decision.action)));
  }

  const allEffective = play(start({hole:["Ac","Ad"],button:1,stacks:[200,220,250,300,50,120]}),"fold","fold");
  assert.equal(policy.context(engine.view(allEffective,0)).spot.hero,"CO");
});

test("cold 3-bets, facing a 4-bet and unreachable 3-bet responses receive no teaching attribution",()=>{
  const coldThreeBet = play(start({hole:["Ac","Ad"],button:4}),5,15,"fold","fold","fold");
  const fourBet = play(start({hole:["Ac","Ad"],button:0}),"fold","fold",5,15,"fold","fold",38);
  const unreachable = play(start({hole:["2c","7d"],button:3}),5,15,"fold","fold","fold","fold");
  for (const hand of [coldThreeBet,fourBet,unreachable]) {
    assert.equal(hand.actor,0);
    const decision = policy.choose(engine.view(hand,0));
    assert.equal(decision,null);
  }
});

test("review states the same chart version and distinguishes the actual raise from the reference",()=>{
  const hand = play(start({hole:["5c","4c"],button:1,size:9}),...Array(5).fill("fold"));
  const view = engine.view(hand,0);
  const {action,basis} = bots.decide(view,standard,713);
  const assess = chosen => BattleReview.focus({decisions:[{view,action:chosen}]})[0];
  const review = assess(action);
  assert.equal(review.basis,"教学范围");
  assert.match(review.focus,/首选/);
  assert.ok(review.reason.includes(basis.version));
  const offReference = assess({...action,raiseTo:6});
  assert.equal(offReference.basis,"教学范围");
  assert.match(offReference.reason,/6/);
  assert.match(offReference.reason,/5/);
});
