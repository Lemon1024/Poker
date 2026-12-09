// Offline upgrade, private Edge profile. POKER_FROM_V11=1 uses v11-3 as the source.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const root=path.resolve(__dirname,".."),out=process.env.POKER_REPORT_DIR||path.join(root,"reports/v11/upgrade");
fs.mkdirSync(out,{recursive:true});
const from111=process.env.POKER_FROM_V111==="1";
const from11=from111||process.env.POKER_FROM_V11==="1";
const baseline=from111?require("../reports/desktop-scenario-v12-5.json"):from11?require("../reports/desktop-scenario-v11-3.json"):require("../reports/desktop-scenario-v10-3.json");
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
const phase=process.argv[2]||"both";
assert.ok(["prepare","verify","both"].includes(phase));
const receipt=path.join(out,"v10.json");
const id=phase==="verify"?JSON.parse(fs.readFileSync(receipt)).id:crypto.randomUUID();
assert.match(id,/^[0-9a-f-]{36}$/);
const scratch=path.join(root,".work","v11-upgrade-"+id),site=path.join(scratch,"site");
const report={id,source:baseline.artifact,v10sha:baseline.sha256,errors:[],network:[],offline:true};
const url=f=>new URL(f,pathToFileURL(path.join(site,"index.html"))).href;
const save=(name,obj)=>fs.writeFileSync(path.join(out,name+".json"),JSON.stringify(obj,null,2)+"\n");
const extract=zip=>execFileSync("tar.exe",["-xf",zip,"-C",site],{windowsHide:true});
async function check(version) {
  const ctx=await chromium.launchPersistentContext(path.join(scratch,"profile"),{
    executablePath:process.env.POKER_BROWSER,offline:true,headless:true,reducedMotion:"reduce",viewport:{width:390,height:844}});
  const page=ctx.pages()[0]||await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror",e=>report.errors.push(String(e)));
  page.on("request",r=>{if(/^https?:/.test(r.url()))report.network.push(r.url());});
  const go=f=>page.goto(url(f));
  const click=s=>page.locator(s).first().click();
  const shot=name=>page.screenshot({path:path.join(out,version+"-"+name+".png")});
  try {
    report.browser=ctx.browser().version();
    await go("index.html");
    if(version==="v10"){
      assert.equal(await page.evaluate(()=>PokerProfile.save("升级验收")),"升级验收");
      await go("preflop/index.html");
      if(from11){
        await page.addScriptTag({url:url("preflop/strategy-data.js")});
        if(!await page.evaluate(()=>typeof PokerProfile!=="undefined")) await page.addScriptTag({url:url("web/player-profile.js")});
        await page.evaluate(()=>PokerProfile.saveAvatar("ace"));
      }
      await page.evaluate(data=>PreflopStrategyData.createRepository().save(data).then(()=>true),require("./play-learn-fixtures.cjs").dataset());
      await go("training/index.html");
      await click("#training-quick-start");await click("#training-actions [data-move]");
      await page.locator("#training-feedback").waitFor();
      await go("training/scenario.html#map");
      for(const s of ["[data-family=SRP-BTN-BB]","[data-street=flop]","#start:enabled","[data-move]","#favorite"])await click(s);
      await page.waitForFunction(async()=> (await ScenarioState.read()).favorites.length===1);
      await shot("favorite");
      await go("equity.html");await click("#save:enabled");
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem("river-notes.history.v1"))?.length>0);
      await go("strategy/index.html");
      await page.evaluate(()=>{document.querySelector("#gto-run").click();document.querySelector("#gto-pause").click();});
      await page.waitForFunction(()=>!!localStorage.getItem("river-notes.strategy.checkpoint.v1"));
      await shot("checkpoint");
      await go("index.html");
      await page.evaluate(async()=>{
        const db=await BattleStore.open();
        try {
          const send=async(type,payload={})=>db.execute(BattleSession.command(await db.read(),type,payload));
          await send("enter",{roomId:1,size:9,mode:"training"});
          let state=await send("start");
          while(!state.session.hand.finished)state=state.session.hand.actor===0 ?
            await send("act",{action:{type:"fold"}}):await send("bot");
          await send("start");
        } finally {db.close();}
      });
      await page.reload();
    }
    await page.locator("#home-session").waitFor();
    await page.addScriptTag({url:url("preflop/strategy-data.js")});
    const data=await page.evaluate(async()=>{
      const db=await BattleStore.open();
      try{return {name:PokerProfile.read().name,account:await db.read(),history:await db.history(5),
        training:TrainingSession.read(),scenario:await ScenarioState.read(),
        equity:JSON.parse(localStorage.getItem("river-notes.history.v1")),
        checkpoint:JSON.parse(localStorage.getItem("river-notes.strategy.checkpoint.v1")),
        imports:await PreflopStrategyData.createRepository().list()};}
      finally {db.close();}
    });
    assert.equal(data.name,"升级验收");
    assert.ok(data.account.session.hand&&!data.account.session.hand.finished&&data.history.length===1);
    assert.ok(data.training.events.length&&data.scenario.events.length&&data.scenario.favorites.length);
    assert.ok(data.equity.length&&data.checkpoint.checkpoint.signature&&data.imports.length);
    report[version]={hashes:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,hash(JSON.stringify(v))])),
      wallet:data.account.wallet,hand:data.account.session.hand.id,settled:data.history.length,
      answers:data.training.events.length,scenarioAnswers:data.scenario.events.length,favorites:data.scenario.favorites.length,
      equities:data.equity.length,iterations:data.checkpoint.checkpoint.iterations,imports:data.imports.length};
    await shot("home");
    if(version==="v11"){
      assert.deepEqual(report.v11,report.v10);
      const hero=await page.evaluate(()=>{
        const image=document.querySelector(".home-account img");
        return {path:new URL(image.src).pathname.split("/").pop(),loaded:image.naturalWidth>0,
          saved:localStorage.getItem("river-notes.player-avatar.v1"),api:typeof PokerProfile.readAvatar==="function",
          names:BattleConfig.rooms.slice(-2).map(r=>r.name)};
      });
      assert.deepEqual(hero,{path:from11?"ace.webp":"hero.webp",loaded:true,saved:from11?"ace":null,api:true,names:["精英场","大师场"]});
      report.restoredHero=hero;
      await go("preflop/index.html#datasetId=legacy&size=9&mode=vsOpen&hero=BB&opponent=BTN&hand=AKs");
      await page.locator("#legacy-note").waitFor();
      assert.equal(await page.locator(".preflop-cell").count(),169);
      await shot("legacy");
      if(from111){
        for(const [link,feedback] of [["resume","#feedback"],["other","#training-feedback"]]){
          await go("training/index.html");
          await page.waitForSelector("#training-other");
          await shot("hub");
          await click("#training-"+link);await page.waitForSelector(feedback);
        }
        await go("training/index.html");await page.waitForSelector("#training-resume");
        assert.deepEqual(await page.evaluate(async()=>[TrainingSession.read(),await ScenarioState.read()]),[data.training,data.scenario]);
        await go("strategy/index.html");
        await page.waitForSelector("#gto-resume");
        await click("#gto-resume");
        await page.waitForFunction(()=>document.querySelector("#gto-badge").textContent==="已达标",null,{timeout:90000});
        report.restoredRoundsAndCheckpoint=true;
      }
    }
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.network,[]);
  }catch(error){await shot("failure").catch(()=>{});throw error;}
  finally{await ctx.close();}
}
(async()=>{
  if(phase!=="verify"){
    fs.mkdirSync(site,{recursive:true});
    const zip=path.join(root,"dist",baseline.artifact);
    assert.equal(hash(fs.readFileSync(zip)),baseline.sha256);
    extract(zip);
    for(const [name,digest] of Object.entries(baseline.assets))assert.equal(hash(fs.readFileSync(path.join(site,name))),digest,name);
    await check("v10");save("v10",report);
    console.log("v10 persisted",report.v10);
  } else report.v10=JSON.parse(fs.readFileSync(receipt)).v10;
  if(phase!=="prepare"){
    if(process.argv[3]){
      const zip=path.resolve(process.argv[3]);
      report.target={artifact:path.basename(zip),sha256:hash(fs.readFileSync(zip))};
      extract(zip);
    }else{
      report.target="working tree";
      for(const name of ["index.html","equity.html","battle","web","training","data","assets","profile","strategy","preflop"])
        fs.cpSync(path.join(root,name),path.join(site,name),{recursive:true});
    }
    await check("v11");
    if(from11){
        report.baseline=report.v10;report.current=report.v11;report.sourceHash=report.v10sha;
        delete report.v10;delete report.v11;delete report.v10sha;
      }
      report.status="passed";save("upgrade",report);
    console.log("8 data groups unchanged, avatar and legacy route passed");
  }
})().catch(error=>{report.failure=error.stack;save("failure-"+phase,report);console.error(error);process.exitCode=1;});
