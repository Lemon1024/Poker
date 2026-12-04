/* node tools/bench_river.cjs [reference|candidate|both] > measurements.json */
const {spawnSync} = require('node:child_process');
const assert = require('node:assert/strict');
const os = require('node:os');
const createSolver = require('../strategy/solver');
const evaluate = require('../strategy/evaluate');
const {createRiverRun} = require('../strategy/runner');
const fixture = require('../docs/archive/poker_mobile_codex_plan/fixtures/gto_river_small_v1.json');
const parameters = {target:0.001, maxIterations:32768, timeBudgetMs:30000};

function modelFor(size) {
  const {board,root_pot,remaining_stacks,betting_model}=fixture;
  const deck=[...'23456789TJQKA'].flatMap(r=>[...'cdhs'].map(s=>r+s)).filter(c=>!board.includes(c));
  const pairs=deck.flatMap((c,i)=>deck.slice(i+1).map(d=>[c,d]));
  function range(initial,seed) {
    const rows=structuredClone(initial);
    const seen=new Set(rows.map(h=>h.cards.slice().sort().join(' ')));
    const pool=pairs.slice();
    while (rows.length<size) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const [cards]=pool.splice(seed%pool.length,1);
      const key=cards.slice().sort().join(' ');
      if (!seen.has(key)) {
        seen.add(key);
        rows.push({cards,weight:1});
      }
    }
    return rows;
  }
  return {board,root_pot,remaining_stacks,betting_model,
    oop_range:range(fixture.oop_range,912),ip_range:range(fixture.ip_range,547)};
}

function trial(size,algorithm) {
  const model=modelFor(size);
  const make=(m,c)=>createSolver(m,c,algorithm);
  // Warm the same JS code, including both independent BR traversals.
  const warm=make(model); warm.iterate(8); evaluate(model,warm.policy());
  const elapsed=start=>performance.now()-start;
  let prepMs=0, cfrMs=0, evaluationMs=0, evaluations=0;
  const start=performance.now();
  const run=createRiverRun(model,parameters,(m,c)=>{
    const begin=performance.now(), solver=make(m,c);
    prepMs=elapsed(begin);
    const iterate=solver.iterate;
    solver.iterate=n=>{
      const t=performance.now();
      iterate(n);
      cfrMs+=elapsed(t);
    };
    return solver;
  },(m,p)=>{
    const t=performance.now(), result=evaluate(m,p);
    evaluationMs+=elapsed(t); evaluations++;
    return result;
  });
  let result;
  while (!result) {
    result=run.advance();
    if (!result && elapsed(start)>=parameters.timeBudgetMs) result=run.measure('time_limit');
  }
  const elapsedMs=elapsed(start);
  const {root_ev,gains}=result.evaluation;
  const oopValueInterval=[root_ev[0]-gains[1],root_ev[0]+gains[0]];
  // Record the high water mark before serializing results or running pause probes.
  return {size,algorithm:result.algorithm,status:result.status,iterations:result.iterations,
    elapsedMs,msToTarget:result.status==='converged'?elapsedMs:null,prepMs,cfrMs,
    msPerIteration:cfrMs/result.iterations,evaluations,evaluationMs,msPerEvaluation:evaluationMs/evaluations,
    peakRssKiB:process.resourceUsage().maxRSS,rootEv:root_ev,oopValueInterval,
    potFraction:result.evaluation.pot_fraction,compatibleDeals:result.evaluation.compatible_pairs};
}

function main() {
  if (process.argv[2]==='trial') {
    console.log(JSON.stringify(trial(Number(process.argv[3]),process.argv[4])));
    return;
  }
  const variants={reference:'simultaneous-cfr-v1',candidate:'simultaneous-dcfr-v1'};
  const selected=process.argv[2] ?? 'both';
  if (selected!=='both' && !variants[selected]) throw Error('reference | candidate | both');
  const trials=[];
  for (const size of [8,32,64]) {
    for (let i=0;i<3;i++) {
      const order=i%2===0?Object.keys(variants):Object.keys(variants).reverse();
      for (const variant of order.filter(v=>selected==='both' || selected===v)) {
        const args=[__filename,'trial',String(size),variants[variant]];
        const result=spawnSync(process.execPath,args,{encoding:'utf8',timeout:45000});
        if (result.status!==0) throw Error(result.error || result.stderr);
        const row={repeat:i+1,...JSON.parse(result.stdout)};
        trials.push(row);
        console.error(size,variant,row.status,Math.round(row.elapsedMs)+' ms');
      }
    }
    // The two approximate average strategies may mix differently. Independent
    // unilateral deviations bound the same zero-sum game value.
    const converged=trials.filter(t=>t.size===size && t.status==='converged');
    if (converged.length) {
      assert.ok(Math.max(...converged.map(t=>t.oopValueInterval[0]))<=
        Math.min(...converged.map(t=>t.oopValueInterval[1]))+1e-8);
    }
  }
  console.log(JSON.stringify({platform:os.platform(),release:os.release(),architecture:os.arch(),cpu:os.cpus()[0].model,
    runtime:process.version,parameters,models:[8,32,64].map(modelFor),trials},null,2));
}
if (require.main===module) main();
module.exports={modelFor,parameters};
