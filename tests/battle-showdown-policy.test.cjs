const test = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../battle/showdown-policy.js');
const {score,cards} = require('../web/equity.js')();
const {createBattleAnalysis} = require('../battle/review.js');
const {splitAwards} = require('../battle/engine.js');

const ids = text => text.split(' ').map(card=>cards.indexOf(card));
const facing = (hole, board, callAmount = 40) => ({
  street:'river', seat:0, button:0, bb:2, bigBlindSeat:2, currentBet:callAmount,
  hole:ids(hole), board:ids(board), legal:{call:true,callAmount},
  players:[{seat:0,stack:callAmount,streetBet:0,contribution:20,folded:false},
    {seat:1,stack:0,streetBet:callAmount,contribution:20+callAmount,folded:false},
    {seat:2,stack:64,streetBet:0,contribution:10,folded:true}],
  history:[{seat:2,street:'preflop',type:'raise',amount:10},
    {seat:0,street:'preflop',type:'raise',amount:20},
    {seat:1,street:'preflop',type:'call',amount:20},
    {seat:1,street:'river',type:'raise',amount:callAmount,streetBet:callAmount}]
});

test('opponent ranges use visible blockers, position and the public betting size',()=>{
  const small = facing('2c 3d','As Ks Qs 7s Jh',8);
  const large = facing('2c 3d','As Ks Qs 7s Jh',80);
  const blocked = new Set([...large.hole,...large.board]);
  const smallRange = policy.publicRanges(small)[1];
  const largeRange = policy.publicRanges(large)[1];
  assert.equal(largeRange.length,45*44/2);
  assert.ok(largeRange.every(({hand,weight})=>hand.every(card=>!blocked.has(card)) && weight>0));
  const ratio = range=>{
    const weight = text=>range.find(row=>row.hand.every(card=>ids(text).includes(card))).weight;
    return weight('Js Ts')/weight('4c 5d');
  };
  assert.ok(ratio(largeRange)>ratio(smallRange));
  const players = Array.from({length:6},(_,seat)=>({seat,folded:seat!==0 && seat!==3}));
  const early = {...large,board:[],players,history:[{seat:3,street:'preflop',type:'raise',amount:5}]};
  const late = {...early,bigBlindSeat:5};
  assert.notDeepEqual(policy.publicRanges(early)[3],policy.publicRanges(late)[3]);
});

test('sampled fold/call comparison requires action closure and is reproducible',()=>{
  const bluffCatcher = facing('2c 3d','As Ks Qs 7s Jh');
  const valueHand = facing('Js 3d','As Ks Qs 7s Jh');
  const loss = policy.choose(bluffCatcher,1425);
  const gain = policy.choose(valueHand,1425);
  assert.deepEqual(loss.action,{type:'fold'});
  assert.deepEqual(gain.action,{type:'call'});
  assert.equal(gain.basis.type,'estimated_showdown');
  assert.deepEqual(gain,policy.choose(valueHand,1425));
  const unclosed = {...valueHand,players:valueHand.players.map((p,s)=>s===2 ? {...p,folded:false} : p)};
  assert.equal(policy.choose(unclosed,1425),null);
  const turn = {...valueHand,board:valueHand.board.slice(0,4),street:'turn'};
  assert.equal(policy.closesBetting(turn),true);
  turn.players[0].stack += 20;
  turn.players[1].stack = 20;
  assert.equal(policy.closesBetting(turn),false);
});

test('chip-award projections use the engine odd-chip order',()=>{
  const view = facing('2c 3d','As Ks Qs Js Ts');
  const analysis = createBattleAnalysis(score);
  const pots = [{amount:15,eligible:[0,1]}];
  const estimate = button=>analysis.estimate({...view,button},2,42,{}, {pots,splitAwards});
  assert.equal(estimate(0).share,7/15);
  assert.equal(estimate(1).share,8/15);
});
