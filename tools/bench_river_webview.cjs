/* Call from a connected strategy page with its existing CDP js(expression).
   The caller owns device setup, navigation, storage and report persistence. */
const assert=require('node:assert/strict');
const {modelFor,parameters}=require('./bench_river.cjs');

// Serialized into the WebView. Uses the same Blob Worker as the strategy page.
function probe(model,budgetMs) {
  const clock=()=>performance.now();
  function run(kind,checkpoint) {
    return new Promise((resolve,reject)=>{
      const start=clock();
      let requestAt=null, latestProgress=null, timeLimit;
      const options={target:kind==='solve'?0.001:1e-12,maxIterations:32768,checkpoint};
      const job=RiverRunner.start(model,options,msg=>{
        if (msg.type==='progress') {
          latestProgress=msg;
          if (requestAt===null && kind==='pause') {requestAt=clock();job.pause();}
          if (requestAt===null && kind==='resume' && msg.iterations>checkpoint.iterations) {
            requestAt=clock();job.cancel();
          }
          return;
        }
        clearTimeout(timeLimit);clearTimeout(watchdog);
        if (msg.type==='error') {reject(Error(msg.message));return;}
        const end=clock();
        const result=msg.result;
        resolve({status:kind==='solve' && msg.type==='paused'?'time_limit':result?.status ?? msg.type,
          elapsedMs:end-start,requestResponseMs:requestAt===null?null:end-requestAt,
          iterations:result?.iterations ?? latestProgress?.iterations,rootEv:result?.evaluation.root_ev,
          potFraction:result?.evaluation.pot_fraction,algorithm:result?.algorithm,
          msToTarget:result?.status==='converged'?end-start:null,checkpoint:msg.checkpoint});
      });
      if (kind==='solve') timeLimit=setTimeout(()=>{requestAt=clock();job.pause();},budgetMs);
      const watchdog=setTimeout(()=>{job.cancel();reject(Error(kind+' Worker deadline exceeded'));},budgetMs+5000);
    });
  }
  return async function sample(kind) {
    if (kind==='solve') {
      const solved=await run(kind);
      delete solved.checkpoint;
      return solved;
    }
    const paused=await run('pause');
    if (!paused.checkpoint) throw Error('Worker did not return a pause checkpoint');
    const resumed=await run('resume',paused.checkpoint);
    if (resumed.status!=='cancelled' || resumed.iterations<=paused.iterations) throw Error('Resume did not advance');
    return {pauseMs:paused.requestResponseMs,pausedIterations:paused.iterations,
      resumedIterations:resumed.iterations,resumeToProgressMs:resumed.elapsedMs-resumed.requestResponseMs,
      cancelAckMs:resumed.requestResponseMs};
  };
}

async function runWebViewBench(js,{repeats=3,budgetMs=15000,onSample=()=>{}}={}) {
  assert.ok(Number.isInteger(repeats) && repeats>=1 && repeats<=3);
  assert.ok(Number.isInteger(budgetMs) && budgetMs>=1000 && budgetMs<=18000);
  const environment=await js("({url:location.href,webview:navigator.userAgent,available:typeof RiverRunner==='object'})");
  assert.ok(environment.available,'Navigate to strategy/index.html first');
  const trials=[];
  for (const size of [8,32,64]) {
    const input=JSON.stringify(modelFor(size));
    for (let repeat=0;repeat<=repeats;repeat++) {
      for (const mode of ['solve','lifecycle']) {
        const exp='('+probe.toString()+')('+input+','+budgetMs+')('+JSON.stringify(mode)+')';
        const result=await js(exp);
        const sample={size,repeat,warmup:repeat===0,mode,...result};
        trials.push(sample);
        await onSample(sample);
      }
    }
  }
  return {environment,target:parameters.target,maxIterations:32768,budgetMs,repeats,
    modelSource:'tools/bench_river.cjs modelFor(size)',trials};
}
module.exports=runWebViewBench;
