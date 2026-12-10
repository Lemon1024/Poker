/* Dedicated persistent profile. Stop the entire browser with a staged restore still pending. */
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const fs=require("node:fs"),assert=require("node:assert/strict"),path=require("node:path"),{pathToFileURL}=require("node:url");
const dir=fs.mkdtempSync(path.join(process.env.TEMP,"backup-restart-"));
const url=f=>pathToFileURL(path.resolve(__dirname,"..",f)).href;
const open=()=>chromium.launchPersistentContext(dir,{executablePath:process.env.POKER_BROWSER,headless:true,offline:true});
(async()=>{
  let ctx=await open();
  try{
    let p=ctx.pages()[0];p.setDefaultTimeout(20000);
    await p.goto(url("full-backup.html"));
    await p.evaluate(async()=>{
      const old=Worker.prototype.postMessage;
      let changed=false;
      Worker.prototype.postMessage=function(...args){
        if(!changed){changed=true;localStorage.setItem(PokerProfile.key,"并发更新");}
        return old.apply(this,args);
      };
      try{await FullStorage.exportFile();throw Error("stale export accepted");}
      catch(e){if(!e.message.includes("导出期间"))throw e;}
      finally{Worker.prototype.postMessage=old;}
      if((await indexedDB.databases()).length)throw Error("incomplete file staged");
      const d=FullBackup.empty();
      d.profile={name:"重启继续",avatar:"ace"};
      d.scenarioTraining={...ScenarioState.fresh(),revision:1,favorites:["a"]};
      const file=await FullBackup.encode(d,{platform:"web",appVersion:"V2.4"});
      const plan=await FullStorage.preview(file,"replace");
      FullStorage.commit(plan,k=>k==="scenario"?new Promise(()=>{window.stopped=true;}):null)
        .catch(e=>window.error=e.message);
    });
    await p.waitForFunction(()=>window.stopped||window.error);
    assert.equal(await p.evaluate(()=>window.error),undefined);
    await ctx.close();
    ctx=await open();p=ctx.pages()[0];p.setDefaultTimeout(15000);
    await p.goto(url("training/index.html")).catch(e=>{if(!/interrupted|ABORTED/.test(e.message))throw e;});
    await p.waitForURL("**/full-backup.html");
    await p.locator("#resume").click();
    await p.waitForFunction(()=>document.querySelector("#status")?.textContent.includes("恢复完成"));
    assert.deepEqual(await p.evaluate(async()=>{
      const {data}=await FullStorage.snapshot();
      return [data.profile.name,data.profile.avatar,data.scenarioTraining.favorites,FullStorage.pending()];
    }),["重启继续","ace",["a"],false]);
    const tab=await ctx.newPage();
    await tab.goto(url("profile/index.html"));
    await assert.rejects(p.evaluate(()=>FullStorage.exportFile()),/其他训练营页面/);
    await tab.close();
    console.log("PASS changing source rejects export, browser restart resumes staged restore, concurrent tab denied");
  }finally{await ctx.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
