// Disposable offline browser profile. Exercise the same file: assets as the desktop bundle.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const root = path.resolve(__dirname, "..");
const home = pathToFileURL(process.env.POKER_ENTRY || path.join(root, "index.html")).href;
const out = process.env.POKER_REPORT_DIR || path.join(root, "reports/scenario-training/ui");
const temp = path.join(root,".work/scenario-browser");
for (const folder of [out,temp]) fs.mkdirSync(folder,{recursive:true});
process.env.TMP = process.env.TEMP = process.env.TMPDIR = temp;
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const report = {offline:true,home,tests:[],layout:[],errors:[],external:[]};
const observe = page => {
  page.setDefaultTimeout(12000);
  page.on("pageerror",error=>report.errors.push(error.message));
  page.on("console",msg=>{if(msg.type()==="error") report.errors.push(msg.text());});
  page.on("request",request=>{if(/^https?:/.test(request.url())) report.external.push(request.url());});
};
async function run(browser) {
  const context=await browser.newContext({offline:true,viewport:{width:390,height:844},hasTouch:true});
  const page=await context.newPage();
  observe(page);
  const $=s=>page.locator(s), click=s=>$(s).click(), shot=name=>page.screenshot({path:path.join(out,name+".png")});
  await page.goto(home);
  await click("#entry-train");
  await $("#training-hub").waitFor();
  assert.equal(await $("#training-scenarios").count(),1,"lobby must have a visible scenario map entry");
  await click("#training-more>summary");await click("#training-build");
  assert.doesNotMatch(await $("#training-setup").innerText(),/可开到|加到/);
  await click("#training-setup-start");
  assert.equal(await $('#training-actions [data-move="raise"]').innerText(),"加注");
  await click('#training-actions [data-move="raise"]');
  await $("#training-feedback").waitFor();
  assert.doesNotMatch(await $("#training-feedback").innerText(),/可开到|加到|3-bet|4-bet/);
  await click("#training-question .training-back-link");
  const original=await page.evaluate(()=>localStorage.getItem(TrainingSession.key));
  await click("#training-scenarios");
  await $("#map").waitFor();
  assert.equal(await $("[data-category]").count(),3);
  await shot("map");
  report.tests.push("首页到地图、旧翻前无推荐尺寸");
  const widths=[[320,568],[390,844],[430,932],[768,1024],[1366,768]];
  const layout=async (screen,sel)=>{
    for(const [width,height] of widths){
      await page.setViewportSize({width,height});
      const target=$(sel).first();
      await target.evaluate(n=>n.scrollIntoView({block:"center"}));
      const box=await target.evaluate(n=>{
        const rect=n.getBoundingClientRect();
        return {overflow:document.documentElement.scrollWidth-innerWidth,height:rect.height,width:rect.width,
          hit:n.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
      });
      report.layout.push({screen,viewport:width,...box});
      assert.ok(box.overflow<=0&&box.hit&&box.width>=44&&box.height>=44,JSON.stringify({screen,width,box}));
      if(width===320||width===1366)await shot(screen+"-"+width);
    }
    await page.setViewportSize({width:390,height:844});
  };
  const exposed=async sel=>{
    // Compare labels separately from adjacent reference frequency and EV cells.
    const txt=await $(sel).evaluate(el=>[...Array.from(el.querySelectorAll("button,th,p,h2,summary,a"),n=>n.innerText),
      ...Array.from(el.querySelectorAll("[title],[aria-label]"),n=>
      (n.title||"")+" "+n.getAttribute("aria-label"))].join(" "));
    assert.doesNotMatch(txt,/加到|加注至|加注\s*[0-9]+(?:\.\d+)?\s*(?:BB|%)|小注|大注|建议全下|raise:/i);
  };
  const backMap=async()=>{
    await click("main a[href='#map']");
    await $("#map").waitFor();
  };
  const chapter=async(id="SRP-BTN-BB")=>{
    if(id==="PF"){await click("[data-category=PF]");await $("#unit").waitFor();return;}
    await click("[data-category='"+id.split("-")[0]+"']");
    await click('[data-family="'+id+'"]');
    await $("#chapter").waitFor();
  };
  const start=async()=>{
    await click("#start");
    await $("#progress").waitFor();
  };
  const end=async()=>{
    await click("#end");await click("#end-confirm");await $("#map").waitFor();
  };
  const next=async()=>{await click("#next");await $("#feedback").waitFor({state:"detached"});};
  const state=()=>page.evaluate(()=>ScenarioState.read());
  await layout("map","[data-category=SRP]");
  assert.equal(await $("#source,[data-pool],[data-heroview],[data-mode]").count(),0);
  await chapter("SRP-BTN-MP");
  await click("[data-heroview='OOP']");
  assert.match(await $("#chapter").innerText(),/你在 LJ/);
  await click("[data-street=turn]");await start();
  assert.match(await $(".felt").innerText(),/我 · LJ/);
  assert.equal(await $(".board .card").count(),4);
  await end();
  await chapter();
  await click("[data-heroview='IP']");
  await click("[data-street=river]");
  await click("[data-count='20']");
  await $("#start").filter({hasText:"20 题"}).waitFor();
  await click("[data-count='10']");
  await layout("chapter","#start");await shot("chapter");
  await start();
  await layout("action","[data-move]");await shot("action");
  report.tests.push("无效标准来源隐藏、九人中位 LJ 转牌、10/20 题切换");
  const seen=new Set();
  for(let i=0;i<10;i++) {
    await $("[data-move]").first().waitFor();
    const r=(await state()).round, q=r.questions[r.index];
    assert.equal(r.index,i);assert(!seen.has(q.questionId));seen.add(q.questionId);
    assert.equal(await $(".board .card").count(),5);
    assert.doesNotMatch(await $("#scene").innerText(),/%|EV|策略内|参考频率/);
    await exposed("#answer");
    const action=$("[data-move]").first();
    await action.focus();
    const then=Date.now();
    await page.keyboard.press("Enter");
    await $("#feedback").waitFor();
    report.feedbackMs??=[];report.feedbackMs.push(Date.now()-then);
    await exposed("#feedback");
    if(i===0){
      await click("#favorite");
      await $("#favorite").filter({hasText:"已收藏"}).waitFor();
      await layout("feedback","#next");
      const table=await $("#feedback table").innerText();
      await click("#learn");
      await $("#back").waitFor();
      assert.equal(await $("table").innerText(),table);
      for(const field of ["modelHash","resultId","heroSeat","nodeId","heroCards","groupingVersion"])assert.ok(new URLSearchParams(new URL(page.url()).hash.slice(7)).has(field));
      await click("#back");await $("#feedback").waitFor();
      assert.equal((await state()).events.length,1);
    }
    await next();
    if(i===2){
      const frozen=await state();
      await backMap();await page.reload();await $("#resume").waitFor();
      await shot("resume");
      await chapter("3BP-BTN-BB");await click("[data-street=river]");await click("#start");
      await $("#switch").waitFor();await click("#resume");
      await $("#progress").waitFor();assert.equal(await $("#progress").innerText(),"第 4 / 10 题");
      assert.deepEqual(await state(),frozen);
    }
  }
  await $("#summary").waitFor();
  assert.equal((await state()).events.length,10);
  await click("#return");await chapter();await click("[data-street=river]");await click("#unit-settings>summary");
  await $("#review").selectOption("original");await start();
  assert.equal((await state()).round.review,true);
  await end();
  report.tests.push("10 题键盘作答、收藏复练、学习同源与返回、3/10 刷新恢复及切换确认");
  await chapter();await click("[data-street=river]");await click("#unit-settings>summary");
  await $("#topic").selectOption("R08");await start();
  assert.deepEqual(await $("[data-move]").allTextContents(),["弃牌","跟注"]);
  assert.equal((await state()).round.questions[0].otherBB,0);
  await shot("all-in");
  await end();
  await chapter();await click("[data-street=river]");await click("#unit-settings>summary");await $("#topic").selectOption("R02");await start();
  for(let i=0;i<9&&!await $("[data-move=raise]").count();i++){
    const id=(await state()).revision;await click("#skip");
    await page.waitForFunction(async rev=>(await ScenarioState.read()).revision>rev,id);
  }
  assert.equal(await $("[data-move=raise]").innerText(),"加注");
  await click("[data-move=raise]");await $("#feedback").waitFor();
  await exposed("#feedback");await shot("raise");await next();await end();
  await chapter();await click("[data-street=flop]");await click("#unit-settings>summary");
  await $("#topic").selectOption("F01");await click("[data-mode=frequency]");
  await start();
  assert.equal(await $(".board .card").count(),3);
  assert.deepEqual(await $(".freq span").allTextContents(),["过牌","下注"]);
  const inputs=$("input[type=number]");
  await inputs.first().fill("68");assert.ok(await $("#submit").isDisabled());
  await inputs.last().fill("33");assert.match(await $("#total").innerText(),/超出 1%/);
  await $("input[type=range]").last().press("ArrowLeft");
  assert.equal(await inputs.last().inputValue(),"32");
  await layout("frequency","#submit");await shot("frequency");
  await click("#submit");await $("#feedback").waitFor();await exposed("#feedback");
  assert.match(await $("#feedback").innerText(),/接近度/);
  await shot("frequency-result");
  await next();await end();
  report.tests.push("全下只弃跟、有加注题跳过与选择、翻牌过牌下注、滑条数字同步与频率合计");
  await chapter("PF");await click("[data-mode=action]");await start();
  let mixed=false,pure=false;
  for(let i=0;i<5;i++){
    await $("[data-move]").first().waitFor();
    const r=(await state()).round,q=r.questions[i];
    const label=q.hand==="KQs"?"call":q.actions.find(a=>a.frequency>0).action;
    await click("[data-move="+label+"]");
    await $("#feedback").waitFor();
    if(q.hand==="KQs"){
      assert.match(await $("#feedback").innerText(),/参考策略采用/);
      assert.match(await $("#feedback").innerText(),/33.9%/);
      await shot("mixed");mixed=true;
    }
    if(q.hand==="AA"){assert.match(await $("#feedback").innerText(),/100.0%/);pure=true;}
    await next();
  }
  assert(mixed&&pure);
  await $("#summary").waitFor();await click("#return");
  report.tests.push("公开案例 KQs 合理混合跟注、AA 纯策略");
  await click("a[href='#records']");await $("details").first().locator("summary").first().click();
  assert.ok(await $("details[open] table").first().isVisible());
  await click("header a[href='#map']");await $("#map").waitFor();
  await click("#lobby");
  await $("#training-hub").waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem(TrainingSession.key)),original);
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(report.external,[]);
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  try {
    report.browser=browser.version();
    await run(browser);
    report.passed=true;
    console.log(JSON.stringify(report));
  } finally {
    fs.writeFileSync(path.join(out,"browser.json"),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
