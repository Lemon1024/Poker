const assert=require("node:assert/strict");
const path=require("node:path"),fs=require("node:fs");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT || "playwright");
const root=path.dirname(process.env.POKER_ENTRY||path.resolve(__dirname,"../index.html"));
const url=pathToFileURL(path.join(root,"preflop/index.html")).href;
const out=process.env.POKER_REPORT_DIR||path.resolve(__dirname,"../reports/v11/browser");
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const b=await chromium.launch({executablePath:process.env.POKER_BROWSER});
  try {
    const p=await b.newPage({offline:true,hasTouch:true,reducedMotion:"reduce"});
    p.setDefaultTimeout(4000);
    const errors=[],q=s=>p.locator(s);
    p.on("pageerror",e=>errors.push(e.message));
    p.on("requestfailed",r=>errors.push(r.url()));
    await p.goto(url);
    assert.equal(await q("#preflop-metadata").count(),0);
    assert.doesNotMatch(await q("body").textContent(),/教学条件与覆盖情况/);
    assert.match(await q("body").innerText(),/翻前教学参考 · 非求解器输出/);
    assert.equal(await q("#preflop-search[type=search]").count(),1);
    assert.equal(await q("#preflop-hand,#preflop-picker,#preflop-source-select,#preflop-import-manager,#preflop-numeric-actions,#preflop-public-quick").count(),0);
    assert.equal(await q("#preflop-hero").inputValue(),"BTN");
    for(const [width,height] of [[320,640],[360,780],[390,844],[430,932],[1366,768]]){
      await p.setViewportSize({width,height});
      for(const size of [6,9]){
        await q('button[data-size="'+size+'"]').tap();
        assert.equal(await q(".preflop-cell").count(),169);
        assert.equal(await q("#preflop-matrix [tabindex='0']").count(),1);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
          [...document.querySelectorAll(".preflop-cell")].every(n=>n.scrollWidth<=n.clientWidth+1 && n.getBoundingClientRect().right<=innerWidth)));
        await q("#position-map summary").tap();
        const seats=await q("#preflop-table button").evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().toJSON()));
        assert.equal(seats.length,size);
        for(const [i,a] of seats.entries()){
          assert.ok(a.width>=44&&a.height>=44);
          for(const c of seats.slice(i+1)) assert.ok(a.right<=c.left||c.right<=a.left||a.bottom<=c.top||c.bottom<=a.top);
        }
        await q("#position-map summary").tap();
        for(const hand of ["AA","AKs","AKo","72o","22","A2s"]){
          const cell=q('[data-hand="'+hand+'"]');
          await cell.tap();
          assert.equal(await cell.getAttribute("aria-selected"),"true");
          assert.match(await q("#preflop-summary").innerText(),new RegExp(hand));
        }
        await q('[data-hand="AA"]').press("ArrowRight");
        await p.keyboard.press("Enter");
        assert.equal(await q(".preflop-cell[aria-selected=true]").innerText(),"AKs");
        await p.evaluate(()=>scrollTo(0,0));
        await p.screenshot({path:path.join(out,'gto-'+size+'-'+width+'.png'),fullPage:true});
      }
    }
    const count=await p.evaluate(()=>{
      let count=0;
      const select=(name,value)=>{const n=document.querySelector("#preflop-"+name);n.value=value;n.dispatchEvent(new Event("change"));};
      for(const size of [6,9]){
        document.querySelector('button[data-size="'+size+'"]').click();
        for(const mode of ["open","vsOpen","vsThreeBet"]){
          document.querySelector('[data-mode="'+mode+'"]').click();
          for(const h of PreflopLibrary.heroOptions(size,mode)){
            select("hero",h);
            for(const v of mode==="open"?[null]:PreflopLibrary.opponentOptions(size,mode,h)){
              if(v) select("opponent",v);
              const spot=PreflopLibrary.getSpot(size,mode,h,v);
              const cells=[...document.querySelectorAll(".preflop-cell")];
              if(cells.length!==169||cells.some((cell,i)=>{
                const a=PreflopLibrary.recommend(spot,PreflopRanges.hands[i]);
                return cell.dataset.hand!==PreflopRanges.hands[i]||cell.dataset.mark!==(a.reachable?a.primary:"outside");
              })) throw Error([size,mode,h,v].join("/"));
              count++;
            }
          }
        }
      }
      return count;
    });
    assert.equal(count,115);
    await p.goto(url+"#datasetId=old&size=9&mode=vsThreeBet&hero=UTG%2B1&opponent=BB&hand=72o");
    await q("#legacy-note").waitFor();
    assert.match(await q("#preflop-summary").innerText(),/未开池/);
    assert.equal(await q("#preflop-practice").isVisible(),false);
    assert.deepEqual(errors,[]);
    console.log(b.version(),count,"nodes, 19435 cell comparisons, five viewports passed");
  } finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
