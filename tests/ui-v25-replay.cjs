"use strict";
const {test,assert}=require("./ui-v25-harness.cjs");

test("replay",async({page,report})=>{
  const {p,$,goto,wait,click,shot,ctx}=await page({viewport:{width:320,height:568}});
  const snapshot=()=>p.evaluate(async()=>{
    const db=await BattleStore.open();
    try{return {account:await db.read(),records:await db.history(),storage:{...localStorage}};}
    finally{db.close();}
  });
  await goto("index.html");await click("#entry-play");
  const btn=name=>p.getByRole("button",{name,exact:true});
  await btn("带入 200").click();
  await p.evaluate(()=>{
    localStorage.setItem("poker-battle-fast-motion","on");
    BattleBots.decide=(v,_profile,rngState)=>({rngState,action:{type:v.legal.call?"call":"check"}});
  });
  await btn("开始发牌").click();
  const move='[data-testid=battle-passive]:enabled';
  for(let i=0;i<4;i++){await wait(move);await click(move);}
  await btn("下一手").waitFor();
  const before=await snapshot(),raw=before.records[0];
  assert.equal(raw.board.length,5);
  assert.equal(raw.showdown,true);
  await p.evaluate(()=>{window.replayAiCalls=0;BattleBots.decide=()=>{window.replayAiCalls++;throw Error("AI called from replay");};});
  await btn("整手复盘").click();
  assert.equal(await p.evaluate(()=>document.activeElement.textContent),"整手复盘");
  const details=$('[data-testid=hand-replay]');
  await details.locator("summary").click();
  const select=details.getByRole("combobox",{name:"回放街道"});
  await select.waitFor();
  const lengths=[0,3,4,5],streets=["preflop","flop","turn","river"];
  const expected=await p.evaluate(record=>BattleReplay.project(record),raw);
  for(const bb of [false,true,false]){
    const unit=details.getByRole("button",{name:"以 BB 显示"});
    if((await unit.getAttribute("aria-pressed")==="true")!==bb)await unit.click();
    for(const [i,street] of streets.entries()){
      await select.selectOption(String(i));
      const output=details.locator(".battle-replay-output");
      const cards=await output.locator(":scope>.card-row").first().locator(".playing-card").allTextContents();
      const glyph=id=>["2","3","4","5","6","7","8","9","10","J","Q","K","A"][id>>2]+"♣♦♥♠"[id%4];
      assert.deepEqual(cards,(i===0?raw.hole:raw.board.slice(0,lengths[i])).map(glyph));
      const text=await output.locator(".battle-replay-actions li").allTextContents();
      const actions=expected.streets[i].actions;
      assert.equal(text.length,raw.history.filter(a=>a.street===street).length);
      for(const [j,a] of actions.entries()){
        const amounts=await p.evaluate(({a,bb,rate})=>
          [a.invested,a.callCost,a.pot,a.remaining].map(n=>BattleReplay.format(n,rate,bb)),{a,bb,rate:raw.bb});
        assert.ok(text[j].includes("本次投入 "+amounts[0]+" · 跟注成本 "+amounts[1]));
        assert.ok(text[j].includes("行动后底池 "+amounts[2]+" · 剩余 "+amounts[3]));
      }
      report.observations.push({street,bb,cards,actions:text});
    }
  }
  await details.locator(".battle-replay-settlement").waitFor();
  const seats=await details.locator(".battle-replay-seat").all();
  assert.equal(seats.length,raw.size);
  for(const [i,seat] of seats.entries()){
    const allowed=i===0?raw.hole:raw.shown.find(row=>row.seat===i)?.hole;
    assert.equal(await seat.locator(".playing-card").count(),allowed?.length||0);
  }
  await shot("river");
  assert.deepEqual(await snapshot(),before);
  assert.equal(await p.evaluate(()=>window.replayAiCalls),0);
  await btn("返回牌桌").click();
  await btn("下一手").waitFor();
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.testid),"battle-settlement");
  assert.deepEqual(await snapshot(),before);
  await ctx.close();
}).catch(e=>{console.error(e);process.exitCode=1;});
