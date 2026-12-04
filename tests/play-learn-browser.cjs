// Run against a full project copy in disposable browser contexts only.
// Imported numbers below come from deliberately synthetic arithmetic fixtures,
// never from a production strategy or a fabricated solver result.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const fixtures = require("./play-learn-fixtures.cjs");

const root = path.resolve(__dirname, "..");
const entry = pathToFileURL(process.env.POKER_ENTRY || path.join(root, "index.html"));
const output = process.env.POKER_REPORT_DIR || path.join(root, ".work", "play-learn-browser");
fs.mkdirSync(output, {recursive:true});
process.env.TEMP = process.env.TMP = process.env.TMPDIR = output;
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const report = {status:"running", checks:[], layout:[], screenshots:[], errors:[], external:[]};
const url = relative => new URL(relative, entry).href;
const viewports = [[320,568],[390,844],[1366,768]];
const field = (page, action, name) => page.locator(`#preflop-numeric-actions [data-action="${action}"] [data-field="${name}"]`);
const trainingState = page => page.evaluate(() => TrainingSession.read());
const trainingBytes = page => page.evaluate(() => localStorage.getItem(TrainingSession.key));

async function trainingLobby(page) {
  const view=await page.locator("body").getAttribute("data-training-view");
  await page.locator(`#training-${view} > .training-back-link`).click();
  await page.locator("#training-hub").waitFor();
}

async function shot(page, name) {
  const file = name + ".png";
  await page.screenshot({path:path.join(output,file), fullPage:true});
  report.screenshots.push(file);
}

async function isolated(browser, name, work) {
  const context = await browser.newContext({offline:true, hasTouch:true,
    viewport:{width:390,height:844}, reducedMotion:"reduce"});
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", error => report.errors.push({flow:name,error:error.message}));
  page.on("console", message => {
    if (message.type() === "error") report.errors.push({flow:name,error:message.text()});
  });
  page.on("request", request => {
    if (/^(https?|wss?):/.test(request.url())) report.external.push(request.url());
  });
  page.on("requestfailed", request => {
    const failure = request.failure()?.errorText || "request failed";
    if (!failure.includes("ERR_ABORTED")) report.errors.push({flow:name,error:request.url()+" "+failure});
  });
  try { await work(page); }
  catch (error) {
    await shot(page,"failure-"+name).catch(() => {});
    throw error;
  } finally { await context.close(); }
}

async function fits(page, name, selectors=[]) {
  const bounds = await page.evaluate(() => ({width:innerWidth,
    scrollWidth:document.documentElement.scrollWidth}));
  assert.ok(bounds.scrollWidth <= bounds.width, name+" overflows horizontally: "+JSON.stringify(bounds));
  for (const selector of selectors) {
    const target=page.locator(selector);
    await target.evaluate(node=>node.scrollIntoView({block:"center",behavior:"instant"}));
    const geometry=await target.evaluate(node=>{
      const {left,right,top,width,height}=node.getBoundingClientRect();
      return {left,right,width,height,viewport:innerWidth,
        hit:node.contains(document.elementFromPoint(left+width/2,top+height/2))};
    });
    assert.ok(geometry.left>=-0.5 && geometry.right<=geometry.viewport+0.5,
      name+" "+selector+" exceeds viewport: "+JSON.stringify(geometry));
    assert.ok(geometry.width>=44 && geometry.height>=44 && geometry.hit,
      name+" "+selector+" needs a reachable 44px target: "+JSON.stringify(geometry));
  }
  report.layout.push({name,...bounds});
  await page.evaluate(()=>scrollTo(0,0));
}

async function readyLearning(page) {
  await page.waitForFunction(()=>typeof PreflopStrategyData!=="undefined" &&
    typeof PreflopPublicExamples!=="undefined" &&
    document.querySelectorAll("#preflop-matrix .preflop-cell").length===169);
}

async function expectUnknown(page) {
  for (const action of ["fold","call","raise"]) {
    assert.equal((await field(page,action,"frequency").textContent()).trim(),"—",action+" frequency must remain unknown");
    assert.equal((await field(page,action,"ev").textContent()).trim(),"—",action+" EV must remain unknown");
  }
}

function numericText(text) {
  return Number(text.trim().replace(/−/g,"-").replace(/\s*(?:%|BB|bb)\s*$/,""));
}

