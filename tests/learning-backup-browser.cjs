const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
async function main(){
  const root=path.resolve(__dirname,".."),url=f=>pathToFileURL(path.join(root,f)).href;
  const scratch=process.env.POKER_REPORT_DIR||path.join(root,".work","v7-data-browser");
  fs.mkdirSync(scratch,{recursive:true});process.env.TMP=process.env.TEMP=process.env.TMPDIR=scratch;
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  try {
    const fresh=()=>browser.newContext({offline:true,viewport:{width:360,height:800},acceptDownloads:true});
    let ctx=await fresh(),page=await ctx.newPage();
    const errors=[];page.on("pageerror",e=>errors.push(String(e)));
    await page.goto(url("training/index.html"));
    await page.locator("#training-quick-start").click();
    await page.locator("#training-actions button").first().click();
    await page.locator("#training-feedback").waitFor({state:"visible"});
    await page.locator(".training-back-link:visible").click();
    await page.locator('#training-hub a[href="#history"]').click();
    await page.waitForFunction(()=>/可接受行动 [01]\/1/.test(document.querySelector("#training-trend")?.textContent || ""));
    assert.match(await page.locator("#training-trend").innerText(),/1\/1|0\/1/);
    await page.goto(url("equity.html"));
    await page.locator("#save:enabled").click();
    await page.locator("#history-open").click();
    await page.locator("#history-list .secondary").first().click();
    await page.locator("#history-name").fill("备份测试");await page.locator("#history-memo").fill("权益笔记");
    await page.locator("#history-update").click();await page.locator("#history-search").fill("权益笔记");
    assert.equal(await page.locator("[data-history-open]").count(),1);
    await page.locator("#history-dialog details summary").click();
    const [output]=await Promise.all([
      page.waitForEvent("download",{timeout:30000}),
      page.locator("#backup-export").click().then(async()=>{
        const status=await page.locator("#backup-status").textContent();
        console.log("Browser export:",status);
        assert.match(status,/已生成备份/);
      })
    ]);
    assert.equal(output.suggestedFilename(),"gto-camp-backup.json");
    const file=path.join(scratch,"roundtrip.json");await output.saveAs(file);
    const content=JSON.parse(fs.readFileSync(file));assert.equal(content.training.events.length,1);
    assert.equal(content.history[0].name,"备份测试");
    await ctx.close();ctx=await fresh();page=await ctx.newPage();page.on("pageerror",e=>errors.push(String(e)));
    await page.goto(url("equity.html"));await page.locator("#history-open").click();
    await page.locator("#history-dialog details summary").click();
    await page.locator("#backup-import").setInputFiles(file);
    await page.waitForFunction(()=>document.querySelector("#backup-status").textContent.includes("1 个局面"));
    await page.locator("#backup-import").setInputFiles(file);
    await page.waitForFunction(()=>document.querySelector("#backup-status").textContent.includes("0 个局面"));
    await page.locator("#backup-import").setInputFiles({name:"bad.json",mimeType:"application/json",buffer:Buffer.from("{}")});
    await page.waitForFunction(()=>document.querySelector("#backup-status").textContent.includes("失败"));
    await page.locator("[data-history-open]").first().click();
    assert.equal(await page.locator("#job-status").textContent(),"已恢复保存结果");
    await page.locator("#history-open").click();await page.locator("#history-list .secondary").first().click();
    await page.locator("#history-delete").click();assert.equal(await page.locator("[data-history-open]").count(),1);
    await page.locator("#history-delete").click();assert.equal(await page.locator("[data-history-open]").count(),0);
    await page.goto(url("training/index.html")+"#history");
    assert.match(await page.locator("#training-trend").innerText(),/可接受行动/);
    await page.goto(url("equity.html"));
    const fixtureInfo=await page.evaluate(record=>{
      const records=Array.from({length:2400},(_,i)=>({...record,id:String(i),name:"局面 "+i,note:i%13?"":"目标"}));
      const data=JSON.stringify(records);
      localStorage.setItem("river-notes.history.v1",data);
      return new Blob([data]).size;
    },content.history[0]);
    await page.locator("#history-open").click();
    const timings=await page.evaluate(()=>{
      const input=document.querySelector("#history-search"),samples=[];
      for(let i=0;i<6;i++){
        input.value="目标";
        const start=performance.now();input.dispatchEvent(new Event("input"));const elapsed=performance.now()-start;
        if(i)samples.push(elapsed);
        if(document.querySelectorAll("[data-history-open]").length!==12 ||
          !document.querySelector("#history-note").textContent.includes("185")) throw Error("search count mismatch");
      }
      return samples.sort((a,b)=>a-b);
    });
    await page.locator("#history-next").click();
    assert.match(await page.locator("#history-page").innerText(),/2 \/ 16/);
    console.log("Chrome localStorage history: 2400 saved fixed-hand results, "+fixtureInfo+" UTF-8 bytes; 185 matches, 12 per page; 1 warmup + 5 DOM search updates in ms: "+timings.map(t=>t.toFixed(2)).join(", "));
    assert.deepEqual(errors,[]);
    console.log(browser.version()+" offline file: at 360px: training event, trend, history annotation and search, real JSON download, clean-profile restore, duplicate/bad file, result reopen, confirmed deletion, cross-page learning recovery passed");
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
