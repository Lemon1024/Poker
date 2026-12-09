/* Isolated, offline UI V2 table acceptance. No access to the user's browser profile. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const layout = require("../battle/table-layout.js");
const dir = process.env.POKER_REPORT_DIR || path.resolve(__dirname,"../reports/ui-v2/battle");
const entry = pathToFileURL(path.join(path.dirname(process.env.POKER_ENTRY||path.resolve(__dirname,"../index.html")),"battle/index.html")).href;
fs.mkdirSync(dir,{recursive:true});
const results = {errors:[],external:[],geometry:[],tables:[],dom:[]};

function gap(a,b) {
  return Math.max(a.x-b.x-b.w,b.x-a.x-a.w,a.y-b.y-b.h,b.y-a.y-a.h);
}
function verify(boxes,w,h) {
  let minimum=Infinity;
  for (const [i,a] of boxes.entries()) {
    assert.ok(a.x>=-.05 && a.y>=-.05 && a.x+a.w<=w+.05 && a.y+a.h<=h+.05,JSON.stringify(a));
    for(const b of boxes.slice(i+1)) {
      minimum=Math.min(minimum,gap(a,b));
      assert.ok(gap(a,b)>=5.95,JSON.stringify({a,b}));
    }
  }
  return minimum;
}
function pure(size) {
  const slots=Array.from({length:size},(_,i)=>layout.forSeat(size,i).portrait);
  for(let d=0;d<size;d++) {
    const roles=slots.map((_,i)=>layout.role(size,i,d));
    assert.equal(new Set(roles).size,size);
    assert.deepEqual([0,1,2].map(i=>roles[(d+i)%size]),["BTN","SB","BB"]);
    assert.ok(slots.slice(1).every(s=>s.seat[1]<slots[0].seat[1]));
  }
  for(const [w,h,s,c,b,m,hero,hand,board,pot] of [
    [296,440,[64,72],[36,24],[46,24],[20,18],[88,44],[70,44],[146,40],[80,32]],
    [366,440,[64,72],[36,24],[46,24],[20,18],[88,44],[78,50],[186,47],[80,32]],
    [600,520,[72,80],[44,30],[56,28],[22,20],[104,48],[92,60],[246,62],[106,36]],
    [960,560,[92,86],[44,30],[74,32],[24,22],[128,56],[100,64],[254,64],[128,40]]
  ]) {
    const height=h+(size===9?100:0);
    const box=([x,y],[width,heightPx])=>({x:x*w/100-width/2,y:y*height/100-heightPx/2,w:width,h:heightPx});
    const boxes=slots.flatMap((a,i)=>[box(a.seat,i?s:hero),box(a.cards,i?c:hand),box(a.bet,b),box(a.dealer,m)]);
    boxes.push(box([50,size===6?47:46],board),box([50,size===6?57.6:55],pot));
    results.geometry.push({size,w,height,boxes:boxes.length,gap:verify(boxes,w,height),buttons:size});
  }
}

async function dom(page,size,width,height) {
  await page.setViewportSize({width,height});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const r=await page.evaluate(()=>{
    const rect=e=>e.getBoundingClientRect();
    const stage=document.querySelector(".battle-table-stage");
    const table=rect(stage);
    const boxes=[...stage.querySelectorAll(".battle-anchor,.battle-card-row-board,.battle-table-pot")].map(e=>{
      const b=rect(e);
      return {name:e.dataset.testid+":"+(e.dataset.seat||""),x:b.x-table.x,y:b.y-table.y,w:b.width,h:b.height};
    });
    const misses=[];
    const buttons=[...stage.querySelectorAll("button"),...document.querySelectorAll(".battle-action-row button")];
    for (const el of buttons) {
      el.scrollIntoView({block:"center",behavior:"instant"});
      const b=rect(el);
      if(b.width<44||b.height<44) misses.push(el.outerHTML.slice(0,80));
      for(const [x,y] of [[.5,.5],[.12,.12],[.88,.12],[.12,.88],[.88,.88]]) {
        if (!el.contains(document.elementFromPoint(b.x+b.width*x,b.y+b.height*y))) misses.push([el.textContent,x,y]);
      }
    }
    window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"});
    const clearance=rect(document.querySelector(".battle-table-footer")).top-rect(stage).bottom;
    window.scrollTo({top:0,behavior:"instant"});
    return {w:table.width,h:table.height,boxes,misses,clearance,overflow:document.documentElement.scrollWidth-innerWidth,
      avatars:[...stage.querySelectorAll("img")].map(img=>[img.getAttribute("src"),img.naturalWidth]),
      dpr:devicePixelRatio};
  });
  results.dom.push({size,width,height,...r});
  assert.equal(r.boxes.length,size*4+2);
  r.gap=verify(r.boxes,r.w,r.h);
  results.dom.at(-1).gap=r.gap;
  assert.equal(r.overflow,0);
  assert.deepEqual(r.misses,[]);
  assert.ok(r.clearance>=0);
  assert.equal(new Set(r.avatars.map(x=>x[0])).size,size);
  assert.ok(r.avatars.every(x=>x[1]));
}
async function run(browser,size) {
  const context=await browser.newContext({offline:true,viewport:{width:390,height:844},reducedMotion:"reduce"});
  const page=await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror",err=>results.errors.push(err.message));
  page.on("request",req=>{if (/^https?:/.test(req.url())) results.external.push(req.url());});
  const shot=name=>page.screenshot({path:path.join(dir,name+".png")});
  const btn=name=>page.getByRole("button",{name,exact:true});
  const enabled=id=>page.locator('[data-testid="battle-'+id+'"]:enabled');
  const state=()=>page.evaluate(async()=>{
    const db=await BattleStore.open();
    try {return await db.read();} finally {db.close();}
  });
  await page.goto(entry);
  await page.getByLabel("桌型").selectOption(String(size));
  if (size===6) {
    assert.equal(await page.locator(".room-row input:disabled").count(),5);
    await shot("P10");
  }
  await btn("带入 200").dblclick();
  await btn("开始发牌").waitFor();
  const joined=await state();
  assert.equal(joined.session.size,size);
  assert.equal(joined.wallet,0);
  // Only the isolated opponents' policy changes. Commands, store and accounting are real.
  await page.evaluate(()=>{
    BattleBots.decide=(v,_profile,rngState)=>({rngState,action:v.street==="river"&&!v.currentBet&&v.legal.canRaise?
      {type:"raise",raiseTo:v.legal.minRaiseTo}:{type:v.legal.call?"call":"check"}});
  });
  await btn("开始发牌").click();
  await enabled("raise").waitFor();
  const before=await state();
  await enabled("raise").click();
  await page.getByTestId("battle-raise-input").fill("0");
  assert.equal(await enabled("raise").count(),0);
  await page.getByTestId("battle-raise-input").fill("8");
  await shot("editor-"+size);
  await page.getByTestId("battle-all-in").click();
  await shot("confirm-"+size);
  await page.keyboard.press("Escape");
  await page.getByTestId("battle-raise-close").click();
  assert.deepEqual(await state(),before);
  await enabled("raise").click();
  assert.equal(await page.getByTestId("battle-raise-input").inputValue(),"200");
  await page.getByTestId("battle-raise-close").click();
  async function potAndEditor(street) {
    const central=page.getByTestId("battle-pot");
    const aria=await central.getAttribute("aria-label");
    assert.match(aria,/^总底池 [0-9,]+$/);
    assert.doesNotMatch(await central.textContent(),/归集/);
    await page.getByTestId("battle-pot-details").click();
    const detail=await page.locator(".battle-drawer[open]").innerText();
    assert.ok(detail.includes(aria)&&detail.includes("已归集")&&detail.includes("各座本街下注"));
    await page.locator(".battle-drawer-close").click();
    if(street!=="preflop") {
      await enabled("raise").click();
      assert.deepEqual(await page.locator(".battle-preset").allTextContents(),["1/3 池","1/2 池","满池"]);
      await shot("editor-"+size+"-"+street);
      await page.getByTestId("battle-raise-close").click();
    }
    (results.pots??=[]).push({size,street,aria,detail});
  }
  for(const street of ["preflop","flop","turn"]) {
    await enabled("passive").waitFor();
    assert.equal((await state()).session.hand.street,street);
    await potAndEditor(street);
    await enabled("passive").click();
  }
  await enabled("raise").waitFor();
  await potAndEditor("river");
  const river=await state();
  assert.equal(river.session.hand.board.length,5);
  assert.equal(await page.locator(".battle-card-row-board [role=img]").count(),5);
  assert.equal(await page.locator(".battle-seat-cards:not([data-seat='0']) [role=img]").count(),0);
  for(const [w,h] of size===6?[[390,844],[430,932],[1366,850]]:[[390,844],[320,568],[768,1024],[1920,1080]]) {
    await dom(page,size,w,h);
    await shot("P11-"+size+"-"+w);
    if (w===320) {
      await page.mouse.wheel(0,700);
      await page.waitForFunction(()=>scrollY>0);
      await shot("P11-9-320-bottom");
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator(".battle-seat-button").first().click();
  await page.keyboard.press("Escape");
  assert.ok(await page.locator(".battle-seat-button").first().evaluate(el=>el===document.activeElement));
  await enabled("passive").click();
  await btn("下一手").waitFor();
  await shot("P12-"+size);
  const end=await state();
  assert.equal(end.hands,1);
  assert.equal(end.net,end.session.stacks[0]-200);
  await btn("整手复盘").click();
  await btn("返回牌桌").click();
  assert.deepEqual(await state(),end);
  await page.reload();
  await btn("继续对局").click();
  await btn("下一手").waitFor();
  assert.deepEqual(await state(),end);
  await btn("下一手").dblclick();
  await page.waitForFunction(()=>document.querySelector(".battle-table-stage:not([hidden])"));
  const next=await state();
  assert.equal(next.session.number,2);
  assert.equal(next.hands,1);
  results.tables.push({size,id:end.session.id,net:end.net,heroStack:end.session.stacks[0],wallet:end.wallet,
    nextHand:next.session.number,actions:"double buy-in, invalid, all-in cancel, reopen, call/check to river, showdown, review, refresh, double next"});
  const original=results.dom.find(row=>row.size===size).avatars.map(x=>x[0]);
  assert.deepEqual(await page.locator(".battle-seat-avatar:is(img)").evaluateAll(imgs=>imgs.map(i=>i.getAttribute("src"))),original);
  const fixture=await page.evaluate(size=>{
    let potInfo;const table=BattleTableView.create({onDetails:p=>potInfo=p});
    const session={id:"fixture",size,roster:Array.from({length:size},(_,i)=>({name:"测试长用户名".repeat(12)+i}))};
    let hand=BattleEngine.startHand({stacks:Array(size).fill(200),button:size-2,sb:1,bb:2,seed:37,handId:"blind-case"});
    const act=(type,raiseTo)=>{hand=BattleEngine.act(hand,{type,raiseTo});};
    while (hand.actor!==hand.button) act("fold");
    act("raise",5);act("fold");
    if (size===6) {act("call");act("check");act("raise",7);}
    const view=BattleEngine.view(hand,0);
    table.update({session,view});
    const {element}=table;
    table.parts.potDetails.click();
    const values={total:Number(element.querySelector(".battle-pot-amount").textContent)/view.bb,
      collected:potInfo.collected/view.bb,
      bets:[...element.querySelectorAll(".battle-table-bet-chips")].map(e=>Number(e.dataset.amount)/view.bb),
      stacks:view.players.map(p=>p.stack/view.bb),cost:view.legal.callAmount/view.bb};
    // The following synthetic, crowded snapshot is presentation-only.
    const full={...view,board:[2,3,8,9,10],hole:[0,1],pot:12345678,players:view.players.map((p,i)=>
      ({...p,streetBet:4444,folded:i===1,stack:i===2?0:12345678}))};
    table.update({session,view:full});
    document.querySelector(".battle-table-stage").replaceWith(element);
    const portrait=element.querySelector(".battle-seat[data-seat='1'] img");
    portrait.dispatchEvent(new Event("error"));
    return {values,fullName:element.querySelector(".battle-seat[data-seat='1'] button").getAttribute("aria-label"),
      fallback:portrait.hidden&&!portrait.nextElementSibling.hidden,
      overflows:[...element.querySelectorAll(".battle-table-bet,.battle-seat-name,.battle-seat-balance,.battle-table-pot")].filter(e=>{
        if(e.scrollWidth<=e.clientWidth+1)return false;
        const style=getComputedStyle(e);
        // Long nicknames use an ellipsis. Verify clipping and both full-name alternatives.
        return !(e.matches(".battle-seat-name")&&style.overflowX==="hidden"&&style.textOverflow==="ellipsis"&&
          e.title===e.textContent&&e.closest("button").getAttribute("aria-label").includes(e.title)&&
          e.getBoundingClientRect().right<=e.closest("button").getBoundingClientRect().right+1);
      }).map(e=>[e.className,e.scrollWidth,e.clientWidth])};
  },size);
  assert.equal(fixture.values.total,size===6?9:4);
  assert.equal(fixture.values.collected,size===6?5.5:0);
  assert.equal(fixture.values.bets.at(-2),size===6?3.5:2.5);
  assert.equal(fixture.values.bets.reduce((a,b)=>a+b,0)+fixture.values.collected,fixture.values.total);
  assert.ok(fixture.fallback && fixture.fullName.includes("测试长用户名".repeat(12)));
  if (size===9) {
    assert.equal(fixture.values.cost,1.5);
    assert.equal(fixture.values.stacks.at(-2),97.5);
    assert.equal(fixture.values.stacks[0],99);
    assert.equal(fixture.values.bets.at(-1),.5);
  }
  results.tables.at(-1).fixture=fixture;
  assert.deepEqual(fixture.overflows,[]);
  await context.close();
}
(async()=>{
  for (const size of [6,9]) pure(size);
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  results.browser=browser.version();
  try {
    for(const size of [6,9]) await run(browser,size);
    assert.deepEqual(results.errors,[]);
    assert.deepEqual(results.external,[]);
    results.pass=true;
  } finally {await browser.close();}
})().catch(error=>{results.failure=error.stack;process.exitCode=1;console.error(error);}).finally(()=>{
  fs.writeFileSync(path.join(dir,"acceptance.json"),JSON.stringify(results,null,2));
  console.log({geometry:results.geometry.length,dom:results.dom.length,tables:results.tables,errors:results.errors});
});
