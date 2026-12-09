const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url"),{chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const out=process.env.POKER_REPORT_DIR;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
 const page=await browser.newPage({viewport:{width:320,height:740},offline:true}),errors=[];
 page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(8000);
 try{
  await page.goto(new URL("training/scenario.html#map",pathToFileURL(process.env.POKER_ENTRY)).href);
  await page.waitForSelector("#map");
  assert.equal(await page.locator("#source,[data-mode],[data-heroView],[data-pool]").count(),0);
  assert.equal(await page.locator("[data-category]").count(),3);
  const rows=await page.evaluate(async()=>{
    const results=[];
    const ready=async sel=>{
      for(let i=0;i<200;i++){const n=document.querySelector(sel);if(n)return n;await new Promise(r=>setTimeout(r,10))}
      throw Error(location.hash+" "+sel);
    };
    for(const pool of ["SRP","3BP"]){
      (await ready(" [data-category="+CSS.escape(pool)+"]")).click();
      await ready("#chapters");
      const families=[...document.querySelectorAll("[data-family]")].map(n=>n.dataset.family);
      if(families.length!==(pool==="SRP"?6:5))throw Error(pool);
      for(const id of families){
        (await ready("[data-family="+CSS.escape(id)+"]")).click();
        await ready("#chapter");
        for(const heroView of ["IP","OOP"]){
          (await ready("[data-heroview="+heroView+"]")).click();
          for(const street of ["flop","turn","river"]){
            if(document.querySelector("#start,[data-mode]"))throw Error("premature exercise");
            (await ready("[data-street="+street+"]")).click();
            await ready("#start");
            const cell=ScenarioProvider.coverage.find(c=>c.id===[id,heroView,street].join("/"));
            const qs=await ScenarioProvider.listQuestions(cell);
            if(!qs.length||qs.length!==cell.distinctQuestionCount||
               !document.querySelector("[data-mode=action][aria-checked=true]")||
               !!document.querySelector('[data-count="20"]')!==(qs.length>=20)||
               !document.querySelector("#start").textContent.includes("10 题"))throw Error(cell.id);
            results.push([cell.id,qs.length,cell.resultIds]);
            document.querySelector("#unit .navlink").click();await ready("#chapter");
          }
        }
        document.querySelector("#chapter .navlink").click();await ready("#chapters");
      }
      document.querySelector("#chapters .navlink").click();await ready("#map");
    }
    return results;
  });
  assert.equal(new Set(rows.map(r=>r[0])).size,66);
  await page.evaluate(()=>{ScenarioProvider.coverage.find(c=>c.id==="SRP-BTN-BB/IP/turn").distinctQuestionCount=0;location.hash="chapter=SRP-BTN-BB"});
  await page.click("[data-heroview=IP]");await page.waitForSelector("[data-street=turn]:disabled");
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,"coverage.json"),JSON.stringify(rows,null,2));
  console.log("verified",rows.length,"units",rows.reduce((n,r)=>n+r[1],0),"questions and missing-unit fallback");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
