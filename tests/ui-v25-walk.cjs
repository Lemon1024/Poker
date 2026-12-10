"use strict";
const {assert}=require("./ui-v25-harness.cjs");
// Same routes and saved synthetic rounds for state, layout, keyboard and accessibility checks.
module.exports=async function walk({page,report,check},inspect,mode){
  const keys=mode==="keyboard";
  const {p,$,goto,click,press,wait,shot,ctx}=await page();
  const see=async(id,sel,variant="")=>{
    await wait(sel);await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await inspect({p,$,press,click,report,check,shot,ctx,id,variant,sel});
  };
  async function tabTo(loc){
    await loc.waitFor();
    for(let i=0;i<100;i++){
      if(await loc.evaluate(el=>el===document.activeElement)){
        const focus=await loc.evaluate(n=>{
          const r=n.getBoundingClientRect(),x=r.left+r.width/2;
          return {label:n.id||n.dataset.testid||n.textContent.slice(0,20),visible:n.matches(":focus-visible"),
            clear:[.25,.5,.75].some(y=>n.contains(document.elementFromPoint(x,r.top+r.height*y)))};
        });
        report.steps.push({focus});check(focus.visible&&focus.clear,{focus,url:p.url()});return;
      }
      await press("Tab");
    }
    throw Error("Unreachable by Tab: "+loc);
  }
  async function act(s,key="Enter"){
    const loc=typeof s==="string"?$(s):s;
    if(keys){await tabTo(loc);await press(key);}
    else if(typeof s==="string")await click(s);
    else {report.steps.push({click:String(loc)});await loc.click();}
  }
  const btn=name=>p.getByRole("button",{name,exact:true});
  const battleState=()=>p.evaluate(async()=>{const db=await BattleStore.open();try{return await db.read();}finally{db.close();}});
  const sceneState=()=>p.evaluate(()=>ScenarioState.read());
  const open=async id=>{await goto("index.html");await wait("#entry-"+id);await act("#entry-"+id);};
  await goto("index.html");await see("P01","#entry-play");
  await act(".home-account");await see("P03","#profile-edit");
  await act("#profile-edit","Space");
  await wait("#profile-input");
  const name="训练测试甲乙丙丁戊己庚辛壬癸子丑";
  if(keys){await press("Control+a");await p.keyboard.insertText(name);await press("Enter");}
  else {await $("#profile-input").fill(name);await click("#profile-form button");}
  await p.waitForFunction(n=>document.querySelector("#profile-name").textContent===n,name);
  await see("P03","#profile-save-status","saved");
  await act("#profile-edit");await press("Escape");
  assert.equal(await $("#profile-edit").getAttribute("aria-expanded"),"false");
  await act("#profile-avatar-edit");await see("P03","#avatar-cancel","avatar");
  if(mode!=="dialogs")await press("Escape");await p.waitForFunction(()=>document.activeElement.id==="profile-avatar-edit");
  await act("#profile-avatar-edit");await act('#avatar-options button[aria-pressed=false]');await act("#avatar-save");
  await $("#avatar-dialog").waitFor({state:"hidden"});assert.match(await $("#profile-save-status").innerText(),/头像已保存/);
  await open("learn");await see("P02",".preflop-cell");
  await act('[data-size="9"]');await act('[data-mode=vsThreeBet]');
  await act("#hand-chooser summary");await wait("#preflop-search");
  if(keys){
    await tabTo($("#preflop-search"));await p.keyboard.type("KQs");await act("#hand-options button:visible");
    assert.equal(await $(".preflop-cell[aria-selected=true]").textContent(),"KQs");
    await tabTo($(".preflop-cell[tabindex='0']"));await press("ArrowRight");await press("Space");
    assert.equal(await $("#preflop-summary").innerText().then(t=>t.startsWith("KJs")),true);
    await shot("grid-focus");
  }
  await see("P02","#hand-options","picker");
  await open("train");await see("P04","#training-scenarios");
  await act("#training-scenarios");await see("P05","#map");
  await act("[data-category=SRP]");await act('[data-family="SRP-BTN-BB"]');await act("[data-street=river]");
  await see("P06","#start");
  await act("#start");await see("P07","[data-move]");
  await act("[data-move]");await see("P08","#feedback");
  await act("#learn");await see("P13","#back");const stored=await sceneState();
  await act("#back");await wait("#feedback");assert.deepEqual(await sceneState(),stored);
  await act("#next");await wait("[data-move]");await act("#end");await act("#end-confirm");await wait("#map");
  await act("[data-category=SRP]");await act('[data-family="SRP-BTN-BB"]');await act("[data-street=river]");
  if(keys){await tabTo($("[data-mode=action]"));await press("ArrowRight");}
  else await act("[data-mode=frequency]");
  await wait('[data-mode=frequency][aria-checked=true]');await act("#start");await see("P09","#submit");
  const fields=p.locator(".freq input[type=number]"),q=(await sceneState()).round.questions[0];
  const worst=q.actions.reduce((k,a,i)=>a.frequency<q.actions[k].frequency?i:k,0);
  assert.ok(await $("#submit").isDisabled());
  for(let i=0;i<q.actions.length;i++){
    if(keys){await tabTo(fields.nth(i));await p.keyboard.type(i===worst?"100":"0");}
    else await fields.nth(i).fill(i===worst?"100":"0");
  }
  assert.ok(await $("#submit").isEnabled());await act("#submit");await wait("#feedback");
  await act("#favorite");await wait('#favorite[aria-pressed=true]');await act("#next");await wait("#submit");
  await act("#end");await act("#end-confirm");await wait("#map");await act('a[href="#review"]');
  await see("P15","#repeat");await act('a[href="#favorites"]');await wait('a[href="#favorites"][aria-current]');
  await act("#repeat");await wait("#submit");
  for(let i=0;i<q.actions.length;i++){
    if(keys){await tabTo(fields.nth(i));await p.keyboard.type(i===worst?"100":"0");}
    else await fields.nth(i).fill(i===worst?"100":"0");
  }
  await act("#submit");await act("#next");await see("P14","#summary");
  const end=await sceneState();assert.equal(end.events.length,3);assert.equal(end.events.at(-1).review,true);
  await open("play");await btn("带入 200").waitFor();await see("P10","#battle-app");
  await act(btn("带入 200"));await btn("开始发牌").waitFor();
  await p.evaluate(()=>{BattleBots.decide=(v,_profile,rngState)=>({rngState,action:{type:v.legal.call?"call":"check"}});});
  await act(btn("开始发牌"));
  const raise='[data-testid=battle-raise]:enabled';await see("P11",raise);
  const before=await battleState();
  await act(".battle-seat-button");await wait(".battle-drawer[open]");
  if(mode==="dialogs")await see("P11",".battle-drawer[open]","seat");
  else await press("Escape");
  await act('[data-testid=battle-pot-details]');await wait(".battle-drawer[open]");
  if(mode==="dialogs")await see("P11",".battle-drawer[open]","pot");
  else await press("Escape");
  await act(raise);await see("P11","[data-testid=battle-raise-input]","amount");
  await act("[data-testid=battle-all-in]");await see("P11","dialog[open]","confirm");
  if(mode!=="dialogs")await press("Escape");
  await act("[data-testid=battle-raise-close]");assert.deepEqual(await battleState(),before);
  await act("[data-testid=battle-fold]:enabled");await btn("下一手").waitFor();await see("P12",".battle-table-stage");
  const paid=await battleState();assert.equal(paid.hands,1);
  await act(btn("整手复盘"));await btn("返回牌桌").waitFor();
  await see("P12","#battle-app","review");
  if(keys){
    await act('[data-testid=hand-replay] summary');
    const unit=btn("以 BB 显示");
    await act(unit,"Space");
    assert.equal(await unit.getAttribute("aria-pressed"),"true");
    await act('[data-testid=hand-replay] summary');
  }
  await act(btn("返回牌桌"));await btn("下一手").waitFor();assert.deepEqual(await battleState(),paid);
  await ctx.close();
};
