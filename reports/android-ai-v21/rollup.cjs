// Re-run with node reports/android-ai-v21/rollup.cjs after verify-apks.py.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,file),"utf8").replace(/^\uFEFF/,""));
const apk=read("apk-audit-final.json"),saved=read("preservation.json");
const gate=read("../ai-quality-v21/gate.json"),browser=read("browser-final/feedback.json");
assert.equal(gate.verdict,"PASS");
assert.ok(Object.values(gate.gates).every(x=>x===true));
assert.equal(gate.signature,apk.frozen);
assert.ok(apk.assetsIdentical&&apk.matchesOldCertificate&&!apk.release.debuggable);
assert.equal(apk.previousApksIntact,25);
assert.ok(saved.unchangedSnapshot&&!saved.deleted.length&&!saved.missingStatus.length);
for(const [label,n] of [["battle-final",134],["all-final",254]]){
  const log=fs.readFileSync(path.join(__dirname,label+".log"),"utf8");
  for(const [key,count] of Object.entries({pass:n,tests:n,fail:0,skipped:0,cancelled:0}))
    assert.match(log,new RegExp(key+" "+count+"\\b"));
}
assert.deepEqual(browser.errors,[]);assert.deepEqual(browser.external,[]);
assert.equal(new Set(browser.cases.map(x=>x.size+"-"+x.width)).size,8);
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
assert.equal(sum(browser.cases,x=>x.actions),72);
const refs={};
function accepted(dir,stage,mode){
  const root=path.join(__dirname,dir);
  for(const name of fs.readdirSync(root).filter(n=>n.startsWith(stage+"-ai21-")).sort().reverse()){
    const file=[dir,name,"runtime.json"].filter(Boolean).join("/");
    if(!fs.existsSync(path.join(__dirname,file)))continue;
    const x=read(file);
    if(x.status!=="passed")continue;
    assert.ok(x.scenarios.every(s=>s.status==="passed"));
    assert.equal(x.device.api,"35");
    assert.match(x.device.offlineBeforeInstall,/none|null|-1/);assert.match(x.offlineAfterRun,/none|null|-1/);
    for(const key of ["externalRequests","exceptions","missingScreenshots"])assert.deepEqual(x[key]||[],[]);
    assert.equal(x.apks.length,1);
    const a=x.apks[0];
    assert.equal(a.installedSha256,a.sha256);
    if(mode)assert.equal(a.sha256,apk[mode].sha256);
    else assert.equal(a.versionCode,13);
    refs[(dir||"first")+"-"+stage]=file;
    return x;
  }
  throw Error("Missing successful "+dir+" "+stage);
}
const prep=accepted("final","prepare"),upgrade=accepted("final","check","debug");
assert.deepEqual(prep.sample,upgrade.current);
assert.ok(upgrade.unchangedAfterUse&&upgrade.ime.hit&&upgrade.river.matrix===169);
function play(dir){
  const x=accepted(dir,"play","debug"),w=x.worker;
  assert.deepEqual(x.tables.map(t=>t.size),[6,9]);
  if(dir==="final")assert.ok(x.recovered.active);
  assert.ok(x.tables[0].replayPreserved&&x.tables[0].staleRejected&&x.tables[1].challengePrivate);
  const feedback=x.tables.map(t=>{
    const expected=t.history.filter(h=>["check","fold"].includes(h.type));
    const key=r=>[r.index,r.seat,r.type];
    assert.deepEqual(t.shown.map(key),expected.map(key));
    assert.ok(t.shown.every(r=>r.painted&&r.visible&&!r.chips&&r.cards===Number(r.type==="fold")&&r.caption===r.live));
    const counts={};
    for(const role of ["hero","bot"])for(const type of ["check","fold"]){
      const n=t.shown.filter(y=>(y.seat===0)===(role==="hero")&&y.type===type).length;
      assert.ok(n>0);
      counts[role+"-"+type]=n;
    }
    return {size:t.size,mode:t.mode,count:expected.length,...counts};
  });
  assert.equal(x.cash.length,2);assert.equal(x.short.length,4);
  assert.ok(x.cash.every(t=>t.rows.length===6));
  for(const c of x.short){
    assert.equal(c.rows.length,18);assert.deepEqual([...new Set(c.rows.map(r=>r.room))],[1,2,3,4,5,6]);
    assert.ok(c.rows.every(r=>sum(r.net,n=>n)===0));
  }
  assert.equal(w.main,0);assert.ok(w.changes>0&&!w.classes.fallback);
  assert.equal(w.decisions,sum([...x.tables,...x.cash,...x.short],c=>c.workerCalls));
  assert.equal(w.decisions,sum(Object.values(w.streets),n=>n));
  return {hands:x.tables.length+sum([...x.cash,...x.short],t=>t.rows.length),feedback,decisions:w.decisions,changedVsStable:w.changes,streets:w.streets,classes:w.classes,ms:w.ms};
}
function native(dir){
  const x=accepted(dir,"release","release");
  assert.ok(x.releaseSettlement&&x.nativeActions.some(p=>p.label==="弃牌"));
  assert.ok(!x.commands.some(r=>r.argv.includes("forward")));
  const xml=fs.readFileSync(path.resolve(__dirname,path.dirname(refs[(dir||"first")+"-release"]),"settled.xml"),"utf8");
  assert.match(xml,/你，[^"]*已弃牌/);assert.match(xml,/本手结束/);
  if(dir==="user"){
    assert.equal(x.cleanInstall,true);
    assert.equal(x.webview.build,"user");assert.equal(x.webview.systemDebug,"0");assert.equal(x.webview.socket,false);
  }
  return {device:x.device.avd,cleanInstall:x.cleanInstall,webview:x.webview,settled:x.releaseSettlement};
}
const summary={refs,release:apk.release,first:play(""),final:play("final"),native:[native(""),native("final"),native("user")]};
fs.writeFileSync(path.join(__dirname,"summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log("PASS",refs,summary.final,summary.native);
