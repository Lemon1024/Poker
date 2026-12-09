const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const root = path.resolve(__dirname,"..");
const entry = path.join(path.dirname(process.env.POKER_ENTRY || path.join(root,"index.html")),"battle/index.html");
const matrix = [[320,740],[360,800],[470,2047],[480,728],[320,568],[320,640],[360,780],[430,932],[360,640],[360,900],[390,844],[412,915],[768,1024],[1366,768],[1920,1080]];
const directory = process.env.POKER_REPORT_DIR || path.join(root,".work","battle-layout");
fs.mkdirSync(directory,{recursive:true});
process.env.TEMP = process.env.TMP = process.env.TMPDIR = directory;

async function measure(page) {
  return page.evaluate(() => {
    const rect = element => element.getBoundingClientRect();
    const query = selector => [...document.querySelectorAll(selector)].filter(element => {
      const bounds = rect(element);
      return bounds.width && bounds.height && getComputedStyle(element).visibility === "visible";
    });
    const seats = query("[data-testid=battle-seat] button");
    const bets = query("[data-testid=battle-seat-bet]");
    const cards = query("[data-testid=battle-board],[data-testid=battle-hero-cards]");
    const pot = query("[data-testid=battle-pot]");
    const actions = query(".battle-action-row button");
    const name = element => [element.dataset.testid || element.className,element.closest("[data-seat]")?.dataset.seat].filter(Boolean).join(":");
    const hits = [...seats,...query(".battle-pot-details"),...actions];
    const blocks = [...seats,...bets,...cards,...pot];
    const overlaps = blocks.flatMap((first,index) => blocks.slice(index+1).flatMap(second => {
      const a = rect(first), b = rect(second);
      const x = Math.min(a.right,b.right)-Math.max(a.left,b.left);
      const y = Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
      return x>1 && y>1 ? [[name(first),name(second),Math.round(x*y)]] : [];
    }));
    const hero = document.querySelector("[data-testid=battle-hero-cards] .battle-card");
    const publicCard = document.querySelector("[data-testid=battle-board] .battle-card");
    const center = element => {
      const box = rect(element);
      return [box.x+box.width/2,box.y+box.height/2];
    };
    const table=rect(document.querySelector(".battle-table-stage"));
    const misplacedBets = bets.flatMap(bet=>{
      const [x,y] = center(bet);
      const [ax,ay]=BattleTableLayout.forSeat(seats.length,Number(bet.dataset.seat)).portrait.bet;
      return Math.hypot(x-table.left-ax*table.width/100,y-table.top-ay*table.height/100)<.1?[]:[[bet.dataset.seat,x,y]];
    });
    const heroBet = bets.find(bet=>bet.dataset.seat==="0");
    const heroBetAligned = !heroBet || (Math.abs(center(heroBet)[0]-center(hero.parentElement)[0])<1 &&
      rect(heroBet).bottom<rect(hero.parentElement).top);
    return {
      seats:seats.length,boardSlots:document.querySelector("[data-testid=battle-board]").children.length,
      visibleBets:bets.length,misplacedBets,heroBetAligned,
      heroBelow:seats.slice(1).every(seat=>rect(seat).y < rect(seats[0]).y),
      scrollWidth:document.documentElement.scrollWidth,
      heroWidth:rect(hero).width,boardWidth:rect(publicCard).width,
      outsideStage:blocks.filter(element=>{
        const bounds=rect(element);
        return bounds.left<table.left-.5 || bounds.right>table.right+.5 || bounds.top<table.top-.5 || bounds.bottom>table.bottom+.5;
      }).map(name),
      touchTargets:hits.filter(element=>rect(element).width<43.5 || rect(element).height<43.5).map(name),
      targetFailures:hits.filter(element=>{
        // V2 permits vertical scrolling on short screens and when editing.
        element.scrollIntoView({block:"center",behavior:"instant"});
        const bounds=rect(element);
        return !element.contains(document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2));
      }).map(name),overlaps,
      portraits:[...document.querySelectorAll("img.battle-seat-avatar")].map(img=>[img.src,img.complete&&img.naturalWidth>0])
    };
  });
}

