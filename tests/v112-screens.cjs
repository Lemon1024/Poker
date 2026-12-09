const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url"),{chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const out=process.env.POKER_REPORT_DIR,entry=pathToFileURL(path.resolve(process.env.POKER_ENTRY||"index.html"));
const before=process.argv.includes("--before"),errors=[],cases=[],models={};
const hash=data=>require("node:crypto").createHash("sha256").update(JSON.stringify(data)).digest("hex");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
 try{
  const p=await b.newPage({offline:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:"reduce"});
  p.setDefaultTimeout(20000);
  p.on("pageerror",e=>errors.push(e.message));
  p.on("request",r=>{if(/^https?:/.test(r.url())) errors.push(r.url())});
  const go=async(url,sel)=>{await p.goto(new URL(url,entry).href);await p.locator(sel).first().waitFor()};
  async function shot(name,wide=true){
   for(const [width,height] of before||!wide?[[390,844]]:[[320,740],[360,800],[390,844],[470,2047],[1366,768]]){
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const info=await p.evaluate(()=>({width:document.documentElement.scrollWidth,scrollY}));
    cases.push({name,width,height,...{scrollWidth:info.width,y:info.scrollY}});
    if(!before)assert.ok(info.width<=width,name+" "+width+" got "+info.width);
    const fixedNav=!before&&["matrix","hub"].includes(name);
    if(fixedNav)await p.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    await p.screenshot({path:path.join(out,name+"-"+width+".png"),fullPage:!fixedNav});
    if(fixedNav){
     if(name==="hub")await p.click("#training-more>summary");
     await p.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
     const target=name==="matrix"?"#preflop-practice":"#training-river-topic";
     assert.ok(await p.locator(target).evaluate(n=>{
       const r=n.getBoundingClientRect(),nav=document.querySelector(".product-nav").getBoundingClientRect();
       return r.top>=0&&r.bottom<=nav.top+1&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
     }),target+" above bottom navigation at "+width);
     await p.screenshot({path:path.join(out,name+"-bottom-"+width+".png")});
     if(name==="hub")await p.click("#training-more>summary");
    }
   }
   await p.setViewportSize({width:390,height:844});
  }
  await go("battle/index.html#lobby",".battle-enter");
  await p.evaluate(()=>{localStorage.setItem("poker-battle-fast-motion","on");BattleBots.decide=(v,p,rngState)=>({rngState,action:{type:v.legal.call?"call":"check"}})});
  await p.locator(".battle-enter:enabled").click();
  await p.getByRole("button",{name:"开始发牌"}).click();
  const raise=p.locator("[data-testid=battle-raise]:enabled");
  await raise.waitFor();await shot("pot",false);await raise.click();await shot("preflop-raise");
  await p.getByTestId("battle-raise-close").click();await p.getByTestId("battle-passive").click();
  await p.waitForFunction(()=>document.querySelectorAll("[data-testid=battle-board] [role=img]").length===3&&document.querySelector("[data-testid=battle-raise]:enabled"));
  await raise.click();await shot("flop-raise");
  await go("training/scenario.html#map","#map");await shot("map");
  if(!before){await p.click("[data-category=SRP]");await shot("chapters")}
  await p.click("[data-family=SRP-BTN-BB]");await p.waitForSelector("[data-street=river]");await shot("chapter");
  if(!before){await p.click("[data-street=river]");await p.waitForSelector("#start");await shot("unit")}
  await go("training/index.html","#training-quick-start");await shot("hub");
  await go("preflop/index.html",".preflop-cell");await p.locator(".preflop-cell").first().click();
  if(before)await p.locator("details:has(#preflop-metadata) summary").click();
  await p.evaluate(()=>scrollTo(0,0));await shot("matrix");
  await go("strategy/index.html","#gto-run");await shot("river-input");
  await p.evaluate(()=>{
   const start=RiverRunner.start;
   RiverRunner.start=(model,opts,cb)=>start(model,opts,msg=>{if(msg.type==="result") window.actual=msg.result;cb(msg)});
  });
  for(const preset of ["equal","weighted"]){
   await p.selectOption("#gto-preset",preset);
   await p.evaluate(()=>{window.actual=null});
   await p.click("#gto-run");
   await p.waitForFunction(()=>window.actual&&document.querySelector("#gto-badge").textContent==="已达标",null,{timeout:90000});
   const data=await p.evaluate(()=>{
    const {model,policy,evaluation,iterations,algorithm,target}=actual,query=createRiverInsights(actual);
    const views=Object.entries(policy).flatMap(([h,hands])=>Object.keys(hands).map(k=>query(h,k)));
    return {model,policy,evaluation,iterations,algorithm,target,views};
   });
   const {model,policy,evaluation,iterations,algorithm,target,views}=data;
   models[preset]={model,iterations,algorithm,target,error:evaluation.pot_fraction,root:evaluation.root_ev,
    infos:views.length,policy:hash(policy),evaluation:hash(evaluation),insights:hash(views)};
   assert.ok(evaluation.pot_fraction<=.001);
   if(preset==="equal"){
    await p.locator("#gto-results").evaluate(n=>n.scrollIntoView());await shot("river-result");
    if(!before){await p.click("#gto-analysis>summary");await shot("river-details");await p.click("#gto-analysis>summary")}
   }
  }
  if(!before)assert.deepEqual(models,JSON.parse(fs.readFileSync(path.join(out,"../before/result.json"))).models);
  assert.deepEqual(errors,[]);
  console.log("passed",cases.length,models.equal.infos,models.weighted.infos);
 }finally{
  fs.writeFileSync(path.join(out,"result.json"),JSON.stringify({cases,models,errors},null,2));
  await b.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
