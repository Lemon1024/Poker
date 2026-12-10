const test=require("node:test"),assert=require("node:assert/strict");
const select=require("../battle/route-r2"),N=require("../tools/river-nodes-v22-r2.cjs");
test("empty and unknown qualities stay V2.1, stable and R1 are isolated",()=>{
  assert.equal(select().bots,N.V);assert.equal(select("stable").bots,require("../battle/stable-bots"));
  assert.equal(select("v21").bots,N.V);assert.equal(select("v22r2x").bots,N.V);
  assert.equal(select("v22r2x").reason,"unknown-quality");
  for(const i of [0,1,2,3]){
    const {h,roster,reads}=N.fixture("fixedExplore",i),v=N.publicView(h,reads),p=roster[v.seat];
    const d=N.R.decide(v,p,513);
    assert.deepEqual(select("v22").bots.decide(v,p,513),d);
    assert.equal(select("v22r2").bots.decide(v,p,513).diagnostic.version,"v22r2");
    assert.deepEqual(select("v22").bots.decide(v,p,513),d);
  }
});
test("live strategies and archived product hosts match V2.1, R1 and R2 freezes, preserve V2.3 and V2.4 hosts, allow only the new V2.5 UI assets",()=>{
  const fs=require("node:fs");
  const hosts=new Set(["battle/session.js","battle/store.js","battle/index.html",
    "android/src/org/rivernotes/poker/MainActivity.java","tools/android_release.py"]);
  const product=require("../reports/product-v23/hashes-after.json");
  const previous=require("../reports/product-v24/hosts-current.json");
  const v24="e2396300000ef8a11af225aa72e63b1f7558ff8b";
  const show=(commit,file)=>require("node:child_process").execFileSync("git",["show",commit+":"+file]);
  const additions={
    "battle/index.html":[['  <script defer src="replay.js"></script>\n','']],
    "android/src/org/rivernotes/poker/MainActivity.java":[
      ['                case "/battle/replay.js":\n',''],
      ['                case "/training/analytics.js":\n','']
    ],
    "tools/android_release.py":[[', "analytics.js"',''],['"replay.js", ','']]
  };
  const acceptLineEndings=(bytes,hash)=>[N.digest(bytes),
    N.digest(Buffer.from(bytes.toString().replace(/\r?\n/g,"\r\n"))),
    N.digest(Buffer.from(bytes.toString().replace(/\r\n/g,"\n")))].includes(hash);
  for (const f of hosts) {
    const archived="reports/product-v24/baseline-v23/"+f+".txt";
    // Local evidence stays outside Git. A fresh checkout uses the pinned V2.3 tree.
    let original;
    if(fs.existsSync(archived))original=fs.readFileSync(archived);
    else {
      const bytes=require("node:child_process").execFileSync("git",["show","a0e3578982351f900c6bbaabd3dec15b3830a197:"+f]);
      original=N.digest(bytes)===product.assets[f]?bytes:Buffer.from(bytes.toString().replace(/\r?\n/g,"\r\n"));
    }
    assert.equal(N.digest(original),product.assets[f],archived);
    assert.ok(acceptLineEndings(show(v24,f),previous[f]),"V2.4 host "+f);
    const changes=additions[f];
    if(!changes){assert.equal(N.digest(fs.readFileSync(f)),previous[f],f);continue;}
    let live=fs.readFileSync(f,"utf8").replace(/\r\n/g,"\n");
    for(const [added,prior] of changes){
      assert.equal(live.split(added).length,2,"V2.5 asset entry "+added);
      live=live.replace(added,prior);
    }
    assert.ok(acceptLineEndings(Buffer.from(live),previous[f]),"unrelated host change "+f);
  }
  for(const dir of ["ai-quality-v21/frozen","ai-quality-v22-r1/hashes-after","ai-quality-v22-r2/hashes-after"]){
    const {inputs}=require("../reports/"+dir+".json");
    for(const [f,hash] of Object.entries(inputs)){
      const source=hosts.has(f)?"reports/product-v23/baseline/"+f+".txt":f;
      assert.equal(N.digest(fs.readFileSync(source)),hash,source);
    }
  }
});
