const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const dir=process.env.POKER_REPORT_DIR||path.resolve(__dirname,"../reports/v11/study");
fs.mkdirSync(dir,{recursive:true});
const entry=process.env.POKER_ENTRY||path.resolve(__dirname,"../index.html");
const report={layouts:[],hands:[],errors:[],external:[],checks:[]};
async function run(){
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  report.browser=browser.version();
  try{
    const ctx=await browser.newContext({offline:true,hasTouch:true,reducedMotion:"reduce"});
    const p=await ctx.newPage();
    const el=id=>p.locator("#preflop-"+id);
    const shot=name=>p.screenshot({path:path.join(dir,name+".png")});
    p.on("pageerror",e=>report.errors.push(e.message));
    p.on("request",r=>{if(/^https?:/.test(r.url()))report.external.push(r.url());});
    await p.goto(pathToFileURL(path.resolve(path.dirname(entry),"preflop/index.html")).href);
    p.setDefaultTimeout(6000);
    await p.locator(".preflop-cell").first().waitFor();
    for(const [width,height] of [[390,844],[1366,768],[430,932],[360,780],[320,640]]){
      await p.setViewportSize({width,height});
      const geom=await p.evaluate(()=>{
        const m=document.querySelector("#preflop-matrix"),r=m.getBoundingClientRect();
        const cells=[...m.querySelectorAll("button")];
        return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scroll:document.documentElement.scrollWidth,
          left:r.left,right:r.right,top:r.top,rows:m.children.length,cells:cells.length,
          tabStops:cells.filter(c=>c.tabIndex===0).length,overflow:cells.filter(c=>c.scrollWidth>c.clientWidth+1).map(c=>c.dataset.hand)};
      });
      report.layouts.push(geom);
      await shot("P02-"+width);
      assert.ok(geom.scroll<=width&&geom.left>=0&&geom.right<=width+0.5);
      assert.equal(geom.rows,13);assert.equal(geom.cells,169);assert.equal(geom.tabStops,1);
      assert.deepEqual(geom.overflow,[]);
    }
    assert.equal(await p.locator("#preflop-search[type=search]").count(),1);
    assert.equal(await p.locator("#preflop-picker,#preflop-hand,#preflop-source-select,#preflop-import-file,#preflop-compare,#preflop-numeric-actions").count(),0);
    const cells=p.locator(".preflop-cell");
    const all=await cells.allTextContents();
    assert.deepEqual(all,require("../preflop/ranges.js").hands);
    for(const [index,hand] of all.entries()){
      const option=cells.nth(index);
      await option.tap();
      const result=await option.evaluate(b=>({
        hand:b.dataset.hand,selected:b.getAttribute("aria-selected"),
        label:b.getAttribute("aria-label"),detail:document.querySelector("#preflop-summary").textContent
      }));
      report.hands.push(result);
      assert.equal(result.selected,"true");
      assert.ok(result.detail.startsWith(hand)&&result.label.includes(hand)&&result.label.includes("首选"));
    }
    await cells.last().focus();
    await p.keyboard.press("ArrowLeft");
    await p.keyboard.press("Enter");
    assert.equal(await p.locator(".preflop-cell[aria-selected=true]").getAttribute("data-hand"),"32o");
    report.checks.push("320px all 169 cells via touch, roving keyboard and screen-reader labels");
    await p.locator('.preflop-size button[data-size="9"]').tap();
    await p.locator("#position-map summary").tap();
    await p.locator('#preflop-table [data-position="UTG+1"]').tap();
    assert.equal(await el("hero").inputValue(),"UTG+1");
    assert.equal(await p.locator('#preflop-table [data-position="BB"]').isDisabled(),true);
    await shot("nine-seat-map-320");
    await p.locator("#position-map summary").tap();
    await p.locator('[data-mode="vsThreeBet"]').tap();
    await el("opponent").selectOption("LJ");
    assert.equal(await el("matrix").locator('[data-mark="missing"]').count(),0);
    assert.equal(await cells.last().getAttribute("data-mark"),"outside");
    assert.ok(await el("practice").isHidden());
    await shot("nine-response-320");
    report.checks.push("9-max seat map, unavailable positions, open reachability, no six-max practice");
    await p.addScriptTag({url:pathToFileURL(path.resolve(path.dirname(entry),"preflop/strategy-data.js")).href});
    const fixtures=require("./play-learn-fixtures.cjs");
    const sample=fixtures.dataset();
    fixtures.setCombo(sample.nodes[0],["2s","2d"],1,[0.00001,0.99999,0,0],[0,null,0,1]);
    const stored=()=>p.evaluate(()=>PreflopStrategyData.createRepository().list());
    await p.evaluate(data=>PreflopStrategyData.createRepository().save(data),sample);
    assert.deepEqual(await stored(),[sample]);
    const details=await p.evaluate(data=>PreflopStrategyData.handDetail(data,data.nodes[0].id,"22"),sample);
    assert.equal(details.actions.fold.frequency,.00001);
    assert.equal(details.actions.call.ev,null);
    report.checks.push("synthetic tiny frequency and missing EV remain distinct");
    const invalid=fixtures.dataset(),wrongRef=fixtures.dataset();
    fixtures.combo(invalid.nodes[0],["As","Ks"]).actions[0].frequency=0.91;
    wrongRef.nodes[0].combos[0].actions[0].id="missing";
    for(const [name,data] of [["size",{...sample,label:"a".repeat(8388609)}],["schema",{...sample,schemaVersion:42}],["frequency",invalid],["id",wrongRef],["abort",fixtures.dataset()]]){
      const refused=await p.evaluate(async ({name,data})=>{
        const original=IDBObjectStore.prototype.put;
        if(name==="abort")IDBObjectStore.prototype.put=function(...args){const req=original.apply(this,args);this.transaction.abort();return req;};
        try {await PreflopStrategyData.createRepository().save(data);return false;}
        catch {return true;}
        finally {IDBObjectStore.prototype.put=original;}
      },{name,data});
      assert.ok(refused);
      assert.deepEqual(await stored(),[sample]);
      assert.equal(await el("hero").inputValue(),"UTG+1");
      report.checks.push(name+" rejected, saved dataset and teaching view unchanged");
    }
    await p.setViewportSize({width:390,height:844});
    await p.goto(pathToFileURL(entry).href);
    const js=expr=>p.evaluate(expr);
    js.tap=selector=>p.locator(selector).first().tap();
    js.select=(selector,value)=>p.locator(selector).selectOption(value);
    await require("./preflop-ui.cjs")(js,expr=>p.waitForFunction(expr));
    report.checks.push("preflop-ui.cjs six and nine-seat teaching, positions and action tiers");
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
  }finally{
    fs.writeFileSync(path.join(dir,"study.json"),JSON.stringify(report,null,2));
    await browser.close();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
