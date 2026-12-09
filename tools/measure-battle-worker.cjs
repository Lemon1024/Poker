// Time the actual offline Blob worker, excluding transport and IDB as in battle/store.js.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const {cases,quantiles,base,output}=require("./calibrate-humanization.cjs");
const origin="https://appassets.androidplatform.net";
async function run(browser,root,messages,quality) {
  const page=await browser.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
    const url=new URL(route.request().url()),file=path.join(root,url.pathname);
    if(url.origin!==origin||!file.startsWith(root+path.sep))return route.abort();
    if(url.pathname==="/battle/index.html") {
      const tags=fs.readFileSync(file,"utf8").split('<script defer src="river.js">')[0].match(/<script defer src=.*?<\/script>/g);
      return route.fulfill({contentType:"text/html",body:tags.join("\n")});
    }
    return file.endsWith(".js")?route.fulfill({path:file,contentType:"application/javascript"}):route.abort();
  });
  await page.goto(origin+"/battle/index.html"+(quality?"?aiQuality="+quality:""));
  if(process.env.POKER_AI_QUALITY==="v22"){
    assert.equal(await page.evaluate(()=>BattleV22Enabled),quality==="v22");
    await page.route("**/*",route=>route.abort());
  }
  if(root!==base&&process.env.POKER_AI_QUALITY==="v21")assert.equal(await page.evaluate(()=>BattleValueEnabled),true);
  const data=await page.evaluate(async ({messages,compare})=>{
    window.Worker=class extends Worker {constructor(...args){super(...args);window.botWorker=this;}};
    const db=await BattleStore.open(),cmd=BattleSession.command;
    let s=await db.execute(cmd(await db.read(),"enter",{roomId:1,size:6,mode:"challenge"}));
    s=await db.execute(cmd(s,"start"));
    await db.execute(cmd(s,"bot"));
    const times=[];let fallback=0,mismatches=0;
    for(const [i,m] of messages.entries()){
      const id=100+i;
      const result=await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error("Worker timeout")),8000);
        botWorker.addEventListener("message",({data})=>{clearTimeout(timeout);resolve(data);},{once:true});
        botWorker.postMessage({...m,id});
      });
      if(result.id!==id)throw Error("Worker mismatch");
      if(compare){
        const {action,rngState,basis}=BattleBots.decide(m.view,m.profile,m.seed);
        if(JSON.stringify(result.choice)!==JSON.stringify({action,rngState,basis}))mismatches++;
      }
      times.push(result.ms);if(result.fallback)fallback++;
    }
    db.close();return {times,fallback,mismatches};
  },{messages,compare:process.env.POKER_AI_QUALITY==="v22"});
  assert.deepEqual(errors,[]);await page.close();
  return {quality,n:data.times.length,ms:quantiles(data.times),fallback:data.fallback,mismatches:data.mismatches};
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  try {
    const messages=[];
    let i=0;
    for(const {view,profile,seed} of cases()) if(i++%11===0)messages.push({view,profile,seed});
    const current=path.dirname(process.env.POKER_ENTRY||path.resolve("index.html"));
    const quality=process.env.POKER_AI_QUALITY||"v2",paired=quality==="v22";
    const results={browser:browser.version(),baseline:await run(browser,paired?current:base,messages,paired?"v21":""),
      current:await run(browser,current,messages,quality)};
    console.log(results);
    fs.writeFileSync(path.join(output,paired?"performance.json":"worker-ms.json"),JSON.stringify(results,null,2));
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
