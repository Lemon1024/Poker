const test = require('node:test');
const assert = require('node:assert/strict');
const createSolver = require('../strategy/solver.js');
const evaluate = require('../strategy/evaluate.js');
const {makeModels, solve, exportResult} = require('../tools/scenario-river.cjs');

const close = (actual, expected, tolerance=1e-9) =>
  assert.ok(Math.abs(actual-expected) <= tolerance, `${actual} ≠ ${expected} ± ${tolerance}`);

test('polar river benchmark: only the bettor observes nuts vs air', () => {
  // Check ends this analytic game. An IP bet after check in the Hold’em
  // engine is weakly dominated here: air folds and nuts calls.
  const model = {board:['2c','5s','9h','Ts','Jc'],root_pot:1,remaining_stacks:{oop:1,ip:1},
    oop_range:[{cards:['Qs','Ks'],weight:1},{cards:['3c','4d'],weight:1}],
    ip_range:[{cards:['8c','8d'],weight:1}],betting_model:{open_bets:[1],max_raises_per_path:0}};
  const analytic = {
    root:{'Qs Ks':{check:0,'bet:1':1},'3c 4d':{check:.5,'bet:1':.5}},
    check:{'8c 8d':{check:1,'bet:1':0}},
    'check/bet:1':{'Qs Ks':{fold:0,call:1},'3c 4d':{fold:1,call:0}},
    'bet:1':{'8c 8d':{fold:.5,call:.5}}
  };
  const exact = evaluate(model,analytic);
  close(exact.exploitability,0);
  close(exact.infos.root['3c 4d'].action_ev['bet:1'],0);
  close(exact.infos['bet:1']['8c 8d'].action_ev.call,0);
  close(exact.infos['bet:1']['8c 8d'].reach,.75);
  close(exact.best_response_ev[1],.25); // Peeking and calling only air would net .75.
  const s = createSolver(model);
  s.iterate(20000);
  const policy = s.policy(), result = evaluate(model,policy);
  close(policy.root['Qs Ks']['bet:1'],1,.0001);
  close(policy.root['3c 4d']['bet:1'],.5,.01);
  close(policy['bet:1']['8c 8d'].call,.5,.01);
  close(policy.check['8c 8d'].check,1,.0001);
  close(result.root_ev[0],.75,.001);
  close(result.exploitability,0,.005);
});

test('river inputs are distinct, two-handed, blocker-free, and include correct dead blinds', () => {
  const models = makeModels();
  assert.equal(new Set(models.map(m=>m.familyId)).size,11);
  for (const familyId of new Set(models.map(m=>m.familyId))) {
    const set = models.filter(m=>m.familyId===familyId);
    assert.ok(new Set(set.map(m=>m.texture)).size>=3);
  }
  for (const model of models) {
    const {game, familyId, potBB, stackBB} = model;
    const positions = familyId.split('-').slice(1);
    const dead = (positions.includes('SB') ? 0 : .5) + (positions.includes('BB') ? 0 : 1);
    close(2*stackBB + potBB,40+dead);
    for (const hand of [...game.ip_range,...game.oop_range]) {
      assert.equal(new Set([...game.board,...hand.cards]).size,7);
    }
    assert.equal(model.playersEligibleForPot,2);
    assert.equal(model.originTableSize,null);
  }
  for (const texture of new Set(models.map(m=>m.texture))) {
    const unique = new Set(models.filter(m=>m.texture===texture).map(({game:g})=>JSON.stringify([g.oop_range,g.ip_range])));
    assert.equal(unique.size,11);
  }
});

test('budget exhaustion cannot publish, checkpoint restores the same DCFR average', () => {
  const model = makeModels()[0];
  let checkpoint;
  const early = solve(model, {maxIterations:1,save:value=>{checkpoint=value;}});
  assert.equal(early.quality.termination,'budget_exhausted');
  assert.throws(()=>exportResult(model,early),/budget_exhausted/);
  const resumed = solve(model,{checkpoint});
  assert.equal(resumed.quality.termination,'converged');
  const direct = createSolver(model.game);
  direct.iterate(resumed.quality.iterations);
  assert.deepEqual(resumed.policy,direct.policy());
  const result = exportResult(model,resumed);
  assert.ok(result.questions.length>=2);
  const measured = evaluate(model.game,direct.policy());
  close(result.quality.exploitabilityBB,measured.exploitability / model.bigBlindInModelUnits);
  for (const q of result.questions) {
    assert.ok(q.actualInfosetReach>0);
    close(q.actions.reduce((sum,a)=>sum+a.frequency,0),1);
    close(q.potBB+q.ownBB+q.otherBB,model.potBB+2*model.stackBB);
    close(q.callBB,q.ownBB-q.otherBB);
    if (q.otherBB===0) assert.deepEqual(q.actions.map(a=>a.action),['fold','call']);
    const info = measured.infos[q.nodeId][q.heroCards.join(' ')];
    close(q.actualInfosetReach,info.reach);
    for (const a of q.actions) {
      const raw = a.rawActionIds[0];
      close(a.evBB,info.action_ev[raw]/model.bigBlindInModelUnits + model.stackBB-q.ownBB);
      close(a.frequency,resumed.policy[q.nodeId][q.heroCards.join(' ')][raw]);
    }
  }
});
