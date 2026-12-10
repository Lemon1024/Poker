"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");

test("training-analytics",async({page,report})=>{
  const {p,$,goto,click,wait,shot,ctx}=await page({viewport:{width:390,height:844}});
  await goto("training/scenario.html#unit=SRP-BTN-BB/IP/river");
  await wait("#start");
  await p.evaluate(async()=>{
    const questions=await ScenarioProvider.listQuestions({familyId:"SRP-BTN-BB",heroView:"IP",street:"river"});
    const now=Date.now(),S=ScenarioState;
    const a=S.reduce(S.fresh(),{type:"start",mode:"action",questions:questions.slice(0,1)},0,now-25000);
    const action=S.reduce(a,{type:"submit",answer:a.round.questions[0].actions[0].action},a.revision,now-24000);
    const oldAction={...action.events[0],id:"older-unknown",time:null,question:{...action.events[0].question,datasetId:undefined}};
    const b=S.reduce(action,{type:"start",mode:"frequency",questions:questions.slice(0,1),replace:true},action.revision,now-21000);
    const answer=b.round.questions[0].actions.map((_,i)=>i===0?100:0);
    const frequency=S.reduce(b,{type:"submit",answer},b.revision,now-19000);
    frequency.events.push({...frequency.events[0],id:"repeat-action",review:true,time:now-8000},oldAction);
    frequency.favorites=[frequency.events[0].question.questionId];
    await new Promise((resolve,reject)=>{
      const req=indexedDB.open("river-notes.scenario.v1",1);
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction("progress","readwrite");
        tx.objectStore("progress").put(frequency,"state");
        tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};
      };
    });
  });
  await goto("training/index.html");
  await p.evaluate(()=>{
    const session=TrainingSession,state=session.fresh();
    const q={mode:"open",hero:"BTN",hand:"AA"};
    const event={id:"once",roundId:"synthetic",source:"mixed",rangeVersion:state.rangeVersion,
      question:q,tier:session.grade(q,"raise"),action:"raise",time:Date.now()-10000,elapsedMs:500};
    state.events=[event,{...event,id:"again",time:Date.now()-5000}];
    delete state.storageSchemaVersion;
    localStorage.setItem(session.key,JSON.stringify(state));
  });
  await p.addInitScript(()=>{
    const open=IDBFactory.prototype.open,get=Storage.prototype.getItem;
    IDBFactory.prototype.open=function(name,...args){
      if(window.rejectScenarioRead&&name==="river-notes.scenario.v1")throw Error("synthetic IDB read failure");
      return open.call(this,name,...args);
    };
    Storage.prototype.getItem=function(key){
      if(window.rejectTeachingRead&&key==="river-notes.training.v1")throw Error("synthetic KV read failure");
      return get.call(this,key);
    };
  });
  await goto("profile/index.html");await wait("#profile-analytics");
  await p.waitForFunction(()=>document.querySelector("#analysis-teaching-first")?.textContent==="1");
  const snapshot=()=>p.evaluate(async()=>({scenario:await ScenarioState.read(),storage:{...localStorage}}));
  const before=await snapshot();
  assert.equal(JSON.parse(before.storage["river-notes.training.v1"]).storageSchemaVersion,undefined);
  assert.ok(Object.keys(before.storage).every(k=>!k.startsWith("river-notes.training.v1.before.")));
  assert.equal(await $("#analysis-action-first").innerText(),"2");
  assert.equal(await $("#analysis-frequency-first").innerText(),"1");
  assert.equal(await $("#profile-stars").innerText(),"1");
  assert.match(await $("#profile-analytics").innerText(),/翻前教学|教学档位/);
  await $("#analysis-period").selectOption("last30");
  assert.equal(await $("#analysis-action-first").innerText(),"1");
  assert.deepEqual(await snapshot(),before);
  await shot("last-30-days");
  const reject=async (kind,on)=>{
    await p.evaluate(({kind,on})=>{
      window[kind]=on;
      window.dispatchEvent(new Event("focus"));
    },{kind,on});
  };
  await reject("rejectScenarioRead",true);await wait("#progress-retry");
  assert.match(await $("#analysis-action").innerText(),/暂时无法读取/);
  assert.equal(await $("#analysis-teaching-first").innerText(),"1");
  await shot("scenario-read-failure");
  await p.evaluate(()=>window.rejectScenarioRead=false);
  await click("#progress-retry");await p.waitForFunction(()=>document.querySelector("#analysis-action-first")?.textContent==="1");
  await reject("rejectTeachingRead",true);await wait("#progress-retry");
  assert.match(await $("#analysis-teaching").innerText(),/暂时无法读取/);
  assert.equal(await $("#analysis-action-first").innerText(),"1");
  await p.evaluate(()=>window.rejectTeachingRead=false);
  await click("#progress-retry");await p.waitForFunction(()=>document.querySelector("#analysis-teaching-first")?.textContent==="1");
  await $("#analysis-period").selectOption("all");
  await shot("restored");
  assert.deepEqual(await snapshot(),before);
  report.observations.push({readOnly:true,legacyStorage:true,localFailureIsolation:true,
    firstTeaching:1,actionAll:2,actionLast30:1,firstFrequency:1,favorites:1});
  await ctx.close();
}).catch(e=>{console.error(e);process.exitCode=1;});
