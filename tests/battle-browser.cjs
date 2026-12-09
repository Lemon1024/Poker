// POKER_ENTRY may point to an extracted desktop build. Run with Playwright and Chrome installed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {fileURLToPath,pathToFileURL} = require("node:url");
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const root = path.resolve(__dirname,"..");
const entry = pathToFileURL(process.env.POKER_ENTRY || path.join(root,"index.html")).href;
const output = process.env.POKER_REPORT_DIR || path.join(root,".work","battle-browser");
fs.mkdirSync(output,{recursive:true});
process.env.TEMP=process.env.TMP=process.env.TMPDIR=output;
const report = {tables:[],errors:[],external:[],timingsMs:{}};
let browser;
async function verifyCoalescedRefresh() {
  const context = await browser.newContext({offline:true});
  try {
    const page = await context.newPage();
    await page.setContent('<button id="lobby-nav"></button><button id="history-nav"></button><p id="notice"></p><div id="battle-app"></div>');
    // A same-version refresh must not fetch historical records in the lobby.
    await page.evaluate(() => {
      const control = window.refreshFixture = {reads:0,next:{version:0,wallet:200,net:0,hands:0,session:null,stats:[]}};
      window.BattleConfig = {rooms:[]};
      window.BattleOpponents = {};
      window.BattleStore = {open:async()=>({
        read:async()=>{control.reads++;return {...control.next};},
        hand:()=>new Promise(resolve=>{control.release=resolve;})
      })};
    });
    await page.addScriptTag({path:fileURLToPath(new URL("web/player-profile.js",entry))});
    await page.addScriptTag({path:fileURLToPath(new URL("battle/review.js",entry))});
    await page.addScriptTag({path:fileURLToPath(new URL("battle/session.js",entry))});
    await page.addScriptTag({path:fileURLToPath(new URL("battle/audio.js",entry))});
    await page.addScriptTag({path:fileURLToPath(new URL("battle/ui.js",entry))});
    await page.locator(".battle-wallet").waitFor();
    await page.evaluate(()=>{
      refreshFixture.next={version:1,wallet:147,net:-53,hands:1,session:null,lastHandId:"settled",stats:[]};
      window.dispatchEvent(new Event("focus"));
    });
    await page.waitForFunction(()=>refreshFixture.reads===2);
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await page.waitForFunction(()=>refreshFixture.reads===3);
    assert.equal(await page.locator(".battle-wallet strong").innerText(),"147");
    assert.equal(await page.evaluate(()=>!!refreshFixture.release),false);
    assert.equal(await page.locator("#battle-app > .recap").count(),0);
    report.coalescedRefresh="passed";
  } finally { await context.close(); }
}

