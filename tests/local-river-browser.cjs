// Exercise the shared Android WebView assets with a disposable offline browser context.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const root = path.resolve(__dirname, "..");
const entry = pathToFileURL(process.env.POKER_ENTRY || path.join(root, "index.html"));
const output = process.env.POKER_REPORT_DIR || path.join(root, ".work", "local-river-browser");
fs.mkdirSync(output, {recursive:true});
process.env.TEMP = process.env.TMP = process.env.TMPDIR = output;
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const report = {entry:entry.href, checks:[], layouts:[], screenshots:[], errors:[], external:[]};
const opening = width => ({width,height:840});
const learn = new URL("strategy/learn.html", entry).href;
const locator = (page, id) => page.locator(`#river-${id}`);
const onState = (page, state) => page.locator(`#river-status[data-state="${state}"]`).waitFor();
const stateText = page => locator(page,"status").textContent();
const rangeData = page => locator(page,"json").inputValue().then(JSON.parse);
const showHome = page => page.goto(entry.href);
const mapData = page => page.evaluate(() => localStorage.getItem(TrainingSession.key));
const ledger = page => page.evaluate(async () => {
  const db = await BattleStore.open();
  try { return {table:await db.read(), hands:await db.history(30)}; }
  finally { db.close(); }
});

function monitor(page) {
  page.on("pageerror", error => report.errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") report.errors.push(message.text()); });
  page.on("request", request => { if (/^(https?|wss?):/.test(request.url())) report.external.push(request.url()); });
}

async function screenshot(page, name) {
  const file = `${name}.png`;
  await page.screenshot({path:path.join(output, file),fullPage:true});
  report.screenshots.push(file);
}

async function layout(page, width) {
  await page.setViewportSize(opening(width));
  await page.goto(learn);
  await onState(page, "done");
  for (const control of ["model", "run", "history", "hand", "practice"]) {
    const box = await locator(page, control).evaluate(element => {
      element.scrollIntoView({block:"center"});
      const {x,y,width,height} = element.getBoundingClientRect();
      return {width,height,hit:element.contains(document.elementFromPoint(x+width/2,y+height/2))};
    });
    assert.ok(box.width >= 44 && box.height >= 44 && box.hit, `${width} · ${control}: ${JSON.stringify(box)}`);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  report.layouts.push({width,controls:5});
  if ([320,390,768].includes(width)) {
    await page.evaluate(() => scrollTo(0,0));
    await screenshot(page, `study-${width}`);
  }
}

async function flows(page) {
  await page.setViewportSize(opening(390));
  await showHome(page);
  await page.locator("#play summary").click();
  await page.locator("#home-start").click();
  await page.waitForURL(/battle\/index\.html/);
  await showHome(page);
  await page.locator("#home-session").waitFor();
  const official = await ledger(page);
  assert.ok(official.table.session);
  const map = await mapData(page);
  await page.locator("#open-strategy").click();
  await page.locator('a[href="learn.html"]').click();
  await onState(page,"done");
  assert.match(await stateText(page), /随包预计算/);
  const modelHashes = new Set();
  const originalPath = await locator(page,"history").inputValue();
  for (const id of ["value", "bluff", "blocker"]) {
    await locator(page,"model").selectOption(id);
    await onState(page,"done");
    assert.equal(await locator(page,"matrix").locator("button").count(),169);
    assert.ok(await locator(page,"comparison").locator(".decision-track").count()>=2);
    assert.match(await locator(page,"actions").textContent(), /100\.0%|\d+\.\d%/);
    await locator(page,"conditions").locator("summary").click();
    const metadata = await locator(page,"metadata").textContent();
    const hash = metadata.match(/[0-9a-f]{64}/)?.[0];
    assert.ok(hash);
    modelHashes.add(hash);
    assert.ok(!/\d+(\.\d+)?\s*BB/.test(await locator(page,"actions").textContent()), "main table has no size advice");
    await locator(page,"conditions").locator("summary").click();
  }
  assert.equal(modelHashes.size, 3);
  await locator(page,"history").selectOption("root");
  await locator(page,"hand").selectOption("Jd Qs");
  assert.match(await locator(page,"values-note").textContent(), /公共牌阻断/);
  assert.equal(await locator(page,"practice").isDisabled(), true);
  await locator(page,"model").selectOption("value");
  await onState(page,"done");
  assert.equal(await locator(page,"history").inputValue(), originalPath);
  assert.match(await locator(page,"actions").locator('[data-action="raise"]').textContent(), /当前不可选/);
  await locator(page,"history").selectOption("root");
  assert.deepEqual(await locator(page,"actions").locator("tr").evaluateAll(rows => rows.map(row => row.dataset.action)), ["check","bet"]);
  await locator(page,"history").selectOption(originalPath);
  await locator(page,"run").click();
  await page.waitForFunction(() => document.querySelector("#river-status").textContent.includes("本机计算已保存"));
  await page.reload();
  await onState(page,"done");
  assert.match(await stateText(page), /命中本机缓存/);
  const key = [...modelHashes][0];
  assert.deepEqual(await page.evaluate(async modelHash => {
    const original = await PokerLocalRiverStore.get(modelHash);
    const controller = new AbortController();
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this,args);
      controller.abort();
      return request;
    };
    let cancelled = false;
    try {
      await PokerLocalRiverStore.save({...original, provenance:{...original.provenance,generatedAt:new Date(0).toISOString()}},
        controller.signal, () => false);
    } catch (error) { cancelled = error.name === "AbortError"; }
    finally { IDBObjectStore.prototype.put = put; }
    return [cancelled, JSON.stringify(await PokerLocalRiverStore.get(modelHash)) === JSON.stringify(original)];
  }, key), [true,true]);
  await locator(page,"practice").click();
  assert.equal(await locator(page,"study").isVisible(), false);
  await locator(page,"answers").locator("button").first().click();
  await locator(page,"feedback").waitFor();
  assert.match(await locator(page,"feedback").textContent(), /最高.*EV|最高动作 EV/);
  assert.equal(await locator(page,"answers").locator("button:enabled").count(), 0);
  await screenshot(page,"river-drill-feedback-390");
  await locator(page,"next").click();
  assert.equal(await locator(page,"feedback").isVisible(), false);
  await page.reload();
  await locator(page,"drill").waitFor();
  await locator(page,"back").click();
  await page.locator("#training-hub").waitFor();
  await page.locator("#training-more>summary").click();await page.locator("#training-river-topic").click();
  await locator(page,"drill").waitFor();
  await locator(page,"return").click();
  await locator(page,"model").selectOption("custom");
  const input = await rangeData(page);
  await locator(page,"json").fill(JSON.stringify({...input,config:{maxIterations:1}}));
  await locator(page,"run").click();
  await onState(page,"budget");
  assert.equal(await locator(page,"practice").isDisabled(), true);
  await screenshot(page,"river-budget-390");
  await page.reload();
  await onState(page,"budget");
  assert.match(await stateText(page), /命中本机缓存.*达到迭代上限/);
  await locator(page,"editor").locator("summary").click();
  await locator(page,"json").fill(JSON.stringify({...input,config:{targetBB:1e-8,maxIterations:200000,maxTimeMs:10000}}));
  assert.equal(await locator(page,"results").isVisible(),false);
  await locator(page,"run").click();
  await locator(page,"cancel").click();
  await onState(page,"cancelled");
  await page.reload();
  await onState(page,"budget");
  await locator(page,"editor").locator("summary").click();
  await locator(page,"json").fill(JSON.stringify({...input,oop_range:input.oop_range.map(hand=>({...hand,weight:0}))}));
  await locator(page,"run").click();
  await onState(page,"missing");
  await locator(page,"json").fill("{false");
  await locator(page,"run").click();
  await onState(page,"failed");
  await showHome(page);
  await page.locator("#home-session").waitFor();
  assert.deepEqual(await ledger(page), official);
  assert.equal(await mapData(page), map);
  report.checks.push("three offline records, distinct hashes and model metadata", "blocked combo, fold/call/raise vs check/bet",
    "real worker saves, reload hits cache", "aborted write preserves previous complete result", "practice feedback, next, refresh and return",
    "iteration budget, cancelled, empty-data and failed states", "custom budget result survives reopen", "official wallet, table, deal sequence and training keys unchanged");
}

(async () => {
  const browser = await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER,
    args:["--disable-breakpad","--disable-crash-reporter"]});
  try {
    const context = await browser.newContext({offline:true,hasTouch:true,viewport:opening(390),reducedMotion:"reduce"});
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    monitor(page);
    try {
      for (const width of [320,390,768]) await layout(page, width);
      await flows(page);
      assert.deepEqual(report.errors, []);
      assert.deepEqual(report.external, []);
      report.status = "passed";
      console.log(`${report.checks.length} checks, ${report.layouts.length} viewports`);
    } catch (error) {
      report.status = "failed";
      report.failure = error.message;
      await screenshot(page,"failure").catch(()=>{});
      throw error;
    }
  } finally { await browser.close(); }
})().catch(error => {
  report.status = "failed";
  report.failure ??= error.message;
  console.error(error);
  process.exitCode = 1;
}).finally(() => fs.writeFileSync(path.join(output,"local-river-browser.json"), JSON.stringify(report,null,2) + "\n"));
