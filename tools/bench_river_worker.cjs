/* POKER_PLAYWRIGHT locates Playwright and POKER_BROWSER selects its Chromium executable. */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {modelFor}=require('./bench_river.cjs');
const {chromium}=require(process.env.POKER_PLAYWRIGHT || 'playwright');

async function main() {
  const scratch=path.resolve(__dirname,'../.work/river-worker-bench');
  fs.mkdirSync(scratch,{recursive:true});
  process.env.TEMP=process.env.TMP=scratch;
  const browser=await chromium.launch({headless:true,channel:process.env.POKER_BROWSER?undefined:'chrome',
    executablePath:process.env.POKER_BROWSER});
  try {
    const page=await browser.newPage({offline:true});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../strategy/index.html')).href);
    const trials=[];
    for (const size of [8,32,64]) {
      for (let repeat=0;repeat<=3;repeat++) {
        const sample=await page.evaluate(async model=>{
          const options={target:1e-12,maxIterations:1000000};
          let pauseAt;
          const paused=await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(new Error('pause timeout')),15000);
            const job=RiverRunner.start(model,options,msg=>{
              if (msg.type==='progress' && pauseAt===undefined) {
                pauseAt=performance.now();job.pause();
              } else if (msg.type==='paused') {
                clearTimeout(timer);
                resolve({pauseMs:performance.now()-pauseAt,checkpoint:msg.checkpoint});
              } else if (msg.type==='error' || msg.type==='result') {
                clearTimeout(timer);reject(new Error(msg.message || 'finished before pause'));
              }
            });
          });
          const resumeAt=performance.now();
          return new Promise((resolve,reject)=>{
            let resumeMs,cancelAt,resumedIterations;
            const timer=setTimeout(()=>reject(new Error('resume timeout')),15000);
            const job=RiverRunner.start(model,{...options,checkpoint:paused.checkpoint},msg=>{
              if (msg.type==='progress' && msg.iterations>paused.checkpoint.iterations && cancelAt===undefined) {
                resumeMs=performance.now()-resumeAt;
                resumedIterations=msg.iterations;
                cancelAt=performance.now();job.cancel();
              } else if (msg.type==='cancelled') {
                clearTimeout(timer);
                resolve({pausedIterations:paused.checkpoint.iterations,resumedIterations,
                  pauseMs:paused.pauseMs,resumeMs,cancelMs:performance.now()-cancelAt});
              } else if (msg.type==='error' || msg.type==='result') {
                clearTimeout(timer);reject(new Error(msg.message || 'finished before cancellation'));
              }
            });
          });
        },modelFor(size));
        assert.ok(sample.resumedIterations>sample.pausedIterations);
        if (repeat) trials.push({size,repeat,...sample});
      }
    }
    console.log(JSON.stringify({browser:browser.version(),offline:true,
      notes:'One warmup per size, three serial repetitions. Cancellation measures the acknowledgement, not OS reclamation. Resume ends on first progress beyond saved iterations.',
      trials},null,2));
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
