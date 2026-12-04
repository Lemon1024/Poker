// node tests/battle-upgrade.cjs <previous-desktop.zip> <battle-desktop.zip> [--existing-battle]
// POKER_BROWSER and POKER_PLAYWRIGHT follow the other browser checks.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {execFileSync} = require("node:child_process");
const {pathToFileURL} = require("node:url");
const controlsFor = require("./card-controls.cjs");
const existingBattle = process.argv.includes("--existing-battle");
const root = path.resolve(__dirname,"..");
const work = fs.mkdtempSync(path.join(root,".work","battle-upgrade-"));
const site = path.join(work,"install"), profile = path.join(work,"profile");
fs.mkdirSync(site);
process.env.TEMP = process.env.TMP = process.env.TMPDIR = work;
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const keys = {history:"river-notes.history.v1",ranges:"river-notes.ranges.v1",training:"river-notes.training.v1",
  checkpoint:"river-notes.strategy.checkpoint.v1"};
const hash = value => createHash("sha256").update(value).digest("hex");
const report = {protocol:"file:",offline:true,sameProfile:true,sameInstallDirectory:true,archives:{},errors:[],external:[]};
let context,page;
function install(label,zip) {
  const archive = path.resolve(zip);
  const entries = execFileSync("tar",["-tf",archive],{encoding:"utf8"}).trim().split(/\r?\n/);
  assert.equal(new Set(entries).size,entries.length);
  assert.equal(entries.includes("battle/index.html"),label === "after" || existingBattle);
  for (const name of entries) {
    assert.match(name,/^(?:(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:html|js|css|webp)|assets\/brand\/favicon\.svg)$/);
    const target = path.join(site,name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,execFileSync("tar",["-xOf",archive,name]));
  }
  report.archives[label] = {name:path.basename(archive),sha256:hash(fs.readFileSync(archive)),assets:entries.length};
}
async function launch() {
  context = await chromium.launchPersistentContext(profile,{offline:true,headless:true,
    executablePath:process.env.POKER_BROWSER,channel:process.env.POKER_BROWSER ? undefined : "chrome",
    args:["--disable-breakpad","--disable-crash-reporter"],viewport:{width:1100,height:820}});
  report.browser = context.browser().version();
  page = context.pages()[0];
  page.setDefaultTimeout(15000);
  page.on("pageerror",e => report.errors.push(e.message));
  page.on("request",r => {if (/^(https?|wss?):/.test(r.url())) report.external.push(r.url());});
}
const go = f => page.goto(pathToFileURL(path.join(site,f)).href);
const click = s => page.locator(s).click();
const btn = name => page.getByRole("button",{name,exact:true});
const fold = () => page.getByRole("button",{name:"弃牌",exact:true,disabled:false});
const raw = () => page.evaluate(keys => Object.fromEntries(Object.entries(keys).map(
  ([name,key]) => [name,localStorage.getItem(key)])),keys);