function check(snapshot,{width,height,size,mode,scenario}) {
  const tablet=width>=480 && height>=810;
  const info=`${width} px / ${size} 人 / ${mode} / ${scenario}`;
  assert.equal(snapshot.seats,size,info);
  assert.equal(snapshot.boardSlots,5,info);
  assert.ok(snapshot.heroBelow,info);
  assert.ok(snapshot.scrollWidth<=width,info);
  // Appendix B specifies 60px hero cards and 62px board cards at tablet width,
  // and equal 64px heights at desktop width. Compare each against its own slot.
  const handHeight=width>=1024?64:tablet?60:Math.min(50,44+(width-320)*6/70);
  const boardHeight=width>=1024?64:tablet?62:Math.min(47,40+(width-320)/10);
  assert.ok(Math.abs(snapshot.heroWidth-handHeight*5/7)<.2,info+" hero width");
  const boardSlot=width<1024 && !tablet?(Math.min(186,146+(width-320)*40/70)-12)/5:Infinity;
  assert.ok(Math.abs(snapshot.boardWidth-Math.min(boardHeight*5/7,boardSlot))<.2,info+" board width");
  assert.equal(new Set(snapshot.portraits.map(([src])=>src)).size,size,info);
  assert.ok(snapshot.portraits.every(([,loaded])=>loaded),info);
  for (const key of ["outsideStage","touchTargets","targetFailures","overlaps","misplacedBets"]) {
    assert.deepEqual(snapshot[key],[],info+" "+key);
  }
}

