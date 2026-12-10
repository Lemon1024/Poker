const E=require("../battle/engine"),V=require("../battle/value-release"),Lab=require("../research/v24/range-lab");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const file=p=>fs.readFileSync(p,"utf8"),lab=file("research/v24/range-lab.js");
const scripts=[...file("battle/index.html").matchAll(/script defer src="([^"]+)"/g)].map(x=>x[1]);
const source=scripts.slice(scripts.indexOf("../web/equity.js"),scripts.indexOf("session.js"))
  .map(p=>file(path.resolve("battle",p))).join("\n;\n")+"\n;\n"+lab;
function fixtures(){
  return [6,9].flatMap(size=>{
    let h=E.startHand({stacks:Array(size).fill(200),button:0,sb:1,bb:2,seed:148,handId:"runtime"});
    const out=[],seen=new Set();
    while(!h.finished){
      if(!seen.has(h.street)){
        seen.add(h.street);
        out.push([E.view(h,h.actor),V.roster(1,size,37)[1],114]);
      }
      h=E.act(h,{type:E.legalActions(h).check?"check":"call"});
    }
    return out;
  });
}
async function run({navigate,js}){
  await navigate("battle/index.html");
  const rows=fixtures(),expected=rows.map(a=>Lab.diagnose(...a));
  const digest=x=>crypto.createHash("sha256").update(JSON.stringify(x,(k,v)=>k==="computeTime"?0:
    typeof v==="number"?Math.round(v*1e9)/1e9:v)).digest("hex");
  const own=await js("(()=>{"+lab+"\nreturn "+JSON.stringify(rows)+".map(a=>RangeLab.diagnose(...a))})()");
  const worker=await js("(async()=>{const u=URL.createObjectURL(new Blob(["+JSON.stringify(source+
    "\n;self.onmessage=e=>postMessage(e.data.map(a=>RangeLab.diagnose(...a)));")+
    "],{type:'text/javascript'}));const w=new Worker(u);try{return await new Promise((ok,no)=>{w.onmessage=e=>ok(e.data);w.onerror=e=>no(Error(e.message));w.postMessage("+
    JSON.stringify(rows)+");})}finally{w.terminate();URL.revokeObjectURL(u)}})()");
  assert.equal(digest(own),digest(expected));assert.equal(digest(worker),digest(expected));
  return {cases:rows.length,node:digest(expected),main:digest(own),worker:digest(worker)};
}
module.exports={run,source,fixtures};
if(require.main===module)(async()=>{
  const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright"),{pathToFileURL}=require("node:url");
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  try{
    const p=await browser.newPage({offline:true});
    console.log(await run({navigate:f=>p.goto(pathToFileURL(path.resolve(f)).href),js:s=>p.evaluate(s)}));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
