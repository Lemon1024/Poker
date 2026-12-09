// Deterministic edge cases in an isolated offline browser. The absent-EV
// row is injected only in this profile and is never added to production.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url"),{chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const work=path.resolve(".work/scenario-cases");
fs.mkdirSync(work,{recursive:true});
process.env.TMPDIR=process.env.TEMP=process.env.TMP=work;
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  const out=process.env.POKER_REPORT_DIR||path.resolve("reports/scenario-training/ui");
  fs.mkdirSync(out,{recursive:true});
  try {
    const context=await browser.newContext({offline:true,viewport:{width:390,height:844}});
    const page=await context.newPage(),errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    const url=pathToFileURL(path.resolve(process.env.POKER_ENTRY||"index.html","../training/scenario.html")).href;
    await page.goto(url);
    const $=sel=>page.locator(sel);
    await $("#map").waitFor();
    const coverage=await page.evaluate(async()=>{
      let total=0,ms=[];
      const seen=new Set();
      for(const c of ScenarioProvider.coverage){
        const start=performance.now();
        const rows=await ScenarioProvider.listQuestions(c);
        ms.push(performance.now()-start);
        if(rows.length!==c.distinctQuestionCount || rows.length<12) throw Error(c.id);
        total+=rows.length;
        for(const q of rows) seen.add(q.questionId);
      }
      return {total,distinct:seen.size,units:ms.length,maxLookupMs:Math.max(...ms)};
    });
    assert.equal(coverage.total,coverage.distinct);
    assert.equal(coverage.units,66);
    const cases=[];
    for(const which of ["raise","allin","open","mixed","missing","T08","R07"]){
      const sample=await page.evaluate(async which=>{
        const pool=await ScenarioProvider.listQuestions({familyId:"SRP-BTN-BB",heroView:"OOP",street:which==="T08"?"turn":"river"});
        const q=structuredClone(pool.find(q=>{
          if(which==="raise") return q.actions.some(a=>a.action==="raise");
          if(which==="allin") return q.otherBB===0;
          if(which==="open") return q.callBB===0;
          if(which==="mixed") return q.actions.filter(a=>a.frequency>.05 && ScenarioGrading.action(q,a.action).kind==="accepted").length>=2;
          if(which==="missing") return true;
          return q.topics.includes(which);
        }));
        if(!q) throw Error(which+" sample unavailable");
        if(which==="missing") {q.actions[0].evBB=null;q.gradingEligibility="reference_only";}
        await ScenarioState.commit(await ScenarioState.read(),{type:"start",questions:[q],mode:"action",replace:true});
        return q;
      },which);
      await page.goto(url+"#play");
      await page.reload();
      await $("[data-move]").first().waitFor();
      const labels=await $("[data-move]").allTextContents();
      assert.deepEqual(labels,sample.callBB===0?["过牌","下注"]:sample.otherBB===0||which==="T08"?["弃牌","跟注"]:["弃牌","跟注","加注"]);
      assert.doesNotMatch(await $("#scene").innerText(),/EV|%|策略内|推荐|参考频率/);
      assert.equal(await $(".board .card").count(),sample.board.length);
      const index=which==="raise"?2:which==="mixed"?sample.actions.findIndex(a=>a.frequency>.05&&a.frequency<.5):0;
      assert.ok(index>=0);
      await $("[data-move]").nth(index).click();
      await $("#feedback").waitFor();
      const text=await $("#feedback").innerText();
      assert.doesNotMatch(text,/加到|加注至|加注\s*\d+(\.\d+)?\s*BB|建议全下/);
      if(which==="mixed") assert.match(text,/策略内选择/);
      if(which==="missing") {assert.match(text,/仅提供参考/);assert.match(text,/—/);}
      await page.screenshot({path:path.join(out,"case-"+which+".png"),fullPage:true});
      cases.push({which,labels,choice:labels[index],title:await $("#feedback h2").innerText(),testOnly:which==="missing"});
    }
    assert.deepEqual(errors,[]);
    const report={browser:browser.version(),offline:true,coverage,cases,errors};
    fs.writeFileSync(path.join(out,"cases.json"),JSON.stringify(report,null,2));
    console.log(report);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