async function main() {
  const browser = await chromium.launch({headless:true,channel:process.env.POKER_BROWSER?undefined:"chrome",
    executablePath:process.env.POKER_BROWSER,args:["--disable-breakpad","--disable-crash-reporter"]});
  const report = {browser:browser.version(),viewports:[],streetActions:[],layoutFailures:[],errors:[],external:[]};
  try {
    for (const size of [6,9]) for (const mode of ["training","challenge"]) {
      const context = await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce",offline:true});
      await context.addInitScript(()=>localStorage.setItem("poker-battle-fast-motion","on"));
      const page = await context.newPage();
      page.on("pageerror",error=>report.errors.push(error.message));
      page.on("request",request=>{if(/^(https?|wss?):/.test(request.url())) report.external.push(request.url());});
      await page.goto(pathToFileURL(entry).href);
      await page.evaluate(()=>{PokerProfile.save("长昵称测试甲乙丙丁戊己庚辛壬癸甲");PokerProfile.saveAvatar("moon");});
      await page.getByLabel("桌型").selectOption(String(size));
      await page.getByLabel("对战模式").selectOption(mode);
      await page.getByRole("button",{name:"带入 200",exact:true}).click();
      await page.getByRole("button",{name:"开始发牌",exact:true}).waitFor();
      // Fill multiple bet anchors using a deterministic policy, through the real rules and commands.
      await page.evaluate(()=>{
        BattleBots.decide=(view,_profile,rngState)=>({rngState,action:view.street==="flop"&&view.currentBet===0&&view.legal.canRaise ?
          {type:"raise",raiseTo:view.legal.minRaiseTo} : {type:view.legal.call?"call":"check"}});
      });
      await page.getByRole("button",{name:"开始发牌",exact:true}).click();
      const raise=page.getByTestId("battle-raise");
      await raise.and(page.locator("button:enabled")).waitFor();
      await page.locator("img.battle-seat-avatar").evaluateAll(images=>Promise.all(images.map(image=>image.decode())));
      for(const [width,height] of matrix) {
        const label={width,height,size,mode};
        const capture=(state)=>page.screenshot({path:path.join(directory,`${width}x${height}-${size}-${mode}-${state}.png`)});
        const representative=(width===320||width===1366)&&((size===6&&mode==="training")||(size===9&&mode==="challenge"));
        await page.setViewportSize({width,height});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const normal=await measure(page);
        const identity=await page.evaluate(async()=>{
          const db=await BattleStore.open();
          const s=(await db.read()).session;db.close();
          const hero=document.querySelector(".battle-hero-seat");
          return {names:[...document.querySelectorAll(".battle-seat-name")].map(x=>x.textContent),
            expected:[PokerProfile.read().name,...s.roster.slice(1).map(x=>x.name)],
            label:hero.querySelector("button").getAttribute("aria-label"),
            badge:hero.querySelector(".battle-self").textContent,
            markers:[...document.querySelectorAll(".battle-marker")].map(n=>n.textContent),
            avatar:hero.querySelector("img").getAttribute("src"),width:document.documentElement.scrollWidth};
        });
        assert.deepEqual(identity.names,identity.expected);
        assert.equal(identity.names[0].length,16);
        assert.ok(identity.label.includes(identity.names[0]));
        assert.equal(identity.badge,"你");assert.match(identity.avatar,/moon.webp$/);
        assert.deepEqual(identity.markers,["D"]);
        assert.ok(identity.width<=width);normal.identity=identity;
        assert.equal(normal.visibleBets,size-1,"every opponent has a posted wager before the hero acts");
        report.viewports.push({...label,normal});
        try { check(normal,{...label,scenario:"普通"}); }
        catch(error) { report.layoutFailures.push(error.message); }
        await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
        if(height>=640)assert.ok(await page.evaluate(()=>
          document.querySelector(".battle-action-row").getBoundingClientRect().bottom<=innerHeight+1),JSON.stringify(label));
        if(representative||mode==="challenge") await capture("table");
        await raise.click();
        const range=page.getByTestId("battle-raise-range");
        assert.equal(await range.isVisible(),true);
        assert.ok(await page.locator(".battle-raise-presets button").count()>0);
        if ([[320,740],[360,800],[390,844],[470,2047],[1366,768]].some(([w,h])=>width===w&&height===h)) {
          const checks=await page.evaluate(async()=>{
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            return [...document.querySelectorAll("[data-testid=battle-board],[data-testid=battle-hero-cards],.battle-action-row button,.battle-raise-presets button,[data-testid=battle-raise-range],[data-testid=battle-raise-input]")].map(el=>{
              const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
              const card=el.matches("[data-testid=battle-board],[data-testid=battle-hero-cards]");
              return {id:el.dataset.testid||el.className,top:r.top,bottom:r.bottom,hit:hit?.className,
                visible:r.top>=-.5&&r.bottom<=innerHeight+1&&(el.contains(hit)||(card&&hit?.closest(".battle-table-stage")!=null))};
            });
          });
          assert.ok(checks.length>=8&&checks.every(c=>c.visible),JSON.stringify({label,checks}));
          report.viewports.at(-1).editorInView=true;
        }
        const editor=await measure(page);
        Object.assign(report.viewports.at(-1),{editor});
        try { check(editor,{...label,scenario:"加注编辑"}); }
        catch(error) { report.layoutFailures.push(error.message); }
        if (width===320&&size===9&&mode==="challenge") {
          await verifySizing(page,report);
          await page.getByTestId("battle-raise-input").blur();
          await page.setViewportSize({width,height});
          await range.waitFor();
        }
        if(representative) {
          await capture("editor");
          await page.getByTestId("battle-all-in").click();
          await page.getByTestId("battle-confirm-action").waitFor();
          await capture("all-in");
          await page.getByTestId("battle-cancel-action").click();
        }
        await page.getByTestId("battle-raise-close").click();
      }
      if ((size===6&&mode==="training")||(size===9&&mode==="challenge")) {
        await page.setViewportSize({width:390,height:844});
        const passive=page.getByTestId("battle-passive");
        await passive.click();
        await page.waitForFunction(()=>document.querySelectorAll('[data-testid=battle-board] [role=img]').length===3&&
          document.querySelector('[data-testid=battle-raise]:enabled'));
        const flop=await publicHand(page);
        assert.equal(flop.street,"flop");
        assert.equal(flop.history.filter(action=>action.seat===0).at(-1).type,"call");
        const halfTarget=flop.currentBet+Math.round((flop.pot+flop.legal.callAmount)/2);
        await raise.click();
        await page.locator(".battle-raise-presets button").filter({hasText:"1/2 池"}).click();
        assert.equal(await page.getByTestId("battle-raise-input").inputValue(),String(halfTarget));
        await page.screenshot({path:path.join(directory,`390x844-${size}-${mode}-flop.png`)});
        await raise.click();
        await page.waitForFunction(async target=>{
          const db=await BattleStore.open();
          try { return (await db.read()).session.hand.history.some(action=>action.street==="flop"&&action.seat===0&&action.raiseTo===target); }
          finally { db.close(); }
        },halfTarget);
        const raised=await publicHand(page);
        const official=raised.history.filter(action=>action.seat===0).at(-1);
        assert.equal(official.raiseTo,halfTarget);
        assert.equal(official.amount,halfTarget-flop.players[0].streetBet);
        const heroBet=page.locator('[data-testid=battle-seat-bet][data-seat="0"].has-bet');
        await heroBet.waitFor();
        assert.equal(await heroBet.locator(".battle-table-bet-amount").textContent(),String(halfTarget));
        const posted=await measure(page);
        assert.ok(posted.heroBetAligned,"hero wager stays centered in front of the hole cards");
        assert.deepEqual(posted.misplacedBets,[],"posted wagers stay at their assigned anchors");
        await page.screenshot({path:path.join(directory,`390x844-${size}-${mode}-raised.png`)});
        report.streetActions.push({size,mode,flopPot:flop.pot,call:flop.legal.callAmount,target:halfTarget,added:official.amount});
        if (size===6) await staleConfirmation(page,report);
      }
      await context.close();
    }
    assert.deepEqual(report.layoutFailures,[]);
    assert.deepEqual(report.errors,[]);
    assert.deepEqual(report.external,[]);
    report.status="passed";
  } catch(error) {
    report.status="failed";
    report.failure=error.stack;
    throw error;
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(directory,"battle-layout-browser.json"),JSON.stringify(report,null,2)+"\n");
    console.log(report.status,report.viewports.length,"viewports",directory);
  }
}

