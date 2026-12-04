const test = require('node:test');
const assert = require('node:assert/strict');
const createSolver = require('../strategy/solver.js');
const evaluate = require('../strategy/evaluate.js');
const {createRiverRun} = require('../strategy/runner.js');

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} vs ${expected}`);
const range = (...hands) => hands.map(hand => ({cards:hand.split(' '),weight:1}));
const analytic = {
  board:['2c','3d','7h','9s','Jc'], root_pot:5, remaining_stacks:{oop:15,ip:15},
  oop_range:range('4d 5h','Td Th','Ad As','9d 9h','Kd Kh'), ip_range:range('Qd Qh'),
  betting_model:{open_bets:[5],raise_to_after_open:{5:[15]}}
};

function pureAction(row, action) {
  for (const key of Object.keys(row)) row[key] = Number(key === action);
}

test('chip target and time budget report distinct worker-compatible phases and statuses', () => {
  const phases = [];
  const evaluateLimit = () => ({pot_fraction:.1,exploitability:1});
  const iterationRun = createRiverRun(analytic, {targetExploitability:.02,maxIterations:1},
    createSolver, evaluateLimit, event => phases.push(event.phase));
  assert.equal(iterationRun.advance().status, 'iteration_limit');
  assert.deepEqual(phases, ['evaluating']);
  const timedRun = createRiverRun(analytic, {targetExploitability:.02,maxTimeMs:1,maxIterations:1000},
    (model, checkpoint) => {
      const solver = createSolver(model,checkpoint);
      const end = performance.now() + 2;
      while (performance.now() < end) { /* measured initialization time */ }
      return solver;
    }, evaluateLimit);
  const stopped = timedRun.advance();
  assert.equal(stopped.status,'time_limit');
  assert.equal(stopped.iterations,0);
  assert.ok(stopped.elapsedMs >= 1);
  const meetsChipTarget = createRiverRun(analytic, {targetExploitability:1,maxIterations:1}, createSolver, evaluateLimit);
  assert.equal(meetsChipTarget.advance().status,'converged');
});

test('analytic 40% call EV includes zero frequencies and subtracts only decision-time cost', async () => {
  const local = require('../strategy/local-model.js');
  const prepared = await local.prepare({...analytic,config:{maxIterations:1}});
  const model = prepared.model;
  const policy = createSolver(model).policy();
  for (const row of Object.values(policy.root)) pureAction(row,'bet:5');
  pureAction(policy['bet:5']['Qd Qh'],'fold');
  const measured = evaluate(model,policy);
  const result = local.record(prepared, {model,policy,evaluation:measured,iterations:1,
    algorithm:local.algorithm,status:'iteration_limit',elapsedMs:1});
  assert.equal(result.quality.trainingReady,false);
  const view = local.query(result,'bet:5','Qh Qd');
  assert.equal(view.context.potBB,10);
  assert.equal(view.context.toCallBB,5);
  assert.deepEqual(view.context.publicHistory,['bet:5']);
  const call = view.actions.find(action => action.kind==='call');
  assert.equal(call.frequency,0);
  close(call.evBB,1);
  assert.equal(view.actions.find(action => action.kind==='fold').evBB,0);
  const raise = view.choices.find(action => action.kind==='raise');
  // IP raises to 15. OOP's default policy calls half the time with each hand.
  // IP wins 10 on a fold, +20 when winning at showdown, or −15 on a loss.
  close(raise.evBB, .5*10 + .5*(.4*20 - .6*15));
  assert.equal(local.validRecord(prepared, result),true);
  assert.equal(local.validRecord(prepared,{...result,solverVersion:'old'}),false);
  assert.equal(local.validRecord(prepared,{...result,policy:{}}),false);
});

test('folding after investing earlier in the tree has zero decision EV with chips conserved', async () => {
  const local = require('../strategy/local-model.js');
  const prepared = await local.prepare({...analytic,config:{maxIterations:1}});
  const model = prepared.model;
  const policy = createSolver(model).policy();
  for (const row of Object.values(policy.root)) pureAction(row,'bet:5');
  pureAction(policy['bet:5']['Qd Qh'],'raise:15');
  const evaluation = evaluate(model,policy);
  assert.equal(evaluation.root_ev[0]+evaluation.root_ev[1],5);
  close(evaluation.infos['bet:5/raise:15']['4d 5h'].action_ev.fold,-5);
  const result = local.record(prepared, {model,policy,evaluation,iterations:1,
    algorithm:local.algorithm,status:'iteration_limit',elapsedMs:1});
  const view = local.query(result,'bet:5/raise:15','4d 5h');
  assert.equal(view.context.ownPaidBB,5);
  assert.equal(view.context.toCallBB,10);
  assert.equal(view.actions.find(action => action.kind==='fold').evBB,0);
  assert.equal(view.actions.find(action => action.kind==='raise').available,false);
  assert.equal(view.actions.find(action => action.kind==='raise').frequency,null);
});

test('a best response chooses one action for a hand against all compatible opposing hands', () => {
  const model = {...analytic,betting_model:{open_bets:[5],max_raises_per_path:0}};
  const policy = createSolver(model).policy();
  for (const row of Object.values(policy.root)) pureAction(row,'bet:5');
  pureAction(policy['bet:5']['Qd Qh'],'fold');
  const measured = evaluate(model,policy);
  assert.equal(measured.compatible_pairs,5);
  close(measured.root_ev[1],0);
  close(measured.best_response_ev[1],1);
  // An oracle could call only the two bluffs and gain 4 BB; the actual player
  // needs one response for all five holdings and gains 1 BB by always calling.
  close(measured.gains[1],1);
  assert.ok(measured.best_response_ev[1] < 4);
});

test('multi-size actions return conditional EV only if the group is selected', async () => {
  const local = require('../strategy/local-model.js');
  const prepared = await local.prepare({...analytic,config:{maxIterations:1},
    betting_model:{open_bets:[5,10],max_raises_per_path:0}});
  const {model} = prepared;
  const policy = createSolver(model).policy();
  pureAction(policy.root['4d 5h'],'check');
  const measured = evaluate(model,policy);
  const result = local.record(prepared, {model,policy,evaluation:measured,iterations:1,
    algorithm:local.algorithm,status:'iteration_limit',elapsedMs:1});
  const zero = local.query(result,'root','4d 5h');
  const group = zero.actions.find(action=>action.kind==='bet');
  assert.equal(group.frequency,0);
  assert.equal(group.evBB,null);
  assert.ok(zero.choices.filter(action=>action.kind==='bet').every(action=>Number.isFinite(action.evBB)));
  const positive = local.query(result,'root','Td Th');
  const actual = positive.actions.find(action=>action.kind==='bet');
  const sizes = positive.choices.filter(action=>action.kind==='bet');
  close(actual.frequency,2/3);
  close(actual.evBB,(sizes[0].evBB+sizes[1].evBB)/2);
});

test('fingerprint ignores input order and changes with each model and precision condition', async () => {
  const local = require('../strategy/local-model.js');
  const {modelHash:hash} = await local.prepare(analytic);
  const reordering = {...analytic,board:['7h','2c','3d','9s','Jc'],oop_range:analytic.oop_range.slice().reverse()
    .map(row=>({...row,cards:row.cards.slice().reverse()}))};
  assert.equal((await local.prepare(reordering)).modelHash,hash);
  const mutations = [
    {board:['2c','3d','7h','9s','Js']}, {root_pot:7}, {remaining_stacks:{oop:20,ip:20}},
    {oop_range:range('4d 6h','Td Th','Ad As','9d 9h','Kd Kh')},
    {oop_range:analytic.oop_range.map((row,i)=>({...row,weight:i===0?.5:1}))},
    {betting_model:{open_bets:[5],raise_to_after_open:{5:[10]}}}, {chipsPerBB:2},
    {config:{maxTimeMs:1000}}, {config:{targetBB:.01}}, {config:{maxIterations:64}}
  ];
  for (const mutation of mutations) {
    assert.notEqual((await local.prepare({...analytic,...mutation})).modelHash,hash);
  }
  assert.throws(()=>local.normalize({...analytic,rake:0}), /不支持的字段/);
  assert.throws(()=>local.normalize({...analytic,board:['2c','2c','7h','9s','Jc']}), /公共牌/);
  assert.throws(()=>local.normalize({...analytic,ip_range:analytic.oop_range.slice(0,1),oop_range:analytic.oop_range.slice(0,1)}),
    {code:'EMPTY_JOINT_RANGE'});
});

test('the three supplied models meet the independent quality target and replay deterministically', async () => {
  const local = require('../strategy/local-model.js');
  const bundled = require('../strategy/local-results.js');
  const modelHashes = new Set();
  for (const example of local.presets) {
    const prepared = await local.prepare(example.input);
    const {targetBB,maxIterations,maxTimeMs} = prepared.config;
    const run = createRiverRun(prepared.model,{targetExploitability:targetBB*prepared.context.chipsPerBB,
      maxIterations,maxTimeMs},createSolver,evaluate);
    let measured;
    while (!measured) measured=run.advance();
    const result=local.record(prepared,measured);
    const published=bundled.find(entry=>entry.modelHash===result.modelHash);
    assert.equal(local.validRecord(prepared,published),true);
    assert.equal(result.quality.status,'passed');
    assert.equal(result.quality.trainingReady,true);
    assert.equal(result.quality.iterations,published.quality.iterations);
    assert.deepEqual(result.policy,published.policy);
    assert.deepEqual(result.evaluation,published.evaluation);
    assert.ok(result.quality.metricValue <= .02);
    assert.equal(result.quality.metricValue,result.quality.nashConvBB/2);
    assert.ok(local.decisions(result).some(node=>node.isFacingBet && node.combos.some(row=>row.status==='available')));
    modelHashes.add(result.modelHash);
  }
  assert.equal(modelHashes.size,3);
  const blockedCase=bundled.at(-1);
  const blocked=local.query(blockedCase,'root','Qs Jd');
  const zero=local.query(blockedCase,'root','Td Tc');
  assert.equal(blocked.status,'unreachable');
  assert.equal(blocked.reason,'board_blocked');
  assert.equal(zero.reason,'zero_weight');
  assert.ok(blocked.actions.every(action=>action.evBB===null && action.frequency===null));
});
