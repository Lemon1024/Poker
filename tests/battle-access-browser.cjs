// Exercise the actual IndexedDB, navigation and review worker cancellation in an isolated offline profile.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url"),{chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const out=process.env.POKER_REPORT_DIR||".work/v111/access";
const entry=pathToFileURL(path.resolve(process.env.POKER_ENTRY||"index.html"));
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
 const errors=[],report=[];
 try{
  for(const [size,mode] of [[6,"training"],[9,"challenge"]]){
   const c=await browser.newContext({offline:true,viewport:{width:390,height:844},reducedMotion:"reduce"});
   const p=await c.newPage();p.setDefaultTimeout(30000);
   p.on("pageerror",e=>errors.push(e.message));
   const shot=name=>p.screenshot({path:path.join(out,mode+"-"+name+".png"),fullPage:true});
   const go=url=>p.goto(new URL(url,entry).href);
   const click=name=>p.getByRole("button",{name,exact:true}).click();
   await go("profile/index.html");
   assert.equal(await p.locator("a[href*='battle/index.html#history'],a[href*='battle/index.html#mistakes']").count(),0);
   await p.evaluate(()=>{PokerProfile.save("秋水与长天");PokerProfile.saveAvatar("ace");localStorage.setItem("poker-battle-fast-motion","on")});
   await p.reload();await p.locator("#profile-avatar").waitFor();
   await shot("profile");
   await go("battle/index.html#history");
   await p.getByLabel("桌型").selectOption(String(size));await p.getByLabel("对战模式").selectOption(mode);
   await shot("lobby");
   await p.evaluate(()=>{
    window.starts=0;window.stops=0;
    window.Worker=class {postMessage(data){starts++;window.late=()=>this.onmessage({data:{...data,error:"旧结果"}})} terminate(){stops++}};
    BattleBots.decide=(v,p,rngState)=>({rngState,action:{type:v.legal.call?"call":"check"}});
   });
   await click("带入 200");await click("开始发牌");
   const fold=p.locator("[data-testid=battle-fold]:enabled");
   await fold.waitFor();
   const seats=()=>p.evaluate(()=>[...document.querySelectorAll(".battle-seat")].map(x=>[x.querySelector(".battle-seat-name").textContent,x.querySelector("img").src]));
   const original=await seats();
   const dealer=()=>p.locator(".battle-marker-D").evaluate(x=>x.parentElement.dataset.seat);
   const first=await dealer();await shot("table");
   await fold.click();
   await p.locator(".is-settled").waitFor();await shot("settled");
   assert.doesNotMatch(await p.locator(".battle-between-actions").textContent(),/号位|UTG|BTN|\bSB\b|\bBB\b/);
   if(mode==="training"){
    await click("整手复盘");await shot("review");
    await p.getByText("权益估计与假设",{exact:true}).click();
    await p.waitForFunction(()=>starts===1);
    const peer=await c.newPage();await peer.goto(entry.href);
    await peer.evaluate(async()=>{
     const db=await BattleStore.open();
     try{const s=await db.execute(BattleSession.command(await db.read(),"start"));
      new BroadcastChannel("poker-battle-v1").postMessage(s.version);
     }finally{db.close();}
    });
    await p.waitForFunction(()=>stops===1);await p.evaluate(()=>late());await peer.close();
   }else{
    assert.equal(await p.locator(".battle-key-action,[data-testid=battle-settlement]").count(),0);
    assert.equal(await p.evaluate(()=>starts),0);
    await click("下一手");
   }
   await fold.waitFor();
   assert.equal(await p.locator(".battle-review-actions,.estimate,.battle-key-action").count(),0);
   assert.doesNotMatch(await p.locator("body").innerText(),/旧结果|复盘|策略建议/);
   assert.deepEqual(await seats(),original);assert.notEqual(await dealer(),first);
   await shot("rotated");
   report.push({mode,size,first,second:await dealer(),...await p.evaluate(()=>({starts,stops}))});
   await c.close();
  }
  assert.deepEqual(errors,[]);console.log(report);
  fs.writeFileSync(path.join(out,"result.json"),JSON.stringify({report,errors},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
