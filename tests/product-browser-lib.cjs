const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const dir=process.env.POKER_REPORT_DIR||path.resolve(".work/product-v23");
fs.mkdirSync(dir,{recursive:true});
async function run(task){
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER,channel:process.env.POKER_BROWSER?undefined:"chrome"});
  const report={browser:browser.version(),errors:[],external:[],checks:[]};
  async function open(width=390,height=844,assets=false,route="battle/index.html"){
    const context=await browser.newContext({viewport:{width,height},offline:true});
    const page=await context.newPage();
    page.setDefaultTimeout(5500);
    const host="https://appassets.androidplatform.net/assets/";
    if(assets)await page.route(host+"**",r=>{
      const file=path.resolve(decodeURIComponent(new URL(r.request().url()).pathname.slice(8)));
      if(!file.startsWith(process.cwd()+path.sep)||!fs.existsSync(file))return r.abort();
      return r.fulfill({path:file});
    });
    page.on("pageerror",e=>report.errors.push(e.stack));
    page.on("console",m=>{if(m.type()==="error")report.errors.push(m.text())});
    page.on("request",r=>{if(/^(https?|wss?):/.test(r.url())&&!r.url().startsWith(host))report.external.push(r.url())});
    await page.goto(assets?host+route:pathToFileURL(path.resolve(route)).href);
    report.checks.push({route,width,height,assets});
    return page;
  }
  try{await task({open,report,dir});assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.passed=true}
  finally{fs.writeFileSync(path.join(dir,"browser.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));await browser.close()}
}
// Use a separate real database per context. Simulate a fold to the big blind via production commands.
async function fixture(page,size=9,mode="training",options={}){
  await page.locator(".battle-enter").waitFor();
  await page.evaluate(async({size,mode,options})=>{
    const a=BattleSession.initial(),events=[],records=[];
    a.wallet=a.grants=options.grant??300;
    function apply(type,payload={}){
      const cmd=BattleSession.command(BattleSession.project(a),type,payload);
      const res=BattleSession.apply(a,cmd,{seeds:[71,427,595],bots:type==="bot"?{decide:(v,p,rngState)=>({rngState,action:{type:"fold"}})}:BattleBots});
      events.push(...res.events);if(res.record)records.push(res.record);
    }
    apply("enter",{size,mode,roomId:1});
    a.session.button=size-1;
    apply("start");
    while(!a.session.hand.finished)apply(a.session.hand.actor===0?"act":"bot",{action:{type:"fold"}});
    await new Promise((ok,no)=>{
      const req=indexedDB.open("river-notes.battle");req.onerror=()=>no(req.error);
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction(["account","events","hands"],"readwrite");
        tx.objectStore("account").put(a,"active");
        for(const e of events)tx.objectStore("events").add(e);
        for(const r of records)tx.objectStore("hands").add(r);
        tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>no(tx.error);
      };
    });
    localStorage.setItem("poker-battle-fast-motion","on");
  },{size,mode,options});
  await page.reload();
  await page.getByRole("button",{name:"继续对局"}).click();
  await page.locator(".battle-settlement-dock").waitFor();
}
module.exports={assert,run,fixture,path};
