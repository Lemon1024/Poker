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
  await page.waitForFunction(()=>document.querySelectorAll("#preflop-matrix .preflop-cell").length===169);
}

async function navigationAndLayout(browser) {
  await isolated(browser,"entry-layout",async page=>{
    for (const [width,height] of viewports) {
      await page.setViewportSize({width,height});
      await page.goto(entry.href);
      await page.waitForFunction(()=>!document.querySelector("#home-setup").hidden);
      assert.deepEqual(await page.locator(".home-room-head > span").allTextContents(),["场次","盲注","带入"]);
      const rooms=await page.locator(".home-room-content").evaluateAll(rows=>rows.map(row=>[...row.children].map(cell=>cell.textContent.trim())));
      assert.equal(rooms.length,6);
      assert.ok(rooms.every(row=>row.length===3 && row.every(Boolean)),"every room has exactly three nonempty fields");
      const configuredRooms=await page.evaluate(()=>BattleConfig.rooms.map(room=>[
        room.name,room.sb+"/"+room.bb,new Intl.NumberFormat("zh-CN").format(room.buyIn)
      ]));
      assert.deepEqual(rooms,configuredRooms,"room fields match the live configuration without invented difficulty");
      for (const [id,href] of [["entry-play","battle/index.html#lobby"],["entry-train","training/index.html"],["entry-learn","preflop/index.html"]]) {
        assert.equal(await page.locator("#"+id+" svg").count(),1);
        assert.equal(await page.locator("#"+id).getAttribute("href"),href);
      }
      await fits(page,"home-"+width,["#entry-play","#entry-train","#entry-learn"]);
      await shot(page,"home-"+width+"x"+height);
      await page.locator("#entry-play").click();
      await page.waitForURL(value=>value.hash==="#lobby");
      await page.goBack();
      await page.locator("#play summary").click();
      assert.equal(await page.locator("#home-setup").isVisible(),true);
      await page.locator("#entry-train").click();
      await page.locator("#training-hub").waitFor();
      const fresh=await trainingState(page);
      assert.equal(fresh.round,null,"opening the training lobby must not create a round");
      assert.equal(fresh.events.length,0);
      await fits(page,"training-hub-"+width,["#training-quick-start","#training-scenarios"]);
      await shot(page,"training-hub-"+width+"x"+height);
      const stored=await trainingBytes(page);
      await page.locator("#training-more>summary").click();await page.locator("#training-build").click();
      await page.locator("#training-setup").waitFor();
      await fits(page,"training-setup-"+width,["#training-setup-mode","#training-setup-hero","#training-setup-start"]);
      assert.equal(await page.locator("#training-setup-seats li").count(),6);
      await shot(page,"training-setup-"+width+"x"+height);
      await trainingLobby(page);
      await page.locator("#training-more>summary").click();await page.locator("#training-open-map").click();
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
      await fits(page,"learning-"+width,['[data-mode="open"]',"#preflop-hero"]);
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
    await page.locator("#training-more>summary").click();await page.locator("#training-build").click();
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
    await page.locator("#training-more>summary").click();await page.locator("#training-open-map").click();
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
    await page.locator("#training-more>summary").click();await page.locator("#training-open-map").click();
    await page.locator("#training-map-tab-open").click();
    await page.locator('[data-training-node="open/UTG/"]').click();
    await page.locator("#training-switch").waitFor();
    assert.equal((await trainingState(page)).round.id,mixed.round.id,"asking to switch is not a mutation");
    await page.locator("#training-keep").click();
    assert.equal((await trainingState(page)).round.id,mixed.round.id);
    await trainingLobby(page);
    await page.locator("#training-more>summary").click();await page.locator("#training-open-map").click();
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
    assert.equal(await page.locator("#preflop-hero").inputValue(),"BTN");
    assert.equal(await page.locator("#preflop-source-select,#preflop-numeric-actions,#preflop-hand,#preflop-import-file,#preflop-public-quick").count(),0);
    await page.locator('[data-mode="vsOpen"]').click();
    await page.locator("#preflop-hero").selectOption("BB");
    await page.locator("#preflop-opponent").selectOption("BTN");
    await page.locator('.preflop-cell[data-hand="KQs"]').click();
    assert.doesNotMatch(await page.locator("#preflop-summary").innerText(),/%|EV/i);
    // Exercise the retained data API explicitly, outside the teaching UI.
    await page.addScriptTag({url:url("preflop/strategy-data.js")});
    if(await page.evaluate(()=>typeof PreflopPublicExamples==="undefined"))
      await page.addScriptTag({url:url("preflop/public-examples.js")});
    const publicCases=await page.evaluate(()=>PreflopPublicExamples.examples.map(({nodeId,hand})=>{
      const {actions}=PreflopPublicExamples.handDetail(nodeId,hand);
      return [hand, ...["fold","call","raise"].map(a=>[actions[a].frequency,actions[a].ev])];
    }));
    assert.deepEqual(publicCases,[
      ["KQs",[0,0],[.339,1.188],[.661,1.187]],["AA",[0,0],[0,6.19],[1,10.47]],
      ["A2s",[0,0],[1,.46],[0,.43]],["J3s",[.483,0],[null,null],[.517,0]],
      ["QJo",[.416,0],[null,null],[.584,0]]
    ]);
    assert.equal(await page.evaluate(()=>PreflopPublicExamples.handDetail("bb-vs-btn","72o").status),"missing");
    await repositoryAtomicity(page);
    const data=fixtures.dataset(),bad=fixtures.dataset();
    fixtures.combo(bad.nodes[0],["As","Ks"]).actions[0].frequency=.9;
    const result=await page.evaluate(async ([data,bad])=>{
      const api=PreflopStrategyData, repo=api.createRepository();
      await repo.save(data);
      let rejected=false;
      try {await repo.save(bad);} catch {rejected=true;}
      const details=hand=>api.handDetail(data,data.nodes[0].id,hand);
      return {rejected,stored:await repo.list(),aks:details("AKs").actions,aa:details("AA").actions,missing:details("72o").status};
    },[data,bad]);
    assert.ok(result.rejected);
    assert.deepEqual(result.stored,[data]);
    assert.equal(result.missing,"unreachable");
    assert.equal(result.aa.raise.ev,99);
    assert.equal(result.aa.fold.frequency,0);
    assert.equal(result.aa.fold.ev,0);
    assert.deepEqual(["fold","call","raise"].map(a=>[
      +(result.aks[a].frequency*100).toFixed(1),+result.aks[a].ev.toFixed(2)
    ]),[[33.3,0],[23.3,-.43],[43.3,5.08]]);
    await page.goto(url("preflop/index.html#datasetId="+data.id+"&mode=vsOpen&hero=BTN&opponent=UTG&hand=AKs"));
    await readyLearning(page);
    await page.locator("#legacy-note").waitFor();
    assert.doesNotMatch(await page.locator("#preflop-summary").innerText(),/%|EV/i);
    await page.reload();
    await readyLearning(page);
    await page.addScriptTag({url:url("preflop/strategy-data.js")});
    assert.deepEqual(await page.evaluate(()=>PreflopStrategyData.createRepository().list()),[data]);
    report.checks.push("teaching view excludes data controls and solver values",
      "all five public examples and unknown hands retain their source semantics",
      "weighted EV, invalid import preservation, old route fallback and reload persistence");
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
    await isolated(browser,"training-chart",async page=>{
      await page.goto(entry.href);
      await require("./training-browser.cjs")({page,report,reportFile:suffix=>path.join(output,"chart"+suffix),
        scenario:async(label,work)=>{await work();report.checks.push(label);}});
    });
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
