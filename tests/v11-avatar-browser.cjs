const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const out=process.env.POKER_REPORT_DIR||path.resolve("reports/v11/avatar");
fs.mkdirSync(out,{recursive:true});
const entry=pathToFileURL(process.env.POKER_ENTRY||path.resolve("index.html"));
const url=s=>new URL(s,entry).href;
const errors=[];
async function launch(dir){
  const c=await chromium.launchPersistentContext(dir,{offline:true,executablePath:process.env.POKER_BROWSER,
    headless:true,reducedMotion:"reduce",viewport:{width:320,height:640}});
  c.setDefaultTimeout(45000);
  c.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
  c.on("request",r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  c.on("requestfailed",r=>errors.push(r.url()));
  return c;
}
const loaded=(p,s,id)=>p.waitForFunction(([s,id])=>{
  const img=document.querySelector(s);return img?.naturalWidth&&img.src.endsWith("/"+id+".webp");
},[s,id]);
async function run(size){
  const dir=fs.mkdtempSync(path.resolve(".work/v11-ui/avatar-"));
  let c=await launch(dir);
  try{
    const p=await c.newPage(),home=await c.newPage(),table=await c.newPage();
    const click=s=>p.locator(s).click();
    const open=()=>click("#profile-avatar-edit");
    const shot=(page,name)=>page.screenshot({path:path.join(out,name+"-"+size+".png")});
    await p.goto(url("profile/index.html"));
    await p.evaluate(()=>{PokerProfile.save("小河");localStorage.setItem(PokerProfile.avatarKey,"broken");});
    await p.reload();
    await loaded(p,"#profile-avatar","hero");
    await home.goto(entry.href);
    await table.goto(url("battle/index.html#lobby"));
    await table.getByLabel("桌型").selectOption(String(size));
    await table.getByRole("button",{name:"带入 200",exact:true}).click();
    await table.getByRole("button",{name:"开始发牌"}).waitFor();
    const state=()=>table.evaluate(async()=>{const db=await BattleStore.open();try{return await db.read();}finally{db.close();}});
    await table.evaluate(()=>{BattleBots.decide=(v,_,rngState)=>({rngState,action:{type:v.legal.call?"call":"check"}});});
    await table.getByRole("button",{name:"开始发牌"}).click();
    await table.locator('[data-testid="battle-raise"]:enabled').waitFor();
    const account=await state();
    assert.equal(account.session.hand.actor,0);
    const bots=()=>table.locator(".battle-seat:not(.battle-hero-seat) img").evaluateAll(ns=>ns.map(n=>n.src));
    const before=await bots();
    await table.evaluate(()=>window.originalStage=document.querySelector(".battle-table-stage"));
    await open();
    assert.equal(await p.locator("[data-avatar]").count(),9);
    await p.locator("[data-avatar] img").evaluateAll(ns=>Promise.all(ns.map(n=>n.decode())));
    await click("[data-avatar=ace]");
    await p.keyboard.press("Escape");
    await p.waitForFunction(()=>document.activeElement.id==="profile-avatar-edit");
    assert.equal(await p.evaluate(()=>localStorage.getItem(PokerProfile.avatarKey)),"broken");
    await open();await click("[data-avatar=heart]");await click("#avatar-cancel");
    await loaded(p,"#profile-avatar","hero");
    await open();await click("[data-avatar=ace]");
    await shot(p,"picker");
    await p.evaluate(()=>{window.orig=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error("quota")};});
    await click("#avatar-save");
    assert.match(await p.locator("#avatar-status").innerText(),/未保存/);
    await p.evaluate(()=>Storage.prototype.setItem=window.orig);
    await click("#avatar-save");
    await loaded(home,"#home-avatar","ace");
    await loaded(table,".battle-hero-seat img","ace");
    await loaded(p,"#profile-avatar","ace");
    assert.ok(await table.evaluate(()=>window.originalStage===document.querySelector(".battle-table-stage")));
    assert.deepEqual(await bots(),before);
    assert.deepEqual(await state(),account);
    await shot(table,"table");
    await table.locator(".battle-back-button").click();
    await table.locator(".battle-wallet").waitFor();
    assert.equal(await table.locator(".battle-user-avatar").count(),0);
    await c.close();c=await launch(dir);
    const restart=await c.newPage();
    await restart.goto(entry.href);
    await loaded(restart,"#home-avatar","ace");
    assert.equal(await restart.locator("#home-name").textContent(),"小河");
    await restart.goto(url("profile/index.html"));
    await restart.locator("#profile-avatar-edit").click();
    await restart.locator("#avatar-default").click();
    await restart.locator("#avatar-save").click();
    await loaded(restart,"#profile-avatar","hero");
    await restart.reload();await loaded(restart,"#profile-avatar","hero");
    assert.deepEqual(errors,[]);
    console.log(size,"seats: 9 decoded, cancel/Escape, write failure, retry, cross-page update, stable AI/account, restart and reset passed");
  }finally{await c.close();}
}
(async()=>{for(const size of [6,9])await run(size)})().catch(e=>{console.error(e);process.exitCode=1});