function publicHand(page) {
  return page.evaluate(async()=>{
    const db=await BattleStore.open();
    try { return (await db.read()).session.hand; }
    finally { db.close(); }
  });
}

async function verifySizing(page,report) {
  const input=page.getByTestId("battle-raise-input");
  const range=page.getByTestId("battle-raise-range");
  const raise=page.getByTestId("battle-raise");
  const before=await publicHand(page);
  const min=await range.getAttribute("min");
  await input.fill(min);
  await range.press("ArrowRight");
  assert.equal(await input.inputValue(),String(Number(min)+1));
  assert.equal(await range.inputValue(),String(Number(min)+1));
  await range.press("ArrowRight");
  assert.equal(await input.inputValue(),String(Number(min)+2));
  await input.fill("");
  await page.setViewportSize({width:321,height:568});
  assert.equal(await input.inputValue(),"");
  assert.equal(await input.evaluate(element=>document.activeElement===element),true);
  await page.setViewportSize({width:320,height:568});
  await input.fill("12.5");
  await input.press("Enter");
  assert.equal(await input.getAttribute("aria-invalid"),"true");
  assert.equal(await raise.isDisabled(),true);
  assert.deepEqual(await publicHand(page),before);
  await input.fill(min);
  report.amountEditing="passed";
}

async function staleConfirmation(page,report) {
  await page.getByTestId("battle-raise").click();
  await page.getByTestId("battle-all-in").click();
  const confirm=page.getByTestId("battle-confirm-action");
  await confirm.waitFor();
  // An independent database client commits while the page still shows the old intent.
  const committed=await page.evaluate(async()=>{
    const db=await BattleStore.open();
    try { return await db.execute(BattleSession.command(await db.read(),"leave")); }
    finally { db.close(); }
  });
  await confirm.click();
  await page.getByText("另一窗口已推进对局，已读取最新状态。",{exact:true}).waitFor();
  assert.equal(await confirm.isVisible(),false);
  assert.deepEqual(await publicHand(page),committed.session.hand);
  report.staleConfirmation="passed";
}

main().catch(error=>{console.error(error);process.exitCode=1;});
