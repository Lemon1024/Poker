// Offline, disposable profile. POKER_ENTRY may point to index.html in the released archive.
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT || "playwright");
const fixture=require("../docs/archive/poker_mobile_codex_plan/fixtures/gto_river_small_v1.json");
const solver=require("../strategy/solver.js")(fixture);
solver.iterate(3);
const checkpoint=JSON.stringify({model:fixture,checkpoint:solver.checkpoint(),maxIterations:100000,seconds:120,preset:"equal"});
const root=path.resolve(__dirname,"..");
const build=path.dirname(process.env.POKER_ENTRY||path.join(root,"index.html"));
const scratch=path.join(root,".work","battle-river-browser");
fs.mkdirSync(scratch,{recursive:true});
process.env.TMP=process.env.TEMP=process.env.TMPDIR=scratch;

async function main() {
  const browser=await chromium.launch({channel:"chrome",headless:true,executablePath:process.env.POKER_BROWSER,
    args:["--disable-breakpad","--disable-crash-reporter"]});
  try {
    const context=await browser.newContext({offline:true});
    // A known deal reaches a heads-up river. Command identifiers still use the real RNG.
    await context.addInitScript(()=>{
      const draw=crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues=array=>{
        if (array instanceof Uint32Array && array.length===3) {array.set([17,2,444]);return array;}
        return draw(array);
      };
    });
    const page=await context.newPage(), errors=[],network=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",r=>{if (/^(https?|wss?):/.test(r.url()))network.push(r.url());});
    await page.goto(pathToFileURL(path.join(build,"strategy","index.html")).href);
    await page.evaluate(text=>localStorage.setItem(PokerCheckpoint.key,text),checkpoint);
    await page.goto(pathToFileURL(path.join(build,"battle","index.html")).href);
    await page.getByLabel("对战模式").selectOption("training");
    const button=name=>page.getByRole("button",{name,exact:true});
    await button("带入 200").click();await button("开始发牌").click();
    const act=page.getByTestId("battle-passive").and(page.locator("button:enabled"));
    for (;;) {
      await act.or(button("整手复盘")).first().waitFor();
      if (await button("整手复盘").isVisible()) break;
      await act.click();
      if (await page.getByTestId("battle-confirm-action").isVisible()) await page.getByTestId("battle-confirm-action").click();
    }
    const account=()=>page.evaluate(async()=>{const db=await BattleStore.open();try{return await db.read();}finally{db.close();}});
    const settled=await account();
    const beforeRiver=settled.session.hand.history.filter(x=>x.street!=="river");
    const pot=beforeRiver.reduce((s,x)=>s+x.amount,0);
    const stack=200-beforeRiver.filter(x=>x.seat===0).reduce((s,x)=>s+x.amount,0);
    assert.deepEqual([pot,stack],[34,184]);
    await button("整手复盘").click();
    await page.getByText(/^所有决策（\d+）$/).click();
    const choose=page.getByLabel("选择决策");
    const river=await choose.locator("option").evaluateAll(rows=>rows.find(row=>row.textContent.includes("河牌"))?.value);
    assert.ok(river);await choose.selectOption(river);
    await page.getByRole("link",{name:"在河牌策略页设置双方范围"}).click();
    await page.locator("#gto-battle-context").waitFor();
    const study=await page.evaluate(()=>BattleRiver.parse(location.hash));
    const originalHash=new URL(page.url()).hash;
    const hand=settled.session.hand.hole.map(id=>"23456789TJQKA"[id>>2]+"cdhs"[id%4]);
    assert.deepEqual(study,{board:["Qd","3h","Qs","5d","6h"],pot,stack,bb:2,oop:3,ip:1,actor:"ip",hand});
    const g=id=>page.locator("#gto-"+id);
    assert.equal(await g("pot").inputValue(),String(pot));assert.equal(await g("stack").inputValue(),String(stack));
    assert.equal(await g("oop").locator("button").count(),0);assert.equal(await g("ip").locator("button").count(),1);
    assert.equal(await g("ip").locator("button").getAttribute("data-hand"),hand.join(" "));
    assert.equal(await g("opens").inputValue(),"");
    async function range(side,text) {
      await g(side+"-matrix").click();
      await page.getByText("用文本替换范围",{exact:true}).click();
      await page.locator("[data-expression]").fill(text);
      await page.locator("[data-parse]").click();await page.locator("[data-apply]").click();
    }
    await range("oop","TT+, ATs+, 87s");await range("ip","99+, KTs+, 76s");
    await g("opens").fill("1");await g("run").click();
    assert.match(await g("feedback").innerText(),/大盲/);
    await g("opens").fill("8 16");await g("raises").fill("8:24 16:40");
    await page.evaluate(()=>{document.getElementById("gto-form").requestSubmit();document.getElementById("gto-pause").click();});
    await g("resume").waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem(PokerCheckpoint.key)),checkpoint);
    await g("resume").click();
    await page.waitForFunction(()=>document.getElementById("gto-badge").textContent==="已达标",undefined,{timeout:90000});
    const measured={error:await g("error").innerText(),iterations:await g("iterations").textContent(),algorithm:await g("algorithm").textContent()};
    assert.ok(parseFloat(measured.error)<=0.1);assert.equal(await page.evaluate(()=>localStorage.getItem(PokerCheckpoint.key)),checkpoint);
    await page.goto(pathToFileURL(path.join(build,"battle","index.html")).href);
    assert.deepEqual(await account(),settled);
    await button("继续对局").click();
    await page.locator(".battle-reveal-buy").click();
    await button("确认查看").click();await button("全部手牌 · 已购买").waitFor();
    assert.equal((await account()).net,settled.net-4);
    await button("整手复盘").click();
    await page.getByText(/^所有决策（\d+）$/).click();await choose.selectOption(river);
    const paidLink=await page.getByRole("link",{name:"在河牌策略页设置双方范围"}).getAttribute("href");
    assert.equal(new URL(paidLink,page.url()).hash,originalHash,"payment must not change either range or export any additional cards");
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    const output={browser:browser.version(),protocol:"file:",study,...measured,existingCheckpointIntact:true,
      officialHandUnchanged:true,paidLinkIdentical:true,pageErrors:errors,externalRequests:network};
    if (process.env.POKER_REPORT_DIR) {
      fs.mkdirSync(process.env.POKER_REPORT_DIR,{recursive:true});
      fs.writeFileSync(path.join(process.env.POKER_REPORT_DIR,"battle-river-browser.json"),JSON.stringify(output,null,2)+"\n");
    }
    console.log(output);
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
