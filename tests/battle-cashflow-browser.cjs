// Exercise consecutive hands and between-hand transactions through the shipped UI.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");

const root = path.resolve(__dirname,"..");
const build = path.dirname(process.env.POKER_ENTRY || path.join(root,"index.html"));
const output = process.env.POKER_REPORT_DIR || path.join(root,".work","battle-cashflow");
fs.mkdirSync(output,{recursive:true});
process.env.TEMP = process.env.TMP = process.env.TMPDIR = output;

async function fundIsolatedAccount(page) {
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const open = indexedDB.open("river-notes.battle");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(["account","events"],"readwrite");
      const accounts = tx.objectStore("account");
      const events = tx.objectStore("events");
      const fresh = accounts.get("active");
      fresh.onsuccess = () => {
        const state = fresh.result;
        if (state.version !== 0 || state.session || state.wallet !== 200) {
          tx.abort();
          return;
        }
        state.grants = state.wallet = 217;
        state.eligibleRooms = BattleSession.eligibility(state.wallet);
        BattleSession.check(state);
        accounts.put(state,"active");
        const grant = events.get("initial");
        grant.onsuccess = () => events.put({...grant.result,amount:217});
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error || Error("Fixture requires a new disposable account")); };
    };
  }));
  await page.reload();
  await page.getByLabel("桌型").waitFor();
  // Fixed deal seed and a passive opponent policy make both tested losses exact.
  await page.evaluate(()=>{
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = values => {
      if (values instanceof Uint32Array && values.length === 3) {
        values.set([34,0,124]);
        return values;
      }
      return random(values);
    };
    BattleBots.decide = (view,_profile,rngState) => ({
      rngState,action:{type:view.legal.check?"check":"call"}
    });
  });
}

async function snapshot(page) {
  return page.evaluate(async()=>{
    const db = await BattleStore.open();
    try {
      const state = await db.read();
      const hands = await db.history();
      return {state,hands};
    } finally {
      db.close();
    }
  });
}

