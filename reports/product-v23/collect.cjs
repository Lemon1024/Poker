// Summarize actual run receipts. Failed attempts remain part of the transcript.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const dir=__dirname,runs=path.join(dir,"runs");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const save=(name,value)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value,null,2)+"\n");
const sha=data=>crypto.createHash("sha256").update(data).digest("hex");
const manifest=read(path.join(dir,"hashes-after.json"));
const browser=["battle-access","battle-action","battle","battle-cashflow","battle-feedback","battle-layout","battle-reveal-all","battle-river","battle-river-hand-editor","battle-settlement","battle-settlement-dock","battle-worker","battle-worker-r1","battle-audio","local-river"];
const oldViews={battle:[[1200,840],[320,840],[1280,720]],"battle-access":[[390,844]],"battle-action":[[390,844]],
 "battle-cashflow":[[390,844]],"battle-feedback":[[390,940],[320,940],[768,940],[1366,900]],"battle-river":[[1280,720]],
 "battle-settlement":[[390,844],[320,568],[1366,768]],"battle-worker":[[1280,720]],"battle-worker-r1":[[1280,720]],
 "local-river":[[390,840],[320,840],[768,840]],idb:[[1280,720]]};
const all=[],latest={},logs=[],screens=path.join(dir,"viewport-screenshots");
for(const name of fs.readdirSync(runs).sort()){
  const folder=path.join(runs,name),file=path.join(folder,"run.json");
  assert.ok(fs.existsSync(file),"unfinished run "+name);
  const {resources,...rec}=read(file),raw=fs.readFileSync(path.join(folder,"output.log"));
  assert.equal(sha(raw),rec.logHash);
  rec.folder="runs/"+name;rec.resourcesSHA256=sha(JSON.stringify(resources));
  rec.currentAssets=Object.entries(manifest.assets).every(([p,h])=>resources[p]===h);
  const native=path.join(folder,"android-product.json"),result=path.join(folder,"browser.json");
  if(fs.existsSync(native)){
    const r=read(native);rec.browser=r.starts?.[0]?.webview;rec.viewports=[r.viewport];rec.scenarios=r.scenarios;
  } else if(fs.existsSync(result)){
    const r=read(result);rec.browser=r.browser;rec.viewports=r.checks.map(c=>[c.width,c.height]);rec.checks=r.checks.length;
  } else if(oldViews[rec.name] || rec.name==="battle-layout"){
    rec.browser="Edge 158.0.4370.61";rec.viewports=oldViews[rec.name]||[];
    if(rec.name==="battle-layout" && fs.existsSync(path.join(folder,"battle-layout-browser.json"))){
      const r=read(path.join(folder,"battle-layout-browser.json"));rec.browser=r.browser;
      rec.viewports=r.viewports.map(c=>[c.width,c.height]);
    }
  }
  if(rec.name==="battle-worker-r1") rec.environment={POKER_AI_QUALITY:"v22"};
  if(rec.name==="idb") rec.environment={POKER_BATTLE_DB_BROWSER:"1"};
  all.push(rec);latest[rec.name]=rec;
  logs.push("=== "+name+" ===\n"+JSON.stringify(rec)+"\n"+raw.toString("utf8")+"\n");
}
const required=[...browser,"battle-node","full-node","idb","build-debug","asset-audit","android-runtime","audio-unit","river-unit","reveal-unit"];
for(const key of required) {
  assert.equal(latest[key]?.exit,0,key);
  if(browser.includes(key)||["battle-node","full-node","android-runtime","asset-audit","build-debug"].includes(key))
    assert.ok(latest[key].currentAssets,key+" requires current assets");
}
const result=(key,file)=>read(path.join(dir,latest[key].folder,file));
const android=result("android-runtime","android-product.json");
assert.equal(android.status,"passed");assert.equal(android.apks[0].installedSha256,read(path.join(dir,"android-offline-audit.json")).sha256);
assert.equal(result("battle-river","battle-river-browser.json").paidLinkIdentical,true);
for(const key of ["battle-settlement-dock","battle-river-hand-editor","battle-audio","android-runtime"]){
  const src=path.join(dir,latest[key].folder);
  for(const img of fs.readdirSync(src).filter(f=>f.endsWith(".png"))) fs.copyFileSync(path.join(src,img),path.join(screens,img));
}
for(const [name,tests] of Object.entries({
 "reveal-all":["reveal-unit","battle-reveal-all","battle-cashflow","battle-settlement-dock","battle-access","idb","android-runtime"],
 "river-hand-editor":["river-unit","battle-river-hand-editor","battle-river","local-river","android-runtime"],
 audio:["audio-unit","battle-audio","battle-feedback","battle-worker","battle-worker-r1","asset-audit","android-runtime"]
})){
  save(name+"-test-results.json",{status:"PASS",counting:"Node test cases, browser files counted as suites. Overlapping coverage is not summed.",
    runs:tests.map(t=>latest[t]),browser:result(tests[1],"browser.json")});
}
save("test-index.json",{browserSuites:browser.length,browser,latest,all});
fs.writeFileSync(path.join(dir,"test-results.log"),logs.join("\n"));
console.log({attempts:all.length,browserSuites:browser.length,screens:fs.readdirSync(screens).length,passed:latest["full-node"].passed});
