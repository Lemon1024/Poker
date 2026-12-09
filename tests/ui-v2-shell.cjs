// Isolated, offline Edge. All writes are confined to the test context.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const home = pathToFileURL(process.env.POKER_ENTRY||path.resolve(__dirname, "../index.html")).href;
const out = process.env.POKER_REPORT_DIR || path.resolve(__dirname, "../reports/ui-v2/shell");
fs.mkdirSync(out,{recursive:true});
const log = {time:new Date(),os:require("node:os").version(),errors:[],network:[],layout:[],steps:[]};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  log.browser=browser.version();
  try {
    const context=await browser.newContext({offline:true,reducedMotion:"reduce",viewport:{width:390,height:844}});
    const page=await context.newPage();
    page.setDefaultTimeout(7000);
    page.on("pageerror",e=>log.errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")log.errors.push(m.text())});
    page.on("request",r=>{if(/^https?:/.test(r.url()))log.network.push(r.url())});
    const $=sel=>page.locator(sel);
    const click=sel=>$(sel).click();
    const shot=name=>page.screenshot({path:path.join(out,name+".png")});
    async function ready(){
      await page.waitForFunction(()=>document.querySelector("#home-today")?.textContent!=="—" &&
        document.querySelector("#home-wallet")?.textContent!=="—" && !!document.querySelector("#home-wallet"));
    }
    async function layout(name,sel){
      const r=await page.evaluate(sel=>{
        const targets=Array.from(document.querySelectorAll(sel)).map(n=>{
          const b=n.getBoundingClientRect();
          const points=[[.5,.5],[.1,.1],[.9,.1],[.1,.9],[.9,.9]];
          return {id:n.id||n.textContent.trim(),width:b.width,height:b.height,hit:points.every(([x,y])=>
            n.contains(document.elementFromPoint(b.left+x*b.width,b.top+y*b.height)))};
        });
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth-innerWidth,targets};
      },sel);
      log.layout.push({name,...r});
      assert.ok(!r.overflow && r.targets.length && r.targets.every(t=>t.hit&&t.width>=44&&t.height>=44),JSON.stringify(r));
    }
    await page.goto(home);await ready();
    for(const [width,height] of [[320,640],[768,1024],[1023,860],[1024,860],[1366,768],[1920,1080],[390,844]]){
      await page.setViewportSize({width,height});
      await layout("P01",".home-path,.product-nav a,.home-account");
      if([320,390,1366].includes(width))await shot("P01-"+width);
    }
    assert.equal(await $("#home-today").innerText(),"0");
    assert.equal(await $(".home-path").first().evaluate(n=>getComputedStyle(n).transitionDuration),"0s");
    for(const [id,dest] of [["play","battle/index.html#lobby"],["train","training/index.html"],["learn","preflop/index.html"]]){
      await click("#entry-"+id);
      await page.waitForURL(new URL(dest,home).href);
      log.steps.push(page.url());
      await page.goBack();await ready();
    }
    await click(".home-account");
    await page.waitForFunction(()=>document.querySelector("#profile-count")?.textContent==="0");
    await layout("P03","#profile-edit,#profile-play,.product-nav a");
    await shot("P03-390");
    await $("#profile-edit").focus();await page.keyboard.press("Enter");
    assert.ok(await $("#profile-input").evaluate(n=>document.activeElement===n));
    const username="<b>青竹</b>长昵称测试";
    await $("#profile-input").fill(username);
    await page.evaluate(()=>{window.saveOriginal=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error("quota")};});
    await click("#profile-form button");await shot("save-error");
    assert.equal(await $("#profile-input").inputValue(),username);
    assert.notEqual(await $("#profile-name").textContent(),username);
    assert.match(await $("#profile-save-status").innerText(),/无法保存/);
    await page.evaluate(()=>{Storage.prototype.setItem=window.saveOriginal;window.dispatchEvent(new Event("focus"))});
    await page.keyboard.press("Enter");await page.reload();
    assert.equal(await $("#profile-name").textContent(),username);
    assert.equal(await $("#profile-name b").count(),0);
    log.steps.push("Failed storage write retained draft, retry and reload preserved literal HTML characters");
    await page.evaluate(()=>{
      const nodes=[...document.querySelectorAll("body,body *")].map(n=>[n,parseFloat(getComputedStyle(n).fontSize)]);
      for(const [n,size] of nodes)n.style.fontSize=size*2+"px";
    });
    await click("#profile-edit");await shot("profile-text-200");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    assert.ok(await $("#profile-name").evaluate(el=>{
      const style=getComputedStyle(el);
      return parseFloat(style.lineHeight)>=parseFloat(style.fontSize)*1.2;
    }));
    await page.keyboard.press("Escape");assert.equal(await $("#profile-edit").getAttribute("aria-expanded"),"false");
    await page.goto(home);await ready();assert.equal(await $("#home-name").textContent(),username);
    await click("#entry-train");await click("#training-scenarios");await click("[data-category=SRP]");await click('[data-family="SRP-BTN-BB"]');
    await click('[data-street="flop"]');await click("#start");
    for(let i=0;i<3;i++){await $("[data-move]").first().click();await click("#next");}
    const state=()=>page.evaluate(async()=>{const s=await ScenarioState.read(),r=s.round;
      return [r.id,r.index,s.events.length,r.questions.map(q=>[q.questionId,q.resultId,q.nodeId])];});
    const before=await state();
    assert.deepEqual(before.slice(1,3),[3,3]);
    await page.goto(home);await ready();await shot("resume");
    assert.equal(await $("#home-today").innerText(),"3");
    assert.equal(await $("#home-progress").getAttribute("value"),"3");
    await click("#start-training");await $("[data-move]").first().waitFor();
    assert.deepEqual(await state(),before);
    log.steps.push({restored:before});
    await page.goto(home);await ready();
    await page.evaluate(()=>{localStorage.setItem(TrainingSession.key,"{bad");});
    await page.reload();await $("#progress-retry").waitFor();
    assert.equal(await $("#home-today").innerText(),"—");
    assert.equal(await page.evaluate(()=>localStorage.getItem(TrainingSession.key)),"{bad");
    await shot("progress-error");
    assert.deepEqual(log.errors,[]);assert.deepEqual(log.network,[]);
    log.passed=true;
  } finally {fs.writeFileSync(path.join(out,"shell.json"),JSON.stringify(log,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
