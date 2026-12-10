"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {pathToFileURL}=require("node:url");
const {createHash}=require("node:crypto");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const home=pathToFileURL(path.resolve(process.env.POKER_ENTRY||"index.html")).href;
const hash=b=>createHash("sha256").update(b).digest("hex");

async function test(name,body) {
  const dir=path.resolve(process.env.POKER_REPORT_DIR||"reports/product-v25/runs/"+name+"-"+Date.now());
  fs.mkdirSync(dir,{recursive:true});
  const save=(file,data)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(data,null,2)+"\n",{flag:"wx"});
  const report={name,started:new Date(),os:os.version(),offline:true,status:"running",external:[],errors:[],console:[],
    requestsFailed:[],shots:[],steps:[],observations:[],failures:[]};
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  report.browser=browser.version();
  const check=(condition,detail)=>{if(!condition)report.failures.push(detail);};
  async function page(options={}) {
    const ctx=await browser.newContext({offline:true,reducedMotion:"reduce",viewport:{width:390,height:844},...options});
    const p=await ctx.newPage();
    p.setDefaultTimeout(9000);
    p.setDefaultNavigationTimeout(30000);
    p.on("request",r=>{if(/^https?:/.test(r.url()))report.external.push(r.url());});
    p.on("requestfailed",r=>report.requestsFailed.push({url:r.url(),error:r.failure()}));
    p.on("pageerror",e=>report.errors.push(e.stack||e.message));
    p.on("console",m=>{if(["warning","error"].includes(m.type()))report.console.push({type:m.type(),text:m.text()});});
    const $=s=>p.locator(s).first();
    const goto=async route=>{report.steps.push({goto:route});await p.goto(new URL(route,home).href);};
    const click=async s=>{report.steps.push({click:s});await $(s).click();};
    const press=async key=>{await p.keyboard.press(key);
      report.steps.push({key,focus:await p.evaluate(()=>{const n=document.activeElement;
        return n.id||n.dataset.testid||n.getAttribute("aria-label")||n.innerText?.slice(0,36)||n.tagName;
      }).catch(()=>"(navigation)")});};
    const shot=async label=>{
      const file=String(report.shots.length+1).padStart(2,"0")+"-"+label+".png";
      const b=await p.screenshot({animations:"disabled"});
      fs.writeFileSync(path.join(dir,file),b,{flag:"wx"});
      report.shots.push({file,sha256:hash(b),url:p.url(),...p.viewportSize(),dpr:await p.evaluate(()=>devicePixelRatio)});
      return file;
    };
    const wait=s=>$(s).waitFor();
    return {p,$,goto,click,press,shot,wait,ctx};
  }
  try{
    await body({page,report,save,check,home});
    assert.deepEqual(report.external,[]);assert.deepEqual(report.errors,[]);
    assert.equal(report.failures.length,0,JSON.stringify(report.failures.slice(0,4)));
    report.status="passed";
  }catch(e){report.status="failed";report.failure=e.stack;throw e;}
  finally{
    report.finished=new Date();
    save(name+".json",report);await browser.close();
    console.log(name,report.status,report.observations.length,"observations",report.failures.length,"failures");
  }
}
module.exports={test,assert,hash};
