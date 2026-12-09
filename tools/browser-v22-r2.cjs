// Test the materialized Android asset tree offline, including the real Blob worker.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const {cases,quantiles}=require("./calibrate-humanization.cjs");
const N=require("./river-nodes-v22-r2.cjs"),select=require("../battle/route-r2");
const root=path.resolve(".work/ai-v22-r2"),origin="https://appassets.androidplatform.net";
async function run(browser,key,messages){
  const route=select(key),page=await browser.newPage(),errors=[],unexpected=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>{
    const url=new URL(r.request().url()),file=path.join(root,url.pathname);
    if(url.origin!==origin||!file.startsWith(root+path.sep)||!fs.existsSync(file)){
      unexpected.push(url.pathname);return r.abort();
    }
    return r.fulfill({path:file,headers:{"Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src blob:; child-src blob:"}});
  });
  const suffix=key?"?aiQuality="+key:"";
  await page.goto(origin+"/index.html"+suffix);
  const home=await page.evaluate(()=>({version:BattleQuality.version,reason:BattleQuality.reason,
    links:[...document.querySelectorAll('a[href*="battle/index.html"]')].map(x=>new URL(x.href).searchParams.get("aiQuality"))}));
  assert.equal(home.version,route.version);assert.equal(home.reason,route.reason);assert(home.links.length);
  assert(home.links.every(x=>(x||"v21")===route.version));
  await page.goto(origin+"/battle/index.html"+suffix);
  await page.route("**/*",r=>r.abort());
  const stats={},data=messages.map(m=>{
    const {action,basis,rngState}=route.bots.decide(m.view,m.profile,m.seed,{stats});
    return {...m,expected:{action,basis,rngState}};
  });
  const result=await page.evaluate(async ({rows,exact})=>{
    const times=[],examples=[];let mismatches=0,fallback=0,legacyFloatDiffs=0,maxDiff=0;
    window.Worker=class extends Worker {constructor(...args){super(...args);window.botWorker=this;}};
    const db=await BattleStore.open();
    const m=rows[0];
    await db.decide(m.view,m.profile,m.seed);
    for(const [i,{view,profile,seed,expected}] of rows.entries()){
      const reply=await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error("worker timeout")),8000);
        botWorker.addEventListener("message",({data})=>{clearTimeout(timer);resolve(data);},{once:true});
        botWorker.postMessage({id:1000+i,view,profile,seed});
      });
      const {action,rngState,basis}=BattleBots.decide(view,profile,seed);
      const encode=({action,rngState,basis})=>JSON.stringify([action,rngState,basis]);
      const actual={action,rngState,basis};
      const legacy={...expected,basis:{...expected.basis}};
      if(!exact)for(const [k,v] of Object.entries(basis)){
        const diff=Math.abs(v-legacy.basis[k]);
        if(typeof v==="number"&&diff>0&&diff<1e-10){
          legacyFloatDiffs++;maxDiff=Math.max(maxDiff,diff);legacy.basis[k]=v;
        }
      }
      if(reply.id!==1000+i||encode(actual)!==encode(legacy)||encode(reply.choice)!==encode(actual)){
        mismatches++;
        if(examples.length<2)examples.push({i,expected,actual:{action,rngState,basis},worker:reply.choice});
      }
      if(reply.fallback)fallback++;
      times.push(reply.ms);
    }
    db.close();return {times,fallback,mismatches,examples,legacyFloatDiffs,maxDiff,version:BattleQuality.version};
  },{rows:data,exact:route.r2});
  await page.close();
  if(result.mismatches)console.log(JSON.stringify(result.examples));
  assert.deepEqual(errors,[]);assert.equal(result.version,route.version);assert.equal(result.mismatches,0);
  return {key,home,n:data.length,ms:quantiles(result.times),fallback:result.fallback,mismatches:result.mismatches,
    legacyFloatDiffs:result.legacyFloatDiffs,maxDiff:result.maxDiff,unexpected,stats};
}
async function main(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  try{
    const messages=[];let i=0;
    for(const {view,profile,seed} of cases())if(i++%11===0)messages.push({view,profile,seed});
    const river=[];
    for(let k=0;k<250;k++){
      const n=N.facing("fixedExplore",k);
      if(n)river.push({view:n.v,profile:n.p,seed:n.seed});
    }
    const routes=[];
    for(const key of ["","stable","v21","unknown","v22","v22r2"]){
      const row=await run(browser,key,["v22","v22r2"].includes(key)?messages.concat(river):river.slice(0,16));
      routes.push(row);console.log(key,row.n,row.ms,row.mismatches,row.fallback);
    }
    N.json("performance.json",{browser:browser.version(),routes,offline:true,includesTransport:false,budgetMs:25});
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
