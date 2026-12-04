const assert = require('node:assert/strict');
const test = require('node:test');
const engine = require('../battle/engine.js');

function actionView({street='flop', currentBet=20, streetBet=5, stack=195, pot=100,
  minRaiseTo=35, maxRaiseTo=200, canRaise=true, callAmount=15, history=[]}={}) {
  return {street,currentBet,pot,bb:2,seat:0,actor:0,players:[{streetBet,stack}],history,
    legal:{minRaiseTo,maxRaiseTo,canRaise,callAmount,call:callAmount>0}};
}

test('postflop half pot produces raiseTo 78 and an actual payment of 73', () => {
  const panel = require('../battle/action-panel.js');
  const view = actionView();
  const half = panel.presets(view).find(p => p.label === '1/2 池');
  assert.equal(half.target,78);
  assert.deepEqual(panel.amount(view,'78'),{target:78,additional:73,remaining:122,error:''});
});

test('precision amount accepts safe integers only and keeps the prior commitment separate', () => {
  const panel = require('../battle/action-panel.js');
  const view = actionView({streetBet:20,stack:180});
  assert.deepEqual(panel.amount(view,'200'),{target:200,additional:180,remaining:0,error:''});
  for (const raw of ['', '-18', '180.5', '1e2', '201', '34', '9007199254740992']) {
    assert.ok(panel.amount(view,raw).error,raw);
  }
});

test('minimum and maximum capping deduplicate presets and preserve raise rights', () => {
  const panel = require('../battle/action-panel.js');
  const short = actionView({minRaiseTo:32,maxRaiseTo:32,stack:27});
  assert.deepEqual(panel.presets(short),[{label:'1/3 池',target:32,allIn:true}]);
  assert.deepEqual(panel.presets(actionView({canRaise:false})),[]);
  assert.ok(panel.amount(actionView({canRaise:false}),'200').error);
  const open = actionView({street:'preflop',currentBet:2,streetBet:0,stack:100,pot:3,
    minRaiseTo:4,maxRaiseTo:100,callAmount:2});
  assert.deepEqual(panel.presets(open).map(p => p.target),[4,5,6,7]);
  assert.deepEqual(panel.presets(open,'preflop').map(p => p.target),[4,5,6,8]);
  const raised = actionView({street:'preflop',minRaiseTo:30,history:[{street:'preflop',type:'raise'}]});
  assert.deepEqual(panel.presets(raised,'preflop').map(p => p.target),[30,50,60,80]);
});

test('large-pot presets clamp before conversion and preserve exact half-up rounding', () => {
  const panel = require('../battle/action-panel.js');
  const max = Number.MAX_SAFE_INTEGER;
  const view = actionView({pot:max-2,currentBet:1,streetBet:0,stack:max,
    minRaiseTo:2,maxRaiseTo:max,callAmount:1});
  assert.deepEqual(panel.presets(view).map(p=>p.target),[
    1+Number((BigInt(max)-1n+1n)/3n),
    1+Number((BigInt(max)-1n+1n)/2n),
    1+Number((3n*(BigInt(max)-1n)+2n)/4n),
    max
  ]);
});

test('one accepted all-in call can run out three streets, refund, and distribute two pools', () => {
  const motion = require('../battle/motion.js');
  let hand = engine.startHand({stacks:[200,50,120],button:0,sb:1,bb:2,seed:1,handId:'test'});
  hand = engine.act(hand,{type:'raise',raiseTo:200});
  hand = engine.act(hand,{type:'call'});
  const finished = engine.act(hand,{type:'call'});
  const before = {version:3,session:{id:'session',hand:engine.view(hand,0)}};
  const after = {version:4,session:{id:'session',hand:engine.view(finished,0)}};
  const record = {id:'test',sessionId:'session',board:finished.board,history:finished.history,...finished.result};
  const sequence = motion.derive({type:'bot',before,after,record});
  assert.deepEqual(sequence.steps.map(s=>s.kind),['all-in','refund','collect','flop','turn','river','showdown','award','award']);
  assert.equal(sequence.steps[0].transfers[0].amount,118);
  assert.equal(sequence.steps[0].nextFrame.stacks[2],0);
  assert.deepEqual(sequence.steps[1].transfers,[{kind:'chip',from:'bet:0',to:'stack:0',amount:80}]);
  assert.equal(sequence.steps[2].nextFrame.collectedPot,290);
  assert.deepEqual(sequence.steps.slice(3,6).map(s=>s.nextFrame.board.length),[3,4,5]);
  assert.deepEqual(sequence.steps.slice(7).map(s=>s.transfers.reduce((sum,t)=>sum+t.amount,0)),[150,140]);
  assert.deepEqual(sequence.steps.at(-1).nextFrame.stacks,finished.players.map(p=>p.stack));
  assert.equal(sequence.steps.at(-1).nextFrame.totalPot,0);
  assert.equal(motion.derive({type:'bot',before,after:{...after,version:5},record}),null);
  assert.equal(motion.derive({type:'bot',before,after,record:null}),null);
});

test('a normal final preflop action moves the old street bets before revealing the flop', () => {
  const motion = require('../battle/motion.js');
  let hand = engine.startHand({stacks:[200,200,200],button:0,sb:1,bb:2,seed:2,handId:'open'});
  hand = engine.act(hand,{type:'call'});
  hand = engine.act(hand,{type:'call'});
  const next = engine.act(hand,{type:'check'});
  const before = {version:4,session:{id:'session',hand:engine.view(hand,0)}};
  const after = {version:5,session:{id:'session',hand:engine.view(next,0)}};
  const sequence = motion.derive({type:'bot',before,after});
  assert.deepEqual(sequence.steps.map(s=>s.kind),['collect','flop']);
  assert.deepEqual(sequence.steps[0].transfers.map(t=>t.amount),[2,2,2]);
  assert.deepEqual(sequence.steps[0].nextFrame.streetBets,[0,0,0]);
  assert.equal(sequence.steps[1].nextFrame.board.length,3);
});