async function legacySetup() {
  await go("equity.html");
  await click("#mode-range");
  await page.locator("#range-kind").selectOption("weighted");
  const controls = controlsFor({click,count:s => page.locator(s).count(),fill:(s,v) => page.locator(s).fill(v),
    readCards:s => page.locator(s+" [data-slot]").evaluateAll(nodes => nodes.map(n => n.dataset.card))});
  await controls.setCombos(["Kd Kh 0.75","Ac Ad 0.25"]);
  await page.locator("#range-name").fill("升级验证范围");
  await click("#save-range");
  await click("#run");
  await click("#save:enabled");
  await go("training/index.html");
  await page.locator("#training-actions button").first().waitFor({state:"visible"});
  for (let i=0;i<10;i++) {
    const choice = await page.evaluate(() => {
      const {round} = TrainingSession.read();
      const q = round.questions[round.index], moves = TrainingSession.getSpot(q).actions;
      const miss = moves.find(m => TrainingSession.grade(q,m) === "avoid");
      return {move:miss || moves[0],incorrect:!!miss};
    });
    await click('#training-actions [data-move="' + choice.move + '"]');
    await page.locator("#training-feedback").waitFor({state:"visible"});
    if (choice.incorrect) break;
    await click("#training-next");
    await page.waitForFunction(index => TrainingSession.read().round.index === index,i+1);
  }
  await go("strategy/index.html");
  await page.evaluate(() => {
    document.querySelector("#gto-run").click();
    document.querySelector("#gto-pause").click();
  });
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.checkpoint?.iterations>0,keys.checkpoint);
  const snapshot = await raw();
  assert.ok(JSON.parse(snapshot.history).length === 1);
  assert.ok(JSON.parse(snapshot.ranges)["升级验证范围"]);
  assert.ok(JSON.parse(snapshot.training).mistakes.length);
  assert.ok(JSON.parse(snapshot.training).events.length);
  return snapshot;
}
const battle = () => page.evaluate(async () => {
  const db = await BattleStore.open();
  try {
    const state = await db.read();
    return {state,record:state.lastHandId ? await db.hand(state.lastHandId) : null};
  } finally {db.close();}
});
async function playUntilLive() {
  await go("index.html");
  await click("#open-battle");
  await btn("带入 200").click();
  await btn("开始发牌").click();
  await fold().waitFor();
  const pending = await battle();
  await fold().click();
  if (pending.state.session.hand.legal.check && await page.getByTestId("battle-confirm-action").isVisible()) {
    await page.getByTestId("battle-confirm-action").click();
  }
  await btn("整手复盘").waitFor();
  const settled = await battle();
  assert.equal(settled.state.hands,1);
  assert.equal(settled.state.wallet,0);
  assert.equal(settled.record.id,settled.state.lastHandId);
  await btn("下一手").click();
  await fold().waitFor();
  const interrupted = await battle();
  assert.equal(interrupted.state.session.hand.actor,0);
  return {settled,interrupted};
}
async function resumeExact({settled,interrupted}) {
  await go("index.html");
  await click("#open-battle");
  await btn("继续对局").click();
  await fold().waitFor();
  assert.deepEqual(await battle(),interrupted);
  report.battle = {hands:settled.state.hands,wallet:settled.state.wallet,stack:settled.state.session.stacks[0],
    net:settled.state.net,settledId:settled.record.id,resumedId:interrupted.state.session.hand.id,
    resumedVersion:interrupted.state.session.hand.version,recordAndProjectionPreserved:true};
}
async function legacyRead(snapshot) {
  await go("equity.html");
  const kept = await raw();
  assert.deepEqual(kept,snapshot);
  report.raw = Object.fromEntries(Object.keys(keys).map(name => [name,hash(kept[name])]));
  await click("#history-open"); await click("[data-history-open]");
  assert.equal(await page.locator("#job-status").innerText(),"已恢复保存结果");
  const history = JSON.parse(snapshot.history)[0];
  assert.equal(await page.locator('[data-prob="equity"]').innerText(),(history.result.equity*100).toFixed(2)+"%");
  report.history = {method:history.result.method,equity:history.result.equity};
  await page.locator("#saved-range").selectOption("升级验证范围");
  const range = await page.locator("#range-list .range-row").evaluateAll(nodes => nodes.map(n =>
    [Array.from(n.querySelectorAll("[data-slot]"),x => x.dataset.card).join(" "),Number(n.querySelector("input").value)]));
  assert.deepEqual(range,[["Kd Kh",.75],["Ac Ad",.25]]);
  report.range = range;
  await go("training/index.html");
  assert.equal(await page.locator("#training-feedback").getAttribute("data-tier"),"avoid");
  const previous = JSON.parse(snapshot.training);
  await click("#training-next");
  await page.waitForFunction(([key,index]) => JSON.parse(localStorage.getItem(key)).round.index === index,
    [keys.training,previous.round.index+1]);
  report.training = {events:previous.events.length,mistakes:previous.mistakes.length,nextIndex:previous.round.index+1};
  await go("strategy/index.html");
  const cp = JSON.parse(snapshot.checkpoint).checkpoint;
  await click("#gto-resume");
  await page.waitForFunction(() => document.querySelector("#gto-badge").textContent==="已达标",null,{timeout:90000});
  const iterations = Number((await page.locator("#gto-iterations").innerText()).replace(/,/g,""));
  assert.ok(iterations>cp.iterations);
  assert.equal(await page.locator("#gto-algorithm").innerText(),cp.algorithm);
  report.checkpoint = {from:cp.iterations,to:iterations,algorithm:cp.algorithm,error:await page.locator("#gto-error").innerText()};
}
async function main() {
  install("before",process.argv[2]);
  await launch();
  const snapshot = await legacySetup();
  let live = existingBattle ? await playUntilLive() : null;
  await context.close();
  install("after",process.argv[3]);
  await launch();
  if (!live) {
    live = await playUntilLive();
    await context.close();
    await launch();
  }
  await resumeExact(live);
  await legacyRead(snapshot);
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
  report.passed = true;
}
main().catch(e => {report.failure=e.stack;process.exitCode=1;}).finally(async () => {
  if (context) await context.close();
  const reportDir = process.env.POKER_REPORT_DIR || work;
  fs.mkdirSync(reportDir,{recursive:true});
  const file = path.join(reportDir,existingBattle ? "upgrade-v8-battle-ui.json" : "upgrade-v7-battle-ui.json");
  fs.writeFileSync(file,JSON.stringify(report,null,2)+"\n");
  console.log(file,report);
});
