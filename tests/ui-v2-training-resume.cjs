"use strict";
// Offline, project-private browser profile. No user profile or source file is changed.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const out=path.resolve(process.env.POKER_REPORT_DIR||"reports/ui-v2/training");
fs.mkdirSync(out,{recursive:true});
const work=fs.mkdtempSync(path.resolve(".work","ui-v2-resume-"));

const base=pathToFileURL(path.resolve(path.dirname(process.env.POKER_ENTRY||"index.html"),"training/scenario.html")).href;
const report={offline:true,viewport:{width:390,height:844},errors:[],steps:[]};
const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const launch=()=>chromium.launchPersistentContext(work,{offline:true,viewport:report.viewport,
  headless:true,executablePath:process.env.POKER_BROWSER});
async function open(context,route){
  const page=await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror",e=>report.errors.push(e.message));
  page.on("request",r=>{if(/^https?:/.test(r.url()))report.errors.push(r.url());});
  page.on("console",m=>{if(m.type()==="error")report.errors.push(m.text());});
  await page.goto(base+route);
  report.opened=await page.evaluate(()=>({url:location.href,body:document.body.innerText.slice(0,180)}));
  await page.waitForSelector(route==="#play"?"#progress":"#map");
  return page;
}
const state=page=>page.evaluate(()=>ScenarioState.read());
const shot=(page,name)=>page.screenshot({path:path.join(out,name+".png")});
function record(step,s){
  report.steps.push({step,revision:s.revision,round:s.round?.id||null,index:s.round?.index,
    question:s.round?.questions[s.round.index]?.questionId,questionsSHA256:hash(s.round?.questions||[]),
    eventIDs:s.events.map(e=>e.id),eventsSHA256:hash(s.events),archives:s.archives.map(a=>[a.id,a.reason,a.answered])});
}
(async()=>{
  let ctx=await launch();
  try{
    report.browser=ctx.browser().version();
    const main=await open(ctx,"");
    await main.click("[data-category=SRP]");
    await main.click('[data-family="SRP-BTN-BB"]');
    await main.click("[data-street=river]");
    await main.click("#start");
    await main.waitForSelector("[data-move]");
    const original=await state(main);
    assert.equal(original.round.count,10);
    record("start",original);
    const old=await open(ctx,"#play");
    for(let i=0;i<3;i++){
      await main.locator("[data-move]").first().click();
      await main.click("#next");
      await main.waitForSelector("[data-move]");
    }
    const saved=await state(main);
    assert.equal(saved.round.index,3);
    assert.equal(saved.events.length,3);
    assert.deepEqual(saved.round.questions,original.round.questions);
    record("three submitted and advanced",saved);
    assert.match(await old.innerText("#progress"),/第 1 /);
    await old.locator("[data-move]").first().click();
    await old.waitForSelector("#error");
    report.staleMessage=await old.innerText("#error");
    assert.match(report.staleMessage,/其他页面更新/);
    assert.match(await old.innerText("#progress"),/第 4 /);
    const rejected=await state(old);
    assert.deepEqual(rejected,saved);
    record("old window tried answering question 1 after cursor advanced to 4",rejected);
    await shot(old,"stale-window");
    await ctx.close();
    ctx=await launch();
    const reopened=await open(ctx,"#map");
    await reopened.waitForSelector("#resume");
    assert.deepEqual(await state(reopened),saved);
    const q=saved.round.questions[3];
    // Model an updated provider retaining the old result. Make its current question version
    // observably different. The existing round must use its saved copy without re-querying.
    report.replacement=await reopened.evaluate(async q=>{
      const rows=await ScenarioProvider.listQuestions(q);
      const current=rows.find(row=>row.questionId===q.questionId);
      const old=current.resultVersion;
      current.resultVersion=old+"-updated-fixture";
      const fresh=await ScenarioProvider.getQuestion(q.questionId);
      return {old,current:fresh.resultVersion};
    },q);
    assert.equal(report.replacement.old,q.resultVersion);
    assert.notEqual(report.replacement.current,q.resultVersion);
    await reopened.click("#resume");
    await reopened.waitForSelector("[data-move]");
    assert.match(await reopened.innerText("#progress"),/第 4 /);
    assert.deepEqual(await reopened.locator("[data-move]").evaluateAll(nodes=>nodes.map(n=>n.dataset.move)),q.actions.map(a=>a.action));
    const restored=await state(reopened);
    assert.deepEqual(restored,saved);
    record("browser restart and provider version update retaining original result",restored);
    await shot(reopened,"resume-version-update");
    await reopened.close();
    const missing=await open(ctx,"#map");
    await missing.evaluate(()=>ScenarioProvider.coverage.splice(0));
    await missing.click("#resume");
    await missing.waitForSelector("#end");
    assert.match(await missing.innerText("#scene"),/旧模型已不可用/);
    assert.equal(await missing.locator("[data-move]").count(),0);
    assert.deepEqual(await state(missing),saved);
    record("removed provider coverage; blocked answering but preserved frozen round",await state(missing));
    await shot(missing,"resume-removed");
    await missing.click("#end");await missing.click("#end-confirm");await missing.waitForSelector("#map");
    const archived=await state(missing);
    assert.equal(archived.round,null);
    assert.deepEqual(archived.events,saved.events);
    assert.equal(archived.archives.length,1);
    assert.equal(archived.archives[0].id,saved.round.id);
    assert.equal(archived.archives[0].answered,3);
    record("user ended round without losing archived answers",archived);
    await missing.click("a[href='#records']");
    await missing.locator("details > summary").first().click();
    await missing.waitForSelector("details[open] table");
    assert.match(await missing.innerText("#scene"),/旧模型已不可用/);
    assert.deepEqual(await state(missing),archived);
    assert.deepEqual(report.errors,[]);
    report.passed=true;
  }catch(e){report.failure=e.stack;throw e;}
  finally{
    fs.writeFileSync(path.join(out,"resume-cross-window.json"),JSON.stringify(report,null,2));
    await ctx.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
