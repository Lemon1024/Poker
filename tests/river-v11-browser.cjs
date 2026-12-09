const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {pathToFileURL} = require("node:url");
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const riverBrowser = require("./river-v6-browser.cjs");
const out = process.env.POKER_REPORT_DIR || path.resolve(__dirname,"../reports/v11/river");
const entry = pathToFileURL(process.env.POKER_ENTRY || path.resolve(__dirname,"../index.html")).href;
fs.mkdirSync(out,{recursive:true});
const report = {checks:[], errors:[], network:[], entry};
const reportFile = suffix=>path.join(out,"research"+suffix);
async function scenario(name,fn) {
  await fn();
  report.checks.push(name);
  console.log(name);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  const page=await browser.newPage({hasTouch:true,reducedMotion:"reduce",offline:true,viewport:{width:390,height:844}});
  page.setDefaultTimeout(15000);
  page.on("pageerror",e=>report.errors.push(e.message));
  page.on("console",m=>{if (m.type()==="error") report.errors.push(m.text());});
  page.on("request",r=>{if(/^https?:/.test(r.url()))report.network.push(r.url());});
  try {
    await riverBrowser({page,entry,report,scenario,reportFile});
    await scenario("cancel, edit, restart, resume and compare raw table with bars",async()=>{
      await page.selectOption("#gto-preset","equal");
      await page.evaluate(()=>{document.querySelector("#gto-run").click();document.querySelector("#gto-cancel").click();});
      assert.equal(await page.innerText("#gto-badge"),"已取消");
      await page.fill("#gto-pot","102");
      assert.ok(await page.isVisible("#gto-custom"));
      assert.equal(await page.inputValue("#gto-preset"),"");
      assert.equal(await page.isVisible("#gto-results"),false);
      await page.selectOption("#gto-preset","weighted");
      await page.locator("#gto-settings>summary").click();
      await page.fill("#gto-limit","0");
      await page.click("#gto-settings>summary");
      await page.click("#gto-run");
      assert.ok(await page.isVisible("#gto-limit"));
      assert.ok(await page.evaluate(()=>document.activeElement.id==="gto-limit"));
      await page.fill("#gto-limit","100000");
      await page.evaluate(()=>{document.querySelector("#gto-run").click();document.querySelector("#gto-pause").click();});
      await page.waitForFunction(()=>document.querySelector("#gto-badge").textContent==="已暂停");
      await page.reload();
      await page.click("#gto-resume");
      await page.waitForFunction(()=>document.querySelector("#gto-badge").textContent==="已达标",null,{timeout:90000});
      await page.selectOption("#gto-hand","Qs As");
      const rows=await page.locator("#gto-size-comparison article").evaluateAll(cards=>cards.map(c=>{
        const tr=Array.from(document.querySelectorAll("#gto-actions tr")).find(t=>t.dataset.action===c.dataset.action);
        return {bar:parseFloat(c.querySelector(".decision-track span").style.width),frequency:parseFloat(tr.cells[1].textContent),
          ev:parseFloat(c.querySelector(".size-ev").textContent.split(" ")[1]),raw:parseFloat(tr.cells[2].textContent)};
      }));
      assert.equal(rows.length,3);
      for (const row of rows) {
        assert.ok(Math.abs(row.bar-row.frequency)<.001);
        assert.ok(Math.abs(row.ev-row.raw)<.0051);
      }
      report.rows=rows;
      assert.equal(await page.isVisible("#gto-actions"),false);
      await page.click("#gto-analysis>summary");
      assert.ok(await page.isVisible("#gto-actions"));
      for (const [width,height] of [[320,640],[360,780],[390,844],[430,932],[1366,768]]) {
        await page.setViewportSize({width,height});
        await page.locator("#gto-results").evaluate(el=>el.scrollIntoView());
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector("#gto-matrix").scrollWidth<=document.querySelector("#gto-matrix").clientWidth+1));
        await page.screenshot({path:reportFile("-"+width+".png"),fullPage:true});
      }
    });
    assert.deepEqual(report.errors,[]);
    assert.deepEqual(report.network,[]);
    report.status="passed";
  } catch(e) {
    report.status="failed"; report.failure=e.stack;
    await page.screenshot({path:reportFile("-failure.png"),fullPage:true});
    throw e;
  } finally {
    fs.writeFileSync(reportFile(".json"),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(e=>{console.error(e); process.exitCode=1;});
