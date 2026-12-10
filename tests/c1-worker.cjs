const fs=require("node:fs"),assert=require("node:assert/strict"),X=require("../research/v24/experiment.cjs");
const T=require("../research/v24/table.cjs"),C=require("../research/v24/candidate");
const source=[...require("../research/v24/sources.cjs"),"research/v24/range-lab.js","research/v24/candidate.js"]
  .map(p=>fs.readFileSync(p,"utf8")).join("\n;\n");
(async()=>{
  X.verify();
  const regular=[],targets=[];
  for(let i=0;i<288;i++)X.run(T.setup(X.domain("develop"),i),false,(input,target)=>{
    const list=target?targets:regular;
    if(list.length<(target?64:128))list.push(input);
  });
  const inputs=regular.concat(targets),expected=inputs.map(a=>C.decide(...a).action);
  const browser=await require(process.env.POKER_PLAYWRIGHT||"playwright").chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  try{
    const page=await browser.newPage({offline:true});
    const res=await page.evaluate(async({source,inputs})=>{
      const u=URL.createObjectURL(new Blob([source,"\n;const c=createC1(BattleBots,RangeLab);",
        "self.onmessage=e=>{const a=e.data;const start=performance.now();const d=c.decide(...a);postMessage({ms:performance.now()-start,action:d.action})}"],{type:"text/javascript"}));
      const w=new Worker(u);
      const one=a=>new Promise((ok,no)=>{
        const timer=setTimeout(()=>no(Error("unresponsive Worker")),30000);
        w.onerror=e=>{clearTimeout(timer);no(Error(e.message));};
        w.onmessage=e=>{clearTimeout(timer);ok(e.data);};w.postMessage(a);
      });
      try{
        for(const a of inputs.slice(0,16))await one(a);
        const times=[],actions=[];let timeouts=0;
        for(let j=0;j<3;j++)for(const a of inputs){
          const {ms,action}=await one(a);times.push(ms);actions.push(action);
          if(ms>1000)timeouts++;
        }
        return {times,actions,timeouts};
      }finally{w.terminate();URL.revokeObjectURL(u);}
    },{source,inputs});
    const {times,actions,timeouts}=res;
    const fallback=[];
    actions.forEach((a,i)=>{
      const pos=i%inputs.length;
      assert.deepEqual(a,expected[pos]);
      if(times[i]>1000)fallback.push(require("../battle/value-release").decide(...inputs[pos]).action.type);
    });
    const sorted=times.slice().sort((a,b)=>a-b),q=f=>sorted[Math.ceil(f*times.length)-1];
    const summary={edge:browser.version(),domain:"develop",ordinary:regular.length,target:targets.length,n:times.length,
      p50:q(.5),p95:q(.95),p99:q(.99),timeouts,fallback,nodeMatches:true};
    console.log(summary);
    X.save("performance.json",{...summary,times});
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
