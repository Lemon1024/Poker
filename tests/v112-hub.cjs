const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url"),{chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const out=process.env.POKER_REPORT_DIR;
(async()=>{
 const b=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
 try{
  for(const last of ["preflop","scenario"]){
   const p=await b.newPage({offline:true,viewport:{width:320,height:740}});
   const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(9000);
   const go=s=>p.goto(new URL("training/"+s,pathToFileURL(process.env.POKER_ENTRY)).href);
   const hub=async()=>{await go("index.html");await p.waitForSelector("#training-hub")};
   const snap=()=>p.evaluate(async()=>[TrainingSession.read(),await ScenarioState.read()]);
   await hub();
   assert.equal(await p.locator("#training-numeric,.training-support-grid,.training-map-preview").count(),0);
   await p.waitForSelector("#training-quick-start");
   for(const kind of [last==="preflop"?"scenario":"preflop",last]){
    if(kind==="preflop"){
      if(!await p.isVisible("#training-quick-start"))await p.click("#training-more>summary");
      await p.click("#training-quick-start");
      await p.locator("#training-actions [data-move]").first().click();
      await p.waitForSelector("#training-feedback");
    }else{
      await go("scenario.html#unit=SRP-BTN-BB/IP/river");
      await p.click("#start");await p.locator("[data-move]").first().click();
      await p.click("#favorite");await p.waitForSelector("#favorite[aria-pressed=true]");
    }
    await hub();await p.waitForSelector("#training-resume");
    assert.equal(await p.locator("#training-resume").getAttribute("href"),kind==="preflop"?"#play":"scenario.html#play");
   }
   const frozen=await snap();await p.reload();await p.waitForSelector("#training-other");
   assert.equal(await p.locator("#training-hub .t-primary:visible").count(),1);
   assert.equal(await p.locator("#training-resume-panel").count(),1);
   await p.screenshot({path:path.join(out,last+"-latest.png"),fullPage:true});
   for(const id of ["resume","other"]){
     const link=p.locator("#training-"+id);
     const isPre=(await link.getAttribute("href"))==="#play";
     assert.equal(isPre,(id==="resume")===(last==="preflop"));
     await link.click();await p.waitForSelector(isPre?"#training-feedback":"#feedback");
     await hub();await p.waitForSelector("#training-resume");
     assert.deepEqual(await snap(),frozen);
   }
   await p.click("#training-more>summary");
   for(const sel of ["#training-open-map","#training-build","#training-hub-weak","#training-river-topic","a[href='scenario.html#favorites']","a[href='scenario.html#records']"])
    assert.ok(await p.isVisible(sel),sel);
   assert.deepEqual(errors,[]);console.log(last,"latest; both frozen resumes, favorites and tools passed");
   await p.close();
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
