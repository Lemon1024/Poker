/* Fresh ephemeral profiles only. No connection to an existing browser or device. */
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const assert=require("node:assert/strict"),path=require("node:path"),{pathToFileURL}=require("node:url");
const url=f=>pathToFileURL(path.resolve(__dirname,"..",f)).href;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  try{
    const ctx=await browser.newContext({offline:true,viewport:{width:320,height:640}});
    const page=await ctx.newPage(),errors=[];
    page.on("pageerror",e=>errors.push(String(e)));
    page.setDefaultTimeout(8000);
    await page.goto(url("full-backup.html"));
    await page.waitForFunction(()=>typeof FullStorage!=="undefined");
    console.log("empty, validation, preview, durable rollback");
    await page.evaluate(async()=>{
      const ok=(v,m)=>{if(!v)throw Error(m);};
      const F=FullBackup,A=FullStorage;
      const local=await A.snapshot();
      ok(!(await indexedDB.databases()).length,"preview created database");
      const d=F.empty(),a=BattleSession.initial();
      d.battle.account=a;d.battle.events=[{id:"initial",version:0,at:1,type:"initialGrant",amount:a.wallet}];
      d.scenarioTraining={...ScenarioState.fresh(),favorites:["test-1"]};
      d.profile={name:"恢复测试",avatar:"club"};d.preferences.fast="on";
      d.research.ranges={test:"As Ah"};
      d.preflopTraining.state=TrainingSession.fresh();
      const file=await F.encode(d,{platform:"web",appVersion:"V2.4"});
      const preview=await A.preview(file,"replace");
      ok(!(await indexedDB.databases()).length,"preview modified database");
      for(const stop of ["battle","scenario","models","datasets","local","verified"]){
        let failed=false;
        try{await A.commit(preview,k=>{if(k===stop)throw Error("quota "+k);});}
        catch(e){failed=e.message.includes("quota");if(!failed)throw e;}
        ok(failed&&!(await A.pending())&&await F.hash((await A.snapshot()).data)===await F.hash(local.data),"rollback "+stop);
      }
      await A.commit(preview);
      const once=await A.snapshot();
      await A.commit(await A.preview(file,"merge"));
      ok(await F.hash((await A.snapshot()).data)===await F.hash(once.data),"duplicate");
      const empty=await F.encode(local.data,{platform:"web",appVersion:"V2.4"});
      const stale=await A.preview(empty,"replace");
      localStorage.setItem(PokerProfile.key,"另一人");
      let refused=false;
      try{await A.commit(stale);}catch{refused=true;}
      ok(refused&&!await A.pending(),"stale preview");
      const op=await A.preview(empty,"replace");
      A.commit(op,k=>k==="scenario"?new Promise(()=>{window.cut=true;}):null).catch(e=>window.failure=e.message);
    }).catch(e=>{if(!/context was destroyed|page, context or browser has been closed/i.test(e.message))throw e;});
    await page.waitForFunction(()=>window.cut||window.failure);
    assert.equal(await page.evaluate(()=>window.failure),undefined);
    await page.close();
    const next=await ctx.newPage();next.setDefaultTimeout(8000);
    await next.goto(url("index.html")).catch(e=>{if(!/interrupted|ABORTED/.test(e.message))throw e;});
    await next.waitForURL("**/full-backup.html");
    await next.locator("#rollback").click();
    await next.waitForFunction(()=>document.querySelector("#status").textContent.includes("已回滚"));
    assert.equal(await next.evaluate(()=>localStorage.getItem(PokerProfile.key)),"另一人");
    const [download]=await Promise.all([next.waitForEvent("download"),next.locator("#export").click()]);
    const f=await download.path();
    await next.locator("#file").setInputFiles(f);
    await next.locator("#apply").waitFor();
    assert(await next.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await next.locator("#apply").click();
    await next.waitForFunction(()=>document.querySelector("#status").textContent.includes("恢复完成"));
    assert.deepEqual(errors,[]);
    console.log("PASS 320px file:, 6 injected faults, idempotence, interrupted restore, navigation guard, rollback, real download and import");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