async function expectValues(page, expected) {
  for (const [action,[frequency,ev]] of Object.entries(expected)) {
    if (frequency===null) assert.equal((await field(page,action,"frequency").textContent()).trim(),"—");
    else {
      const text=(await field(page,action,"frequency").textContent()).trim();
      assert.ok(text.includes("%"),"frequency has an explicit percent unit");
      assert.equal(numericText(text),frequency,action+" frequency");
    }
    const text=(await field(page,action,"ev").textContent()).trim();
    if (ev===null) assert.equal(text,"—",action+" EV must remain unknown");
    else {
      assert.equal(numericText(text),ev,action+" EV in BB");
      assert.match(text,/\d+\.\d{2}/,"known EV has two decimals, including zero");
    }
  }
}

async function scene(page, {size=6,mode,hero,opponent,hand}) {
  await page.locator(`.preflop-size [data-size="${size}"]`).click();
  await page.locator("#preflop-mode").selectOption(mode);
  await page.locator("#preflop-hero").selectOption(hero);
  if (mode!=="open") await page.locator("#preflop-opponent").selectOption(opponent);
  await page.locator("#preflop-hand").selectOption(hand);
  assert.equal(await page.locator("#preflop-hand").inputValue(),hand);
}

async function upload(page, data, name="synthetic-test-fixture.json") {
  await page.locator("#preflop-import-file").setInputFiles({name,mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify(data))});
}

async function chooseImported(page, data) {
  await page.waitForFunction(id=>[...document.querySelector("#preflop-source-select").options].some(option=>option.value===id),data.id);
  await page.locator("#preflop-source-select").selectOption(data.id);
  await page.locator("#preflop-node-select").selectOption(data.nodes[0].id);
}

async function navigationAndLayout(browser) {
  await isolated(browser,"entry-layout",async page=>{
    for (const [width,height] of viewports) {
      await page.setViewportSize({width,height});
      await page.goto(entry.href);
      await page.locator("#home-setup").waitFor();
      assert.deepEqual(await page.locator(".home-room-head > span").allTextContents(),["场次","盲注","带入"]);
      const rooms=await page.locator(".home-room-content").evaluateAll(rows=>rows.map(row=>[...row.children].map(cell=>cell.textContent.trim())));
      assert.equal(rooms.length,6);
      assert.ok(rooms.every(row=>row.length===3 && row.every(Boolean)),"every room has exactly three nonempty fields");
      const configuredRooms=await page.evaluate(()=>BattleConfig.rooms.map(room=>[
        room.name,room.sb+"/"+room.bb,new Intl.NumberFormat("zh-CN").format(room.buyIn)
      ]));
      assert.deepEqual(rooms,configuredRooms,"room fields match the live configuration without invented difficulty");
      for (const [id,href] of [["entry-play","#play"],["entry-train","training/index.html"],["entry-learn","preflop/index.html"]]) {
        assert.equal(await page.locator("#"+id+" svg").count(),1);
        assert.equal(await page.locator("#"+id).getAttribute("href"),href);
      }
      await fits(page,"home-"+width,["#entry-play","#entry-train","#entry-learn"]);
      await shot(page,"home-"+width+"x"+height);
      await page.locator("#entry-play").click();
      await page.waitForURL(value=>value.hash==="#play");
      assert.equal(await page.locator("#home-setup").isVisible(),true);
      await page.locator("#entry-train").click();
      await page.locator("#training-hub").waitFor();
      const fresh=await trainingState(page);
      assert.equal(fresh.round,null,"opening the training lobby must not create a round");
      assert.equal(fresh.events.length,0);
      await fits(page,"training-hub-"+width,["#training-quick-start","#training-build"]);
      await shot(page,"training-hub-"+width+"x"+height);
      const stored=await trainingBytes(page);
      await page.locator("#training-build").click();
      await page.locator("#training-setup").waitFor();
      await fits(page,"training-setup-"+width,["#training-setup-mode","#training-setup-hero","#training-setup-start"]);
      assert.equal(await page.locator("#training-setup-seats li").count(),6);
      await shot(page,"training-setup-"+width+"x"+height);
      await trainingLobby(page);
      await page.locator("#training-open-map").click();
      await page.locator("#training-map").waitFor();
      assert.equal(await page.locator("[data-training-node]").count(),5);
      await fits(page,"training-map-"+width,['[data-training-node="open/UTG/"]']);
      await shot(page,"training-map-"+width+"x"+height);
      await page.locator("#training-map-tab-vsOpen").click();
      assert.equal(await page.locator("[data-training-node]").count(),15);
      await page.locator("#training-map-tab-vsOpen").press("ArrowRight");
      assert.equal(await page.locator("#training-map-tab-vsThreeBet").getAttribute("aria-selected"),"true");
      assert.equal(await page.locator("[data-training-node]").count(),15);
      assert.equal(await trainingBytes(page),stored,"browsing setup and map cannot create training progress");
      await page.locator("#training-home").click();
      await page.locator("#entry-learn").click();
      await readyLearning(page);
      await fits(page,"learning-"+width,["#preflop-mode","#preflop-source-select"]);
      const matrix=await page.locator("#preflop-matrix").boundingBox();
      assert.ok(matrix.x>=0 && matrix.x+matrix.width<=width+0.5,"the 13-column matrix fits the viewport");
      await shot(page,"learning-"+width+"x"+height);
    }
    report.checks.push("three visible SVG entries route to play, training lobby and study",
      "six room rows have three populated fields matching the room configuration",
      "320/390/1366px layouts and reachable controls", "fresh lobby/setup/map do not create progress",
      "35 map nodes across three keyboard-accessible chapters");
  });
}

