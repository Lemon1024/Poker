// Captures a legal three-player showdown through the integrated table and ledger.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT || "playwright");
const root=path.resolve(__dirname,"..");
const directory=process.env.POKER_REPORT_DIR || path.join(root,".work","battle-settlement");
const build=path.dirname(process.env.POKER_ENTRY || path.join(root,"index.html"));
fs.mkdirSync(directory,{recursive:true});
const scratch=path.join(root,".work");
fs.mkdirSync(scratch,{recursive:true});
process.env.TEMP=process.env.TMP=process.env.TMPDIR=scratch;

async function run() {
  const browser=await chromium.launch({headless:true,channel:process.env.POKER_BROWSER?undefined:"chrome",
    executablePath:process.env.POKER_BROWSER,args:["--disable-breakpad","--disable-crash-reporter"]});
  const report={browser:browser.version(),errors:[],external:[]};
  try {
    const context=await browser.newContext({viewport:{width:390,height:844},offline:true});
    const page=await context.newPage();
    page.on("pageerror",error=>report.errors.push(error.message));
    page.on("console",message=>{if(message.type()==="error") report.errors.push(message.text());});
    page.on("request",request=>{if(/^(https?|wss?):/.test(request.url())) report.external.push(request.url());});
    const control=id=>page.getByTestId(id);
    const button=name=>page.getByRole("button",{name,exact:true});
    const shot=name=>page.screenshot({path:path.join(directory,name+".png")});
    await page.goto(pathToFileURL(path.join(build,"battle","index.html")).href);
    await page.getByLabel("对战模式").selectOption("training");
    await button("带入 200").click();
    await button("开始发牌").waitFor();
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open("river-notes.battle");
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result;
        const tx=db.transaction("account","readwrite");
        const accounts=tx.objectStore("account");
        const get=accounts.get("active");
        get.onsuccess=()=>{
          const state=get.result;
          state.session.stacks=[200,50,120,1,1,1];
          BattleSession.check(state);
          accounts.put(state,"active");
        };
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onabort=()=>{db.close();reject(tx.error);};
      };
    }));
    await page.reload();
    await button("继续对局").click();
    // The opponents' decisions are fixed in this isolated, legal scenario. The
    // engine, UI, session, and database still use their real production entry points.
    await page.evaluate(()=>{
      BattleBots.decide=(view,_profile,rngState)=>({rngState,action:{type:view.actor>=3?"fold":view.legal.call?"call":"check"}});
      window.reviewWorkers=0;
      window.Worker=class extends Worker { constructor(...params) { super(...params); window.reviewWorkers++; } };
      window.presentation=[];
      new MutationObserver(records=>{
        for(const record of records) for(const node of record.addedNodes) {
          if(!(node instanceof HTMLElement) || !node.dataset.motionStep) continue;
          window.presentation.push(node.dataset.motionStep);
          const chip = node.dataset.motionStep==="all-in" && [...node.querySelectorAll(".battle-motion-chip")]
            .find(token=>token.textContent==="200");
          const flight=chip && chip.getAnimations()[0];
          if (flight) {
            const originalTime=flight.currentTime;
            flight.currentTime=flight.effect.getComputedTiming().endTime;
            const center=element=>{
              const {x,y,width,height}=element.getBoundingClientRect();
              return [x+width/2,y+height/2];
            };
            const [x,y]=center(chip);
            const [betX,betY]=center(document.querySelector('[data-motion="bet:0"]'));
            window.heroBetLandingError=Math.hypot(x-betX,y-betY);
            flight.currentTime=originalTime;
          }
          if (node.dataset.motionStep==="award" && window.presentation.filter(step=>step==="award").length===2) {
            Object.defineProperty(document,"hidden",{configurable:true,value:true});
            document.dispatchEvent(new Event("visibilitychange"));
            window.backgroundSnapped=!document.querySelector(".battle-motion-layer");
            delete document.hidden;
            document.dispatchEvent(new Event("visibilitychange"));
          }
        }
      }).observe(document.querySelector("#battle-app"),{childList:true,subtree:true});
    });
    await button("开始发牌").click();
    await control("battle-raise").click();
    await shot("side-pot-1-sizes");
    await control("battle-raise-range").fill("200");
    assert.equal(await control("battle-raise-input").inputValue(),"200");
    assert.equal(await control("battle-confirm-action").isVisible(),false);
    await control("battle-raise").click();
    await control("battle-confirm-action").waitFor();
    assert.match(await page.locator(".battle-action-dialog").innerText(),/本次投入 200，本街累计到 200，剩余 0/);
    await shot("side-pot-2-confirm");
    await control("battle-confirm-action").click();
    await page.locator('[data-motion-step="all-in"]').first().waitFor();
    await shot("side-pot-3-all-in");
    await page.waitForFunction(()=>window.presentation.includes("award"));
    if (await page.locator('[data-motion-step="award"]').isVisible()) await shot("side-pot-4-award");
    await control("battle-settlement").waitFor();
    const visible=page.locator(".battle-result");
    assert.equal(await page.locator(".battle-table-stage").isVisible(),true);
    assert.equal(await page.locator(".battle-pot-amount").textContent(),"290");
    assert.equal(await page.locator(".battle-card-row-board [role=img]").count(),5);
    assert.equal(await page.locator(".battle-result h2:focus").count(),0);
    assert.ok(await page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      return rect(".battle-table-stage").bottom<=rect(".battle-result").top &&
        rect(".battle-result").bottom<=rect(".battle-table-footer").top &&
        getComputedStyle(document.querySelector(".battle-settlement-dock")).position==="fixed" &&
        rect(".battle-settlement-actions").bottom<=innerHeight &&
        rect(".battle-settlement-actions").top>=rect(".battle-hero-seat").bottom &&
        rect(".battle-current-review").top>=rect(".battle-table-footer").top;
    }));
    assert.match(await visible.innerText(),/本手 (?:[+−][\d,]+ 筹码)|本手净额 0 筹码/);
    assert.deepEqual(await page.locator(".battle-settlement-actions").getByRole("button").allTextContents(),["下一手","退桌"]);
    assert.equal(await page.getByText(/主池 150/).isVisible(),false);
    assert.equal(await button("下一手").isVisible(),true);
    await shot("side-pot-5-settlement");
    await page.getByText("本手明细",{exact:true}).click();
    const recap=await page.locator(".battle-between-actions details[open] .recap").innerText();
    assert.match(recap,/主池 150/);
    assert.match(recap,/边池 1 140/);
    assert.match(recap,/收回未跟注筹码 80/);
    assert.match(recap,/本手净输赢/);
    assert.match(recap,/获池/);
    await shot("side-pot-6-settlement-details");
    const before=await details(page);
    assert.equal(before.handPot,0);
    assert.deepEqual(before.pots,[150,140]);
    assert.deepEqual(before.refunds,[{seat:0,amount:80}]);
    const events=await page.evaluate(()=>window.presentation);
    report.heroBetLandingError=await page.evaluate(()=>window.heroBetLandingError);
    assert.ok(report.heroBetLandingError<1,"the hero's animated chips land at the displayed wager anchor");
    for (const kind of ["deal","fold","all-in","refund","collect","flop","turn","river","award"]) assert.ok(events.includes(kind),kind);
    assert.equal(await page.evaluate(()=>window.backgroundSnapped),true);
    await page.getByText("本手明细",{exact:true}).click();
    await button("整手复盘").click();
    const focus=page.locator(".battle-review-focus");
    assert.equal(await focus.count(),1);
    assert.match(await focus.innerText(),/加注至 200（本次再投入 200）/);
    assert.match(await focus.innerText(),/不足以判定最优动作/);
    assert.equal(await page.evaluate(()=>window.reviewWorkers),0);
    assert.equal(await page.locator(".battle-review-details[open]").count(),0);
    assert.ok((await focus.boundingBox()).y < 500);
    const recovery={};
    for (const [width,height] of [[320,568],[390,844],[1366,768]]) {
      await page.setViewportSize({width,height});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await shot(`review-${width}x${height}`);
      recovery[width]=await focus.boundingBox();
      assert.ok(recovery[width].y<height);
    }
    await page.setViewportSize({width:390,height:844});
    await button("展开当时局面").click();
    assert.match(await page.locator(".battle-decision-moment").innerText(),/此前已投入 0 · 本次投入 200 · 跟注价格 2/);
    assert.match(await page.locator(".battle-decision-moment").innerText(),/当时未发公共牌/);
    const estimate=page.getByText("权益估计与假设",{exact:true});
    await estimate.click();
    await page.getByText(/联合抽样/).waitFor();
    assert.equal(await page.evaluate(()=>window.reviewWorkers),1);
    await shot("review-390x844-evidence");
    await estimate.click();
    await page.locator(".estimate").waitFor({state:"detached"});
    await button("返回牌桌").click();
    await page.reload();
    await button("继续对局").click();
    assert.deepEqual(await details(page),before);
    assert.equal(await page.locator(".battle-motion-layer").count(),0);
    assert.deepEqual(report.errors,[]);
    assert.deepEqual(report.external,[]);
    Object.assign(report,{status:"passed",...before,events,review:{focusBounds:recovery,workerStarts:1},
      simulatedVisibilityChange:"snapped without duplicate payment"});
  } catch (error) {
    report.status="failed";
    report.failure=error.stack;
    throw error;
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(directory,"battle-settlement-browser.json"),JSON.stringify(report,null,2)+"\n");
    console.log(report);
  }
}

async function details(page) {
  return page.evaluate(async()=>{
    const db=await BattleStore.open();
    try {
      const state=await db.read();
      const record=await db.hand(state.lastHandId);
      return {version:state.version,handPot:state.session.hand.pot,wallet:state.wallet,stack:state.session.stacks[0],
        net:record.net,pots:record.pots.map(pot=>pot.amount),refunds:record.refunds};
    } finally {db.close();}
  });
}
run().catch(error=>{console.error(error);process.exitCode=1;});
