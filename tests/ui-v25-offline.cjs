"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");

test("offline",async({page,report})=>{
  const {p,$,goto,click,wait,shot,ctx}=await page();
  await p.addInitScript(()=>{
    const append=HTMLHeadElement.prototype.append;
    HTMLHeadElement.prototype.append=function(...nodes){
      for(const script of nodes){
        if(!(script instanceof HTMLScriptElement)||!script.src.includes("/data/training/")||!window.failureKind)continue;
        if(window.failureKind==="missing")script.src=script.src.replace(/\.js$/,".v25-test-missing.js");
        if(window.failureKind==="invalid")return queueMicrotask(()=>script.dispatchEvent(new Event("load")));
        if(window.failureKind==="timeout")return;
      }
      return append.apply(this,nodes);
    };
  });
  const snapshot=()=>p.evaluate(async()=>({scenario:await ScenarioState.read(),storage:{...localStorage}}));
  const kind=type=>p.evaluate(value=>{window.failureKind=value;},type);
  const chapter=()=>click('[data-family="SRP-BTN-BB"]');
  const river=()=>click("[data-street=river]");
  const map=()=>click("[data-category=SRP]");
  await goto("training/scenario.html#map");await wait("#map");
  const before=await snapshot();
  await kind("missing");await map();await chapter();await river();
  await wait("#retry");assert.match(await $("main").innerText(),/当前设备没有此题包/);
  await shot("missing");assert.deepEqual(await snapshot(),before);
  await kind("invalid");
  await click("#retry");await p.waitForFunction(()=>document.querySelector("main").innerText.includes("题包校验未通过"));
  await shot("invalid");assert.deepEqual(await snapshot(),before);
  await kind("timeout");
  await click("#retry");await wait('main [role=status]');
  await p.waitForFunction(()=>document.querySelector("main").innerText.includes("读取题包超时"),null,{timeout:20000});
  await shot("timeout");assert.deepEqual(await snapshot(),before);
  await kind(null);await click("#retry");await wait("#start");
  await click("#start");await wait("[data-move]");await click("[data-move]");await wait("#feedback");
  const after=await snapshot();
  assert.equal(after.scenario.events.length,1);
  await p.reload();await wait("#feedback");assert.deepEqual(await snapshot(),after);
  await click("#learn");await wait("#back");await click("#back");await wait("#feedback");
  assert.deepEqual(await snapshot(),after);
  await shot("recovered");
  await goto("training/scenario.html#map");await p.reload();await wait("#map");
  await kind("missing");await map();await chapter();await river();await wait("#retry");
  await click('main a[href="#map"]');await wait("#map");
  assert.deepEqual(await snapshot(),after);
  report.observations.push({missing:true,invalid:true,timeout:true,retry:true,returnToMap:true,offlineRound:true,stableAfterReload:true});
  await ctx.close();
}).catch(e=>{console.error(e);process.exitCode=1;});
