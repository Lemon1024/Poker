"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");

test("training-loop",async({page,report})=>{
  const {p,$,goto,click,wait,shot,ctx}=await page({viewport:{width:390,height:844}});
  await goto("training/index.html");await wait("#training-quick-start");
  const base=Date.now()-700000;
  await p.evaluate(start=>{
    const S=TrainingSession,state=S.fresh();
    S.start(state,"mixed",undefined,undefined,()=>.5,start);
    const q=state.round.questions[0];
    S.submit(state,S.getSpot(q).actions[0],start+300000);
    assertWrite(S.write(state));
    function assertWrite(ok){if(!ok)throw Error("Cannot seed teaching snapshot");}
  },base);
  await goto("training/scenario.html#unit=SRP-BTN-BB/IP/river");await wait("#start");
  await click("#start");await wait("[data-move]");
  await p.evaluate(async start=>{
    const state=await ScenarioState.read();
    await new Promise((resolve,reject)=>{
      const req=indexedDB.open("river-notes.scenario.v1",1);
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction("progress","readwrite");
        tx.objectStore("progress").put({...state,round:{...state.round,started:start}},"state");
        tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
      };
    });
  },base+100000);
  const saved=()=>p.evaluate(async()=>({teaching:localStorage.getItem("river-notes.training.v1"),scene:await ScenarioState.read()}));
  const before=await saved();
  await goto("training/index.html");await wait("#training-resume");
  assert.equal(await $("#training-resume").getAttribute("href"),"#play");
  assert.equal(await $("#training-other").getAttribute("href"),"scenario.html#play");
  assert.match(await $("#training-resume-info").innerText(),/翻前教学.*1 \/ 10/);
  await shot("latest-answered-and-secondary-resume");
  assert.deepEqual(await saved(),before);
  await click("#training-other");await wait("[data-move]");assert.deepEqual(await saved(),before);
  await click("#end");await click("#end-confirm");await wait("#map");
  await click("[data-category=PF]");await wait("#start");
  await click("#start");
  const snapshot=(await saved()).scene.round;
  for(let i=0;i<snapshot.count;i++){
    await wait("[data-move]");
    await click("[data-move]");await wait("#feedback");
    assert.match(await $("#feedback").innerText(),/仅供参考/);
    await click("#next");
  }
  await wait("#summary");
  assert.match(await $("#scene").innerText(),/本轮仅供参考，暂无可评分数据/);
  const grouped=await $("#scene").innerText();
  assert.equal([...grouped.matchAll(/仅供参考 (\d+)/g)].reduce((sum,row)=>sum+Number(row[1]),0),snapshot.count);
  assert.equal(await $("#summary-review a").count(),0);
  const completed=await saved();await p.reload();await wait("#summary");
  assert.deepEqual(await saved(),completed);
  await shot("public-reference-round");
  await goto("training/scenario.html#unit=SRP-BTN-BB/IP/river");await wait("#start");
  await click("#start");await click("[data-move]");await wait("#feedback");
  await click("#favorite");await wait('#favorite[aria-pressed=true]');
  const frozen=(await saved()).scene.events.at(-1);
  await click("#learn");await wait("#similar:enabled");
  await click("#similar");await wait("#switch");
  assert.ok(await $("#cancel").isVisible());
  await click("#cancel");await wait("#similar:enabled");
  assert.deepEqual((await saved()).scene.events.at(-1),frozen);
  await click("#similar");await click("#switch");await wait("[data-move]");
  const newRound=(await saved()).scene.round;
  assert.equal(newRound.review,false);
  for(const q of newRound.questions){
    assert.equal(q.modelHash,frozen.question.modelHash);
    assert.equal(q.resultId,frozen.question.resultId);
    assert.equal(q.datasetVersion,frozen.question.datasetVersion);
    assert.equal(q.nodeId,frozen.question.nodeId);
    assert.notDeepEqual(q.heroCards.slice().sort(),frozen.question.heroCards.slice().sort());
  }
  await shot("same-source-new-question");
  assert.deepEqual((await saved()).scene.events.at(-1),frozen);
  report.observations.push({primaryResume:"last answered",readOnlyLobby:true,referenceSummary:true,historyPreserved:true,similarSameSource:true});
  await ctx.close();
}).catch(e=>{console.error(e);process.exitCode=1;});
