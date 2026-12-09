// Exercises the delivered action panel with deterministic legal views in Edge/Chrome.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT || "playwright");
const root=path.resolve(__dirname,"..");
const output=process.env.POKER_REPORT_DIR || path.join(root,".work","battle-action-browser");
const site=path.dirname(process.env.POKER_ENTRY || path.join(root,"index.html"));
fs.mkdirSync(output,{recursive:true});
process.env.TEMP=process.env.TMP=process.env.TMPDIR=output;

async function main() {
  const browser=await chromium.launch({headless:true,channel:process.env.POKER_BROWSER?undefined:"chrome",
    executablePath:process.env.POKER_BROWSER,args:["--disable-breakpad","--disable-crash-reporter"]});
  const report={browser:browser.version(),cases:[]};
  try {
    const page=await browser.newPage({offline:true,viewport:{width:390,height:844}});
    await page.goto(pathToFileURL(path.join(site,"battle/index.html")).href);
    await page.getByRole("heading",{name:"选择练习场"}).waitFor();
    await page.evaluate(()=>{
      window.actions=[];
      window.panel=BattleActionPanel.create({act:action=>window.actions.push(action)});
      document.querySelector("#battle-app").replaceChildren(panel.element);
    });
    const update=(overrides={})=>page.evaluate(opts=>{
      const {version=1,streetBet=20,stack=180,callAmount=0,canRaise=true,min=40,max=200}=opts;
      const view={id:"fixture",version,seat:0,actor:0,finished:false,street:"flop",currentBet:20,pot:opts.pot??600,bb:2,
        players:[{streetBet,stack}],history:[],legal:{canRaise,fold:true,check:!callAmount,call:!!callAmount,
          callAmount,minRaiseTo:min,maxRaiseTo:max}};
      panel.update({view,sessionId:"fixture",accountVersion:version,disabled:false});
    },overrides);
    const get=id=>page.getByTestId(id);
    const dialog=page.getByRole("dialog");
    const sent=()=>page.evaluate(()=>window.actions);
    await update();
    await get("battle-raise").click();
    for (const [name,open] of [
      ["显式入口",()=>get("battle-all-in").click()],
      ["滑杆拉满",async()=>{const range=get("battle-raise-range"); await range.fill("40"); await range.fill("200");assert.equal(await dialog.isVisible(),false);await get("battle-raise").click();}],
      ["整数输入",async()=>{const input=get("battle-raise-input"); await input.fill("200"); await input.press("Enter");}],
      ["快捷夹取至全下",async()=>{
        await get("battle-raise-input").fill("199");
        await page.locator(".battle-raise-presets button").click();
        assert.equal(await dialog.isVisible(),false);
        assert.equal(await get("battle-raise-input").inputValue(),"200");
        assert.match(await page.locator(".battle-raise-preview").innerText(),/全下/);
        await get("battle-raise").click();
      }]
    ]) {
      await open();
      assert.match(await dialog.innerText(),/本次投入 180，本街累计到 200，剩余 0/);
      assert.deepEqual(await sent(),[]);
      report.cases.push(name);
      if(name!=="快捷夹取至全下") await get("battle-cancel-action").click();
    }
    await get("battle-confirm-action").dblclick();
    assert.deepEqual(await sent(),[{type:"raise",raiseTo:200}]);
    await update({version:2,stack:15,streetBet:0,callAmount:15,canRaise:false,min:null,max:null});
    assert.equal(await get("battle-raise").isDisabled(),true);
    await get("battle-passive").click();
    assert.match(await dialog.innerText(),/确认全下跟注 15/);
    assert.equal((await sent()).length,1);
    await get("battle-confirm-action").click();
    assert.deepEqual((await sent()).at(-1),{type:"call"});
    report.cases.push("全下跟注与加注权");
    await update({version:3,stack:12,streetBet:20,min:32,max:32});
    await get("battle-raise").click();
    assert.equal(await get("battle-raise-range").isDisabled(),true);
    assert.equal(await get("battle-raise-input").inputValue(),"32");
    await get("battle-raise-close").click();
    await get("battle-passive").click();
    assert.equal(await dialog.isVisible(),false);
    assert.deepEqual((await sent()).at(-1),{type:"check"});
    report.cases.push("唯一合法目标与普通过牌");
    await update({version:4,pot:100,streetBet:5,stack:195,callAmount:15,min:35});
    await get("battle-raise").click();
    const choices=page.locator(".battle-raise-presets button"),input=get("battle-raise-input"),slider=get("battle-raise-range");
    assert.equal(await choices.count(),3);
    for(const [i,t] of [58,78,135].entries()){
      await choices.nth(i).click();
      assert.equal(await input.inputValue(),String(t));
      assert.equal(await slider.inputValue(),String(t));
      assert.equal(await choices.nth(i).getAttribute("aria-pressed"),"true");
    }
    await slider.press("ArrowLeft");assert.equal(await input.inputValue(),"134");
    await input.fill("78");assert.equal(await slider.inputValue(),"78");
    assert.equal(await choices.nth(1).getAttribute("aria-pressed"),"true");
    assert.match(await page.locator(".battle-raise-preview").innerText(),/本次投入 73 · 剩余 122/);
    for(const bad of ["0","999","1.5","-1",""]){
      await input.fill(bad);assert.equal(await get("battle-raise").isDisabled(),true);
    }
    await get("battle-raise-close").click();
    assert.equal(await get("battle-raise").isEnabled(),true);
    await get("battle-raise").click();await choices.nth(1).click();
    assert.equal((await sent()).length,3);
    await get("battle-raise").click();
    assert.deepEqual((await sent()).at(-1),{type:"raise",raiseTo:78});
    await update({version:5,min:35,max:10002,stack:9982});
    await get("battle-raise").click();await input.fill("137");
    assert.equal(await slider.inputValue(),"137");
    await slider.press("ArrowRight");assert.equal(await input.inputValue(),"187");
    await slider.press("End");assert.equal(await input.inputValue(),"10002");
    assert.equal((await sent()).length,4);
    report.cases.push("三档比例、实际投入、边界、键盘与非刻度精确输入");
    report.status="passed";
  } catch(error) {
    report.status="failed";
    report.failure=error.stack;
    throw error;
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(output,"battle-action-browser.json"),JSON.stringify(report,null,2)+"\n");
    console.log(report);
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