async function run() {
  browser = await chromium.launch({channel:"chrome",headless:true,executablePath:process.env.POKER_BROWSER,
    args:["--disable-breakpad","--disable-crash-reporter"]});
  report.browser=browser.version();
  for(const [size,mode,width] of [[6,"training",1200],[9,"challenge",320]]) {
    const context=await browser.newContext({viewport:{width,height:840},offline:true});
    const page=await context.newPage();page.setDefaultTimeout(13000);
    page.on("pageerror",e=>report.errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")report.errors.push(m.text());});
    page.on("request",r=>{if(/^(https?|wss?):/.test(r.url()))report.external.push(r.url());});
    const btn=name=>page.getByRole("button",{name,exact:true});
    const fold=page.locator('[data-testid="battle-fold"]:enabled');
    const menu=page.getByTestId("battle-menu");
    const finishFold=async()=>{
      await fold.click();
      const confirm=page.getByTestId("battle-confirm-action");
      if (await confirm.isVisible()) await confirm.click();
    };
    const snapshot=()=>page.evaluate(async()=>{const db=await BattleStore.open();try{return await db.read();}finally{db.close();}});
    await page.goto(entry);await page.locator("#entry-play").click();
    const join=btn("带入 200");await join.waitFor();
    assert.equal(await page.locator(".room-row").count(),6);
    assert.equal(await page.locator(".room-row input:disabled").count(),5);
    await page.getByLabel("桌型").selectOption(String(size));await page.getByLabel("对战模式").selectOption(mode);
    await page.screenshot({path:path.join(output,"lobby-"+size+".png"),fullPage:true});
    await join.click();await btn("开始发牌").waitFor();
    assert.equal((await snapshot()).wallet,0);
    await btn("开始发牌").click();await fold.waitFor();
    const first=await snapshot();
    assert.equal(first.session.hand.actor,0);
    assert.equal(await page.getByTestId("battle-seat").count(),size);
    assert.equal(await page.locator(".estimate").count(),0);
    assert.equal(await page.locator("#history-nav").count(),0);
    await menu.click();
    if(mode==="training") await page.getByText("查看本桌机器人倾向").waitFor();
    else assert.doesNotMatch(await page.locator("body").innerText(),/紧凶型|保守型|松凶型|跟注偏多型|过度激进型|胜率|推荐动作/);
    await btn("关闭").click();
    const raise=page.getByTestId("battle-raise");
    if (await raise.isEnabled()) {
      await raise.dblclick();
      await page.getByTestId("battle-raise-editor").waitFor();
      assert.deepEqual(await snapshot(),first);
      const cancel=page.getByTestId("battle-cancel-action");
      if (await cancel.isVisible()) await cancel.click();
      assert.ok(await page.locator(".battle-raise-presets button").count()>0);
      const range=page.getByTestId("battle-raise-range");
      const input=page.getByTestId("battle-raise-input");
      await range.waitFor();
      const draft=await input.inputValue();
      await page.getByTestId("battle-raise-close").click();
      await raise.click();
      assert.equal(await input.inputValue(),draft);
      assert.equal(await range.inputValue(),draft);
      assert.equal(await page.locator(".battle-raise-limits,.battle-step").count(),0);
      await page.getByTestId("battle-raise-close").click();
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(output,"table-"+size+".png"),fullPage:true});
    await page.reload();await btn("继续对局").click();await fold.waitFor();
    assert.deepEqual(await snapshot(),first);
    const begin=performance.now();
    // Only the first read of the completed record misses. Let the real transaction settle.
    await page.evaluate(()=>{
      window.keptStage=document.querySelector(".battle-table-stage");
      const get=IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get=function(key){
        if(this.name==="hands" && this.transaction.mode==="readonly"){
          IDBObjectStore.prototype.get=get;
          return get.call(this,"__absent_test_record__");
        }
        return get.call(this,key);
      };
    });
    await finishFold();
    await btn("重新读取").waitFor();
    const pending=await snapshot();
    assert.equal(pending.hands,1);
    assert.equal(await btn("下一手").count(),0);
    assert.equal(await page.locator(".battle-table-stage").isVisible(),true);
    await btn("重新读取").click();
    await btn("下一手").waitFor();
    assert.deepEqual(await snapshot(),pending);
    assert.ok(await page.evaluate(()=>window.keptStage===document.querySelector(".battle-table-stage")));
    const publicSeats=await page.evaluate(()=>[...document.querySelectorAll(".battle-seat-cards:not([data-seat='0']).has-open-cards")].map(n=>Number(n.dataset.seat)));
    const revealed=await page.evaluate(async()=>{const db=await BattleStore.open();try{
      return (await db.hand((await db.read()).lastHandId)).shown.map(item=>item.seat).filter(i=>i!==0);
    }finally{db.close();}});
    assert.deepEqual(publicSeats.sort(),revealed.sort());
    await page.screenshot({path:path.join(output,"settled-fold-"+size+".png"),fullPage:true});
    report.timingsMs["foldToSettlement"+size]=Math.round(performance.now()-begin);
    const settled=await snapshot();
    assert.equal(settled.hands,1);assert.equal(settled.session.hand.finished,true);
    if(mode==="training"){
    const reviewStart=performance.now();
    await btn("整手复盘").click();
    assert.equal(await page.locator(".estimate").count(),0);
    await page.getByText("权益估计与假设",{exact:true}).click();
    await page.getByText(/联合抽样/).waitFor();
    await page.getByText("权益估计与假设",{exact:true}).click();
    report.timingsMs["reviewWorkerAndPaint"+size]=Math.round(performance.now()-reviewStart);
    const historyRecord=()=>page.evaluate(async id=>{const db=await BattleStore.open();try{return await db.hand(id);}finally{db.close();}},settled.lastHandId);
    const original=await historyRecord();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(output,"review-"+size+".png"),fullPage:true});
    assert.equal(await btn("加入复练本").count(),0);
    await page.evaluate(()=>PokerProfile.saveAvatar("moon"));
    await btn("从本手起点重打").click();
    await page.waitForFunction(()=>document.querySelector(".battle-hero-seat img")?.src.endsWith("/moon.webp"));
    await finishFold();
    await page.getByText(/教学手净额/).waitFor();await btn("结束练习并返回复盘").click();
    assert.deepEqual(await snapshot(),settled);
    assert.deepEqual(await historyRecord(),original);
    await btn("返回牌桌").click();
    }else{
      assert.doesNotMatch(await page.locator("#battle-app").innerText(),/复盘|复练|重打|关键决策|启发式|教学范围/);
    }
    for(const hash of ["history","mistakes","review"]) {
      await page.evaluate(h=>location.hash=h,hash);
      await btn("继续对局").waitFor();
      assert.doesNotMatch(await page.locator("#battle-app").innerText(),/复盘|复练|本手结算|对战统计|整手/);
      await btn("继续对局").click();
      await btn("下一手").waitFor();
      assert.equal(await btn("整手复盘").count(),Number(mode==="training"));
    }
    await page.evaluate(()=>window.staleReview=document.querySelector("[data-testid=battle-settlement]"));
    await btn("下一手").click();
    await fold.waitFor();
    await page.evaluate(()=>window.staleReview?.click());
    assert.equal(await page.locator(".battle-review-actions").count(),0);
    await menu.click();await btn("本手结束后退桌").click();
    await fold.waitFor();await finishFold();
    await page.locator(".battle-wallet").waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll(".battle-enter")].some(b=>!b.disabled));
    const left=await snapshot();assert.equal(left.session,null);assert.equal(left.hands,2);
    assert.equal(left.wallet,left.grants+left.net);
    await page.reload();await page.locator(".rooms").waitFor();assert.deepEqual(await snapshot(),left);
    report.tables.push({size,mode,width,hands:left.hands,wallet:left.wallet,net:left.net});
    if (size===9) {
      await page.evaluate(async()=>{
        const db=await BattleStore.open();
        try {
          let s=await db.read();
          async function send(type,payload) {s=await db.execute(BattleSession.command(s,type,payload));}
          await send("enter",{roomId:1,size:9,mode:"challenge"});
          for(let i=0;i<24;i++) {
            await send("start");
            while(!s.session.hand.finished) {
              if(s.session.hand.actor===0) await send("act",{action:{type:"fold"}});
              else await send("bot");
            }
          }
          await send("leave");
        } finally {db.close();}
      });
      await page.reload();await page.locator(".battle-wallet").waitFor();
      assert.equal(await btn("牌局记录").count(),0);
      const count=await page.evaluate(async()=>{const db=await BattleStore.open();try{
        const a=await db.history(20),b=await db.history(20,a.at(-1).version);
        return new Set(a.concat(b).map(r=>r.id)).size;
      }finally{db.close();}});
      assert.equal(count,26);report.internalRecords=count;
    }
    await context.close();
  }
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
  await verifyCoalescedRefresh();
}
run().then(()=>{report.status="passed";}).catch(e=>{report.status="failed";report.error=e.stack;process.exitCode=1;})
  .finally(async()=>{if(browser)await browser.close();fs.writeFileSync(path.join(output,"battle-browser.json"),JSON.stringify(report,null,2)+"\n");console.log(report);});
