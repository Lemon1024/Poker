// Real file:// storage in a fresh disposable test profile. No user profile is opened.
const {chromium}=require(process.env.POKER_PLAYWRIGHT || "playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");
const work=fs.mkdtempSync(path.join(root,".work","scenario-storage-"));
const output=path.join(process.env.POKER_REPORT_DIR||path.join(root,"reports","scenario-training"),"storage-browser.json");
const entry=path.join(work,"isolated.html");
const scripts=["web/equity","preflop/ranges","preflop/nine-handed-teaching","preflop/library","training/session","battle/config","battle/engine",
  "battle/preflop-policy","battle/review","battle/showdown-policy","battle/board-texture","battle/bluff-policy",
  "battle/opponent-model","battle/response-model","battle/bots","battle/stable-bots","battle/value-bots","battle/value-release",
  "battle/session","data/strategy/catalog","strategy-data/schema","strategy-data/registry","battle/store",
  "training/grading","training/scenario-state","data/training/index","training/strategy-provider"];
fs.writeFileSync(entry,'<!doctype html><meta charset=utf-8><base href="../../training/">'+scripts.map(s=>'<script src="../'+s+'.js"></script>').join(""));
process.env.TEMP=process.env.TMP=process.env.TMPDIR=work;
const launch=()=>chromium.launchPersistentContext(path.join(work,"profile"),{
  headless:true,executablePath:process.env.POKER_BROWSER,offline:true,timeout:15000
});
const errors=[];
async function tab(ctx) {
  const page=await ctx.newPage();
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  await page.goto(pathToFileURL(entry).href);
  return page;
}

async function snapshot(page) {
  return page.evaluate(async()=>{
    const account=await new Promise((resolve,reject)=>{
      const open=indexedDB.open("river-notes.battle");
      open.onsuccess=()=>{
        const db=open.result, request=db.transaction("account").objectStore("account").get("active");
        request.onsuccess=()=>{resolve(request.result);db.close();};
        request.onerror=()=>reject(request.error);
      };
    });
    return {account,legacy:localStorage.getItem(TrainingSession.key)};
  });
}

(async()=>{
  let ctx=await launch();
  try {
    const a=await tab(ctx),b=await tab(ctx);
    await a.evaluate(async()=>{
      const store=await BattleStore.open();
      let account=await store.read();
      account=await store.execute(BattleSession.command(account,"enter",{roomId:1,size:6,mode:"training"}));
      await store.execute(BattleSession.command(account,"start"));
      store.close();
      const old=TrainingSession.fresh();
      TrainingSession.start(old,"mixed");
      TrainingSession.submit(old,"fold");
      TrainingSession.write(old);
    });
    const before=await snapshot(a);
    assert.ok(before.legacy && before.account.session.hand && Number.isInteger(before.account.session.dealRng));
    const start=await a.evaluate(async()=>{
      const questions=await ScenarioProvider.listQuestions({familyId:"SRP-BTN-BB",heroView:"IP",street:"river"});
      const state=await ScenarioState.commit(await ScenarioState.read(),{type:"start",mode:"action",count:10,questions});
      return {revision:state.revision,answer:state.round.questions[0].actions[0].action};
    });
    const compete=page=>page.evaluate(async({revision,answer})=>{
      try {await ScenarioState.commit({revision},{type:"submit",answer});return "saved";}
      catch(e) {return e.code || e.message;}
    },start);
    const results=await Promise.all([compete(a),compete(b)]);
    assert.deepEqual(results.sort(),["saved","stale"]);
    const saved=await b.evaluate(async()=>{
      let state=await ScenarioState.read();
      for(let i=0;i<3;i++) {
        if (i) state=await ScenarioState.commit(state,{type:"submit",answer:state.round.questions[i].actions[0].action});
        state=await ScenarioState.commit(state,{type:"next"});
      }
      return state;
    });
    assert.equal(saved.events.length,3);
    assert.equal(saved.round.index,3);
    assert.equal(await compete(a),"stale");
    const aborted=await a.evaluate(async()=>{
      const state=await ScenarioState.read();
      // Force an IDB abort *after* queuing the real write, in this isolated tab only.
      const original=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args) {
        const request=original.apply(this,args);
        this.transaction.abort();
        return request;
      };
      try {
        await ScenarioState.commit(state,{type:"submit",answer:state.round.questions[3].actions[0].action});
        return false;
      } catch {return true;}
      finally {IDBObjectStore.prototype.put=original;}
    });
    assert.equal(aborted,true);
    assert.deepEqual(await b.evaluate(()=>ScenarioState.read()),saved);
    await ctx.close();
    ctx=await launch();
    const reopened=await tab(ctx);
    assert.deepEqual(await reopened.evaluate(()=>ScenarioState.read()),saved);
    assert.ok(saved.events.every(e=>e.question.datasetId==="camp-custom-hu"&&e.question.datasetVersion==="sc1"));
    const retry=await reopened.evaluate(async()=>{
      const s=await ScenarioState.read();
      return (await ScenarioState.commit(s,{type:"submit",answer:s.round.questions[3].actions[0].action})).events.length;
    });
    assert.equal(retry,4);
    assert.deepEqual(await snapshot(reopened),before);
    assert.deepEqual(errors,[]);
    const report={browser:ctx.browser().version(),offline:true,concurrentResults:results,
      oldTabRejected:true,abortAfterPutRolledBack:true,restoredAfterBrowserRestart:{answers:saved.events.length,
      questionNumber:saved.round.index+1,allFrozenAnswersEqual:true},retryEvents:retry,
      unchanged:["legacy localStorage bytes","battle account including wallet, hand, deck, dealRng, botRng and hand count"],errors};
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(output,JSON.stringify(report,null,2)+"\n");
    console.log(report);
  } finally {await ctx.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