async function readLedger(page) {
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const open = indexedDB.open("river-notes.battle");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("events","readonly");
      const read = tx.objectStore("events").getAll();
      tx.oncomplete = () => {
        db.close();
        resolve(read.result.sort((a,b)=>a.version-b.version));
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}

async function verifyTable(browser,size,mode,report) {
  const context = await browser.newContext({viewport:{width:390,height:844},offline:true});
  try {
    const page = await context.newPage();
    page.on("pageerror",error=>report.errors.push(error.message));
    page.on("console",message=>{ if (message.type() === "error") report.errors.push(message.text()); });
    page.on("request",request=>{ if (/^(https?|wss?):/.test(request.url())) report.external.push(request.url()); });
    const button = name => page.getByRole("button",{name,exact:true});
    const control = id => page.getByTestId(id);
    const capture = name => page.screenshot({path:path.join(output,`cashflow-${size}-${name}.png`)});

    await page.goto(pathToFileURL(path.join(build,"battle","index.html")).href);
    await page.getByLabel("桌型").waitFor();
    await fundIsolatedAccount(page);
    await page.getByLabel("桌型").selectOption(String(size));
    await page.getByLabel("对战模式").selectOption(mode);
    await button("带入 200").click();
    await button("开始发牌").click();
    await button("跟注 2").waitFor();
    await capture("1-preflop-call");
    await button("跟注 2").click();
    await page.locator('[data-testid="battle-board"] [role="img"]').first().waitFor();
    await page.locator('[data-testid="battle-fold"]:enabled').click();
    await button("继续弃牌").waitFor();
    await capture("2-flop-fold");
    await button("继续弃牌").click();
    await page.locator('[data-motion-step="fold"]').waitFor({state:"attached"});
    const folded = (await snapshot(page)).state.session.hand;
    assert.equal(folded.history.filter(({seat,type})=>seat===0&&type==="fold").length,1);
    await capture("2b-fold-motion");
    await control("battle-skip-motion").click();
    await control("battle-skip-motion").waitFor({state:"hidden"});
    await button("下一手").waitFor();
    const first = await snapshot(page);
    assert.deepEqual([first.state.wallet,first.state.session.stacks[0],first.state.hands],[17,198,1]);
    assert.deepEqual(first.hands[0].decisions.map(({action})=>action.type),["call","fold"]);
    const actionsAtSettlement = first.hands[0].history;
    assert.ok(actionsAtSettlement.length > folded.history.length);
    assert.deepEqual(actionsAtSettlement.slice(0,folded.history.length),folded.history);

    if(mode==="training"){
    await button("整手复盘").click();
    await page.getByRole("heading",{name:"整手复盘",exact:true}).waitFor();
    await button("返回牌桌").click();
    }else assert.equal(await button("整手复盘").count(),0);
    await button("补码 2").waitFor();
    await capture("3-settled-top-up");
    await button("补码 2").click();
    await button("补码 2").waitFor({state:"hidden"});
    const topped = await snapshot(page);
    assert.deepEqual([topped.state.wallet,topped.state.session.stacks[0],topped.state.hands],[15,200,1]);
    assert.equal(topped.state.session.id,first.state.session.id);
    assert.deepEqual(topped.hands,first.hands);
    await control("battle-menu").click();
    assert.equal(await button("补码 2").count(),0);
    await button("关闭").click();

    await button("下一手").click();
    await control("battle-raise").click();
    await control("battle-all-in").click();
    await control("battle-confirm-action").click();
    await button("同桌重新买入 15").waitFor();
    const lost = await snapshot(page);
    assert.deepEqual([lost.state.wallet,lost.state.session.stacks[0],lost.state.hands,lost.state.net],[15,0,2,-202]);
    assert.deepEqual(lost.hands.map(hand=>hand.net),[-200,-2]);
    await capture("4-rebuy-available");
    await button("同桌重新买入 15").click();
    await button("下一手").waitFor();
    const reentered = await snapshot(page);
    assert.deepEqual([reentered.state.wallet,reentered.state.session.stacks[0],reentered.state.hands],[0,15,2]);
    assert.equal(reentered.state.session.id,first.state.session.id);
    assert.equal(reentered.state.session.number,2);
    assert.deepEqual(reentered.hands,lost.hands);

    await control("battle-menu").click();
    await button("退桌并返还筹码").click();
    await page.getByLabel("桌型").waitFor();
    const left = await snapshot(page);
    assert.deepEqual([left.state.wallet,left.state.session,left.state.grants+left.state.net],[15,null,15]);
    assert.deepEqual(left.hands,lost.hands);
    await page.reload();
    await page.getByLabel("桌型").waitFor();
    assert.deepEqual(await snapshot(page),left);
    const ledger = await readLedger(page);
    const settlement = ledger.filter(({type})=>type==="settled");
    assert.deepEqual(settlement.map(({handId})=>handId),[...left.hands].reverse().map(({id})=>id));
    const firstActions = ledger.filter(({type,handId})=>type==="action"&&handId===first.hands[0].id);
    assert.deepEqual(firstActions.map(({handVersion})=>handVersion),firstActions.map((_action,index)=>index+1));
    const events = ledger.filter(({type})=>["initialGrant","buyIn","topUp","rebuy","cashout"].includes(type))
      .map(({type,amount})=>({type,amount}));
    assert.deepEqual(events,[{type:"initialGrant",amount:217},{type:"buyIn",amount:200},
      {type:"topUp",amount:2},{type:"rebuy",amount:15},{type:"cashout",amount:15}]);
    report.tables.push({size,mode,hands:left.state.hands,net:left.state.net,wallet:left.state.wallet,events,
      foldAndFastForward:{before:folded.history.length,after:actionsAtSettlement.length,
        contiguousVersions:firstActions.length,settlements:settlement.length,stableAfterReload:true}});
  } finally {
    await context.close();
  }
}

async function run() {
  const browser = await chromium.launch({headless:true,channel:process.env.POKER_BROWSER?undefined:"chrome",
    executablePath:process.env.POKER_BROWSER,args:["--disable-breakpad","--disable-crash-reporter"]});
  const report = {browser:browser.version(),tables:[],errors:[],external:[]};
  try {
    await verifyTable(browser,6,"training",report);
    await verifyTable(browser,9,"challenge",report);
    assert.deepEqual(report.errors,[]);
    assert.deepEqual(report.external,[]);
    report.status = "passed";
  } catch (error) {
    report.status = "failed";
    report.failure = error.stack;
    throw error;
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(output,"battle-cashflow-browser.json"),JSON.stringify(report,null,2)+"\n");
    console.log(report);
  }
}

run().catch(error=>{ console.error(error); process.exitCode=1; });
