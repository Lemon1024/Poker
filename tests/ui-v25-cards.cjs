"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");

test("cards",async({page,report})=>{
  const {p,$,goto,click,press,wait,shot,ctx}=await page();
  await goto("equity.html");
  const slot=(group,index)=>p.locator("#"+group+"-preview button").nth(index);
  const deck=card=>$('#deck button[data-card="'+card+'"]');
  const open=async(group,index)=>{await slot(group,index).click();await wait("#picker[open]");};
  const configuration=()=>p.evaluate(()=>[...document.querySelectorAll("#hero-preview button,#villain-preview button,#board-preview button")].map(n=>n.getAttribute("aria-label")));
  const edit=async(group,index,card)=>{
    await open(group,index);
    if(card)await deck(card).click();else await click("#clear-slot");
    await $("#picker").waitFor({state:"hidden"});
    assert.ok(await slot(group,index).evaluate(n=>n===document.activeElement));
  };
  const reject=async(group,index,blocked,available)=>{
    const before=await configuration();
    await open(group,index);
    for(const c of blocked)assert.ok(await deck(c).isDisabled(),c);
    for(const c of available)assert.ok(await deck(c).isEnabled(),c);
    await press("Escape");
    assert.deepEqual(await configuration(),before);
    assert.ok(await slot(group,index).evaluate(n=>n===document.activeElement));
    report.steps.push({group,index,blocked,available,escaped:true});
  };
  await p.evaluate(()=>{
    const original=PokerRunner.start;
    window.requests=[];
    window.workerCount=0;
    const WorkerClass=window.Worker;
    window.Worker=class extends WorkerClass {
      constructor(...args){super(...args);workerCount++;}
    };
    PokerRunner.start=(request,...args)=>{
      requests.push(structuredClone(request));
      return original(request,...args);
    };
  });
  await reject("hero",0,["Ah","Ks","Kh"],["As","Ad","Ac"]);
  await edit("hero",0,"Ad");
  await reject("villain",0,["Ad","Ah","Kh"],["As","Ac"]);
  await click("#sampling-options summary");await $("#simulation-samples").fill("1000");
  await click("#run");await p.waitForFunction(()=>document.querySelector("#job-status").textContent==="计算完成");
  assert.deepEqual((await p.evaluate(()=>requests.at(-1))).hero,["Ad","Ah"]);
  await click("#mode-range");
  await reject("board",2,["As","Qs","Qd","8s","7h","3c"],["2s","Qh","Ac"]);
  await reject("hero",1,["As","Qd","8s","2s","7h","3c"],["Qs","Qh","Qc"]);
  await $("#range-kind").selectOption("weighted");
  assert.equal(await p.locator("#range-list .range-row").count(),1);
  const combo=p.locator("#range-list [data-slot]");
  await combo.nth(0).click();await deck("Kh").click();
  await combo.nth(1).click();await deck("Kd").click();
  const calculate=async expected=>{
    const old=await p.evaluate(()=>requests.length);
    await click("#run");
    await p.waitForFunction(()=>document.querySelector("#job-status").textContent==="计算完成"||!document.querySelector("#feedback").hidden);
    const feedback=await $("#feedback").innerText();
    assert.equal(feedback,"",JSON.stringify(await p.evaluate(()=>requests.at(-1))));
    const requests=await p.evaluate(()=>window.requests),request=requests.at(-1);
    assert.equal(requests.length,old+1);
    assert.deepEqual(request.board,expected);
    assert.equal(new Set([...request.hero,...request.board]).size,request.hero.length+request.board.length);
    assert.match(request.rangeText,/Kh Kd/);
    report.observations.push({mode:request.mode,hero:request.hero,board:request.board,range:request.rangeText});
  };
  await calculate(["Qd","8s","2s","7h","3c"]);
  await edit("board",4,null);
  assert.ok(await $("#save").isDisabled());
  await calculate(["Qd","8s","2s","7h"]);
  await edit("board",3,null);
  await calculate(["Qd","8s","2s"]);
  await edit("board",2,null);
  const n=await p.evaluate(()=>workerCount);
  await click("#run");await wait("#feedback");
  assert.ok(await $("#save").isDisabled());
  assert.equal(await p.evaluate(()=>workerCount),n);
  assert.match(await $("#feedback").innerText(),/公共牌/);
  await shot("missing-flop");
  await edit("board",4,"6s");
  await click("#run");
  assert.match(await $("#feedback").innerText(),/按顺序/);
  assert.equal(await p.evaluate(()=>workerCount),n);
  await edit("board",4,null);
  await edit("board",2,"6d");
  await calculate(["Qd","8s","6d"]);
  await edit("board",3,"6h");
  await calculate(["Qd","8s","6d","6h"]);
  await edit("board",4,"6s");
  await calculate(["Qd","8s","6d","6h","6s"]);
  await shot("exact-suits");
  assert.equal(await p.evaluate(()=>localStorage.getItem("river-notes.history.v1")),null);
  await ctx.close();
}).catch(e=>{console.error(e);process.exitCode=1;});