async function answerCurrent(page) {
  await page.locator("#training-question").waitFor();
  const before=await trainingState(page);
  const action=await page.evaluate(()=>{
    const q=TrainingSession.read().round.questions[TrainingSession.read().round.index];
    return PreflopRanges.recommend(TrainingSession.getSpot(q),q.hand).primary;
  });
  await page.locator(`#training-actions [data-move="${action}"]`).click();
  await page.locator("#training-feedback").waitFor();
  assert.equal(await page.locator("#training-feedback").getAttribute("data-tier"),"high");
  await page.locator("#training-next").click();
  await page.waitForFunction(index=>TrainingSession.read().round.index>index,before.round.index);
}

async function trainingLifecycle(browser) {
  await isolated(browser,"training-lifecycle",async page=>{
    await page.goto(url("training/index.html"));
    await page.locator("#training-hub").waitFor();
    await page.locator("#training-build").click();
    await page.locator("#training-setup-mode").selectOption("vsOpen");
    await page.locator("#training-setup-hero").selectOption("BTN");
    await page.locator("#training-setup-opponent").selectOption("UTG");
    await page.locator("#training-setup-start").click();
    await page.locator("#training-question").waitFor();
    const first=await trainingState(page), roundId=first.round.id;
    assert.equal(first.round.type,"fixed");
    assert.ok(first.round.questions.every(q=>q.mode==="vsOpen" && q.hero==="BTN" && q.opponent==="UTG"));
    for (let i=0;i<3;i++) await answerCurrent(page);
    const partial=await trainingBytes(page);
    await trainingLobby(page);
    await page.locator("#training-resume").waitFor();
    await page.reload();
    await page.locator("#training-resume").waitFor();
    assert.equal(await trainingBytes(page),partial,"lobby reload preserves the exact unfinished round");
    await page.locator("#training-resume").click();
    await page.locator("#training-question").waitFor();
    assert.deepEqual([(await trainingState(page)).round.id,(await trainingState(page)).round.index],[roundId,3]);
    await trainingLobby(page);
    await page.locator("#training-open-map").click();
    await page.locator("#training-map-tab-vsOpen").click();
    const node=page.locator('[data-training-node="vsOpen/BTN/UTG"]');
    assert.deepEqual(await node.evaluate(button=>[button.dataset.attempts,button.dataset.rounds,button.dataset.mastery]),["3","0","false"]);
    await node.click();
    await page.locator("#training-question").waitFor();
    assert.equal((await trainingState(page)).round.id,roundId,"clicking the same map node resumes the round");
    for (let i=3;i<10;i++) await answerCurrent(page);
    await page.locator("#training-summary").waitFor();
    assert.equal(await page.locator("#training-score-high").textContent(),"10");
    await page.locator('#training-summary a[href="#map"]').click();
    await node.waitFor();
    assert.deepEqual(await node.evaluate(button=>[button.dataset.attempts,button.dataset.rounds,button.dataset.mastery]),["10","1","false"]);
    const completed=await trainingBytes(page);
    await shot(page,"training-progress-after-real-ten-answers");
    await page.reload();
    await page.locator("#training-map").waitFor();
    assert.equal(await trainingBytes(page),completed,"map refresh does not award another round");
    await trainingLobby(page);
    await page.locator("#training-quick-start").click();
    await page.locator("#training-question").waitFor();
    const mixed=await trainingState(page);
    assert.equal(mixed.round.type,"mixed");
    assert.equal(mixed.round.questions.length,10);
    await trainingLobby(page);
    await page.locator("#training-open-map").click();
    await page.locator("#training-map-tab-open").click();
    await page.locator('[data-training-node="open/UTG/"]').click();
    await page.locator("#training-switch").waitFor();
    assert.equal((await trainingState(page)).round.id,mixed.round.id,"asking to switch is not a mutation");
    await page.locator("#training-keep").click();
    assert.equal((await trainingState(page)).round.id,mixed.round.id);
    await trainingLobby(page);
    await page.locator("#training-open-map").click();
    await page.locator('[data-training-node="open/UTG/"]').click();
    await page.locator("#training-confirm-switch").click();
    await page.locator("#training-question").waitFor();
    const switched=await trainingState(page);
    assert.equal(switched.round.type,"fixed");
    assert.equal(switched.round.questions[0].hero,"UTG");
    assert.equal(switched.events.length,10,"switching unplayed rounds cannot create answers");
    const counts=await page.evaluate(()=>{
      const progress=TrainingMap.progress(TrainingSession.read());
      return {answers:progress.answers,completedRounds:progress.completedRounds};
    });
    assert.deepEqual(counts,{answers:10,completedRounds:1});
    report.checks.push("custom fixed scenario, three answers, lobby/reload/resume without loss",
      "ten real submissions update exactly one map round", "quick start and explicit unfinished-round switch confirmation");
  });
}

