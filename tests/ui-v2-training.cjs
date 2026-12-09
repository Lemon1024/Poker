"use strict";
// Run against the real offline UI in a disposable context. Only failure timing and IDB abort are injected.
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const out=path.resolve(process.env.POKER_REPORT_DIR||"reports/ui-v2/training");
fs.mkdirSync(out,{recursive:true});
const base=pathToFileURL(path.resolve(path.dirname(process.env.POKER_ENTRY||"index.html"),"training/scenario.html")).href;
const report={offline:true,errors:[],http:[],layout:[],checks:[]};
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  try {
    report.browser=browser.version();
    const context=await browser.newContext({offline:true,reducedMotion:"reduce",viewport:{width:390,height:844}});
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on("pageerror",e=>report.errors.push(e.message));
    page.on("request",r=>{if(/^https?:/.test(r.url()))report.http.push(r.url());});
    const $=s=>page.locator(s),click=s=>$(s).click(),saved=()=>page.evaluate(()=>ScenarioState.read());
    async function shot(name,selector){
      await $(selector).first().waitFor();
      const box=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth-innerWidth,nav:!!document.querySelector("nav.product-nav")?.getClientRects().length}));
      report.layout.push({name,...box});
      await page.screenshot({path:path.join(out,name+".png")});
      assert.equal(box.overflow,0,name);
      assert.equal(box.nav,name.startsWith("P04"),name);
    }
    await page.goto(new URL("index.html",base).href);
    await shot("P04","#training-scenarios");
    await click("#training-scenarios");
    await shot("P05","#map");
    await page.evaluate(()=>{
      const real=ScenarioProvider.listQuestions;
      ScenarioProvider.listQuestions=async p=>{
        if(p.familyId==="SRP-BTN-BB"){
          await new Promise(r=>window.release=r);
          throw Error("delayed A");
        }
        return real(p);
      };
    });
    await click("[data-category=SRP]");await click('[data-family="SRP-BTN-BB"]');await click("[data-street=river]");await shot("loading",'body[data-screen="loading"]');
    await page.evaluate(()=>location.hash="unit=SRP-BB-SB/IP/river");
    await $("#start").waitFor();await page.evaluate(()=>window.release());
    await page.waitForTimeout(100);
    assert.match(await $("#unit h1").innerText(),/BB vs SB/);
    assert.equal(await $("#error").isVisible(),false);
    report.checks.push("delayed chapter A failure did not overwrite chapter B");
    await page.reload();await $("#start").waitFor();
    await click("[data-mode=frequency]");
    await shot("P06","#start");
    await click("#start");
    const fields=$("input[type=number]");
    await fields.first().waitFor();
    assert.ok((await fields.allTextContents()).every(x=>!x));
    await fields.first().fill("-1");assert.ok(await $("#submit").isDisabled());
    await fields.first().fill("101");assert.ok(await $("#submit").isDisabled());
    const r=(await saved()).round,q=r.questions[0];
    const worst=q.actions.reduce((best,a,i)=>a.frequency<q.actions[best].frequency?i:best,0);
    for(let i=0;i<q.actions.length;i++)await fields.nth(i).fill(i===worst?"100":"0");
    await page.reload();await $("#submit").waitFor();assert.ok(await $("#submit").isEnabled());
    await shot("P09","#submit");
    await page.evaluate(()=>{
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){
        const result=put.apply(this,args);IDBObjectStore.prototype.put=put;this.transaction.abort();return result;
      };
    });
    await click("#submit");await shot("storage-error","#error");
    assert.deepEqual((await saved()).round,r);
    assert.equal(await fields.nth(worst).inputValue(),"100");
    await click("#submit");await shot("P08","#feedback");
    await click("#favorite");await $('#favorite[aria-pressed=true]').waitFor();
    const before=await saved();
    assert.deepEqual(before.events[0].question,q);assert.equal(before.events.length,1);
    await click("#learn");await shot("P13","#back");
    await click("#back");await $("#feedback").waitFor();assert.deepEqual(await saved(),before);
    report.checks.push("invalid values blocked, draft restored on reload and after IDB abort, one retry event, frozen identity preserved across P13");
    await page.goto(new URL("index.html",base).href);
    await shot("P04-resume","#training-resume");
    await click("#training-resume");await $("#feedback").waitFor();
    await click("#next");await click("#end");await click("#end-confirm");await $("#map").waitFor();
    await page.goto(base+"#review");await shot("P15","#repeat");
    await click('a[href="#favorites"]');await $('a[href="#favorites"][aria-current]').waitFor();
    await click("#repeat");await fields.first().waitFor();
    assert.deepEqual((await saved()).round.questions[0],q);
    for(let i=0;i<q.actions.length;i++)await fields.nth(i).fill(i===worst?"100":"0");
    await click("#submit");await click("#next");await shot("P14","#summary");
    await page.reload();await $("#summary").waitFor();
    const end=await saved();
    assert.equal(end.events.length,2);assert.equal(end.events[1].review,true);
    assert.deepEqual(end.events[0],before.events[0]);assert.equal(end.archives.length,2);
    report.checks.push("P04 resumed same answer; pending/favorite tabs; original question replay preserved first event; summary reload did not rearchive");
    await page.goto(base+"#map");await click("[data-category=SRP]");
    await click('[data-family="SRP-BTN-BB"]');await click("[data-street=river]");await click("#start");await shot("P07","[data-move]");
    assert.deepEqual(report.http,[]);assert.deepEqual(report.errors,[]);
    report.passed=true;
  } finally {
    fs.writeFileSync(path.join(out,"supplement.json"),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