async function repositoryAtomicity(page) {
  const result=await page.evaluate(async data=>{
    const repo=PreflopStrategyData.createRepository(indexedDB,"play_learn_test_atomicity");
    await repo.save(data);
    const before=JSON.stringify(await repo.list());
    const next=structuredClone(data);next.label="Synthetic attempted replacement";
    const original=IDBObjectStore.prototype.put;
    let rejected=false;
    IDBObjectStore.prototype.put=function(...args){const request=original.apply(this,args);this.transaction.abort();return request;};
    try {await repo.save(next);} catch {rejected=true;}
    finally {IDBObjectStore.prototype.put=original;}
    const preserved=JSON.stringify(await repo.list())===before;
    await repo.save(next);
    const committed=(await repo.list())[0].label===next.label;
    await repo.remove(next.id);
    const removed=(await repo.list()).length===0;
    return {rejected,preserved,committed,removed};
  },fixtures.dataset());
  assert.deepEqual(result,{rejected:true,preserved:true,committed:true,removed:true});
  report.checks.push("real IndexedDB aborted replacement preserves previous dataset; successful save/remove commit");
}

async function studyData(browser) {
  await isolated(browser,"study-data",async page=>{
    await page.goto(url("preflop/index.html"));
    await readyLearning(page);
    assert.equal(await page.locator("#preflop-source-select").inputValue(),"@public");
    assert.equal(await page.locator("#preflop-hand").inputValue(),"KQs");
    assert.equal(await page.locator("#preflop-hero").inputValue(),"BB");
    assert.equal(await page.locator("#preflop-opponent").inputValue(),"BTN");
    await expectValues(page,{fold:[0,0],call:[33.9,1.19],raise:[66.1,1.19]});
    assert.equal(await page.locator("#preflop-public-quick [data-example]").count(),5);
    await scene(page,{mode:"vsOpen",hero:"BB",opponent:"BTN",hand:"AA"});
    await expectValues(page,{fold:[0,0],call:[0,6.19],raise:[100,10.47]});
    await page.locator("#preflop-hand").selectOption("A2s");
    await expectValues(page,{fold:[0,0],call:[100,0.46],raise:[0,0.43]});
    await page.locator("#preflop-hand").selectOption("72o");
    await expectUnknown(page);
    await scene(page,{mode:"open",hero:"BTN",hand:"J3s"});
    await expectValues(page,{fold:[48.3,0],call:[null,null],raise:[51.7,0]});
    assert.match(await field(page,"call","availability").textContent(),/不可选/);
    await scene(page,{mode:"open",hero:"UTG",hand:"QJo"});
    await expectValues(page,{fold:[41.6,0],call:[null,null],raise:[58.4,0]});
    await scene(page,{size:9,mode:"open",hero:"UTG",hand:"QJo"});
    await expectUnknown(page);
    await page.locator("#preflop-source-select").selectOption("");
    await expectUnknown(page);
    await shot(page,"learning-missing-numeric-data");
    report.checks.push("default public KQs and all five cited cases match published frequencies/EV",
      "public data is partial: uncovered hand/table remain unknown", "teaching source never invents frequency or EV");

    const data=fixtures.dataset();
    await scene(page,{mode:"vsOpen",hero:"BTN",opponent:"UTG",hand:"AKs"});
    await upload(page,data);
    await chooseImported(page,data);
    await expectValues(page,{fold:[33.3,0],call:[23.3,-0.43],raise:[43.3,5.08]});
    for (const [width,height] of viewports) {
      await page.setViewportSize({width,height});
      await fits(page,"imported-data-"+width,["#preflop-source-select","#preflop-node-select"]);
      await page.locator("#preflop-detail").scrollIntoViewIfNeeded();
      await shot(page,"learning-imported-"+width+"x"+height);
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator("#preflop-opponent").selectOption("CO");
    await expectUnknown(page);
    await scene(page,{size:9,mode:"vsOpen",hero:"BTN",opponent:"UTG",hand:"AKs"});
    await expectUnknown(page);
    await scene(page,{mode:"vsOpen",hero:"BTN",opponent:"UTG",hand:"AKs"});
    await expectValues(page,{fold:[33.3,0],call:[23.3,-0.43],raise:[43.3,5.08]});
    await page.locator("#preflop-hand").selectOption("72o");
    await expectUnknown(page);
    await page.locator("#preflop-hand").selectOption("AA");
    await expectValues(page,{fold:[0,0],call:[0,0],raise:[100,99]});
    await page.locator("#preflop-hand").selectOption("AKs");

    const bad=fixtures.dataset();
    fixtures.combo(bad.nodes[0],["As","Ks"]).actions[0].frequency=0.9;
    await upload(page,bad,"invalid-synthetic-fixture.json");
    await page.waitForFunction(()=>document.querySelector("#preflop-import-status").dataset.error==="true" &&
      !document.querySelector("#preflop-import-file").disabled);
    await expectValues(page,{fold:[33.3,0],call:[23.3,-0.43],raise:[43.3,5.08]});
    const stored=await page.evaluate(async id=>{
      const rows=await PreflopStrategyData.createRepository().list();
      return rows.find(row=>row.id===id);
    },data.id);
    assert.deepEqual(stored,data,"invalid re-import cannot replace valid saved data");
    await page.reload();
    await readyLearning(page);
    await chooseImported(page,data);
    await expectValues(page,{fold:[33.3,0],call:[23.3,-0.43],raise:[43.3,5.08]});

    const unknownEV=fixtures.dataset();unknownEV.id="synthetic-missing-ev";
    fixtures.combo(unknownEV.nodes[0],["As","Ks"]).actions.find(action=>action.id==="raise_1000").ev=null;
    await upload(page,unknownEV);
    await chooseImported(page,unknownEV);
    await expectValues(page,{fold:[33.3,0],call:[23.3,-0.43],raise:[43.3,null]});
    const opening=fixtures.openingDataset();opening.id="synthetic-opening-fixture";
    await scene(page,{mode:"open",hero:"UTG",hand:"AKs"});
    await upload(page,opening);
    await chooseImported(page,opening);
    await expectValues(page,{fold:[25,0],call:[null,null],raise:[75,2]});
    assert.match(await field(page,"call","availability").textContent(),/不可选/);
    const actionLabels=await page.locator("#preflop-numeric-actions th").allTextContents();
    assert.ok(actionLabels.every(label=>!/[0-9]/.test(label)),"the learning action labels do not recommend a betting amount");
    report.checks.push("JSON import, correct weighted hand EV and percent/BB presentation",
      "scene/table/unreachable-hand isolation; zero remains numeric",
      "invalid import preservation, reload persistence, partial EV and illegal-call display");
    await repositoryAtomicity(page);
  });
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER,
    channel:process.env.POKER_BROWSER?undefined:"chrome",args:["--disable-breakpad","--disable-crash-reporter"]});
  report.browser=browser.version();
  try {
    await navigationAndLayout(browser);
    await trainingLifecycle(browser);
    await studyData(browser);
    assert.deepEqual(report.errors,[],"browser errors");
    assert.deepEqual(report.external,[],"offline pages must not load remote data or assets");
    report.status="passed";
    console.log("Play/Practice/Study: "+report.checks.length+" interaction checks; "+report.layout.length+" layouts passed");
  } catch(error) {
    report.status="failed";report.failure=error.stack || error.message;
    throw error;
  } finally {
    fs.writeFileSync(path.join(output,"play-learn-browser.json"),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
