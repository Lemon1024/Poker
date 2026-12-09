/* Only the private offline project emulator accepted by android-emulator.cjs. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {setTimeout: delay} = require("node:timers/promises");
const {createHash} = require("node:crypto");
const pkg = "org.rivernotes.poker";

module.exports = async ({options,scenario,report,install,release,coldStart,until,shell,adb,output}) => {
  const boot = fs.readFileSync(path.resolve(__dirname,"../.work/avd/devices",options.avd+".avd","launcher-boot-id.txt"),"utf8").trim();
  assert.match(boot,/^[0-9a-f-]{36}$/);
  assert.equal(await shell("cat","/proc/sys/kernel/random/boot_id"),boot);
  assert.equal(report.device.api,"35");
  fs.mkdirSync(output,{recursive:true});
  const revision=options.v11.endsWith("v111");
  const receipt = path.resolve(output,options.ai21?"../v13-sample.json":options.v11.endsWith("v112")?"../v111-sample.json":revision?"../v11-sample.json":"../v10-sample.json");
  let js;
  const visible = s => "!!document.querySelector("+JSON.stringify(s)+")?.getClientRects().length";
  const wait = (expr,label=expr) => until(()=>js(expr),label,60000);
  const tap = async (s,target) => {
    await wait(visible(s));
    await js.tap(s,target && visible(target));
  };
  async function go(url,target) {
    await js("location.assign("+JSON.stringify("/"+url)+")");
    await wait("location.pathname==="+JSON.stringify("/"+url.split("#")[0])+
      " && document.readyState==='complete' && "+visible(target),url+" loaded");
  }
  async function shot(name) {
    await delay(450);
    let png;
    try {
      png=execFileSync(adb,["-s",options.serial,"exec-out","screencap","-p"],
        {windowsHide:true,timeout:60000,maxBuffer:16*1024*1024});
    } catch(error) {
      (report.missingScreenshots ||= []).push({name,reason:error.message});
      return;
    }
    assert.equal(png.toString("ascii",1,4),"PNG");
    fs.writeFileSync(path.join(output,name+".png"),png);
  }
  const clickText = async text => {
    const find = "[...document.querySelectorAll('#battle-app button:enabled')].find(b=>b.getClientRects().length && b.textContent.trim()==="+JSON.stringify(text)+")";
    await wait("!!"+find,text);
    await js(find+".click()");
  };
  const fold = '[data-testid="battle-fold"]:enabled';
  const review = '[data-testid="battle-settlement"]:enabled';
  const state = () => js("(async()=>{const db=await BattleStore.open();try{return await db.read()}finally{db.close()}})()");
  async function snapshot() {
    const data = await js(`(async()=>{
      const db=await BattleStore.open();
      const imports=await new Promise((resolve,reject)=>{
        const q=indexedDB.open("poker_strategy_imports_v1");
        q.onerror=()=>reject(q.error);
        q.onsuccess=()=>{
          const d=q.result;
          const req=d.transaction("datasets").objectStore("datasets").getAll();
          req.onsuccess=()=>{d.close();resolve(req.result)};
          req.onerror=()=>reject(req.error);
        };
      });
      try{return {name:PokerProfile.read().name,account:await db.read(),records:await db.history(5),
        progress:await ScenarioState.read(),equity:JSON.parse(RiverHistory.read()),
        checkpoint:JSON.parse(RiverHistory.readActiveCheckpoint()),imports}}
      finally{db.close()}
    })()`);
    assert.equal(data.name,"升级验收");
    assert.ok(data.account.session.hand && !data.account.session.hand.finished);
    assert.ok(data.records.length && data.progress.events.length && data.progress.favorites.length);
    assert.ok(data.equity.length && data.checkpoint.checkpoint.signature && data.imports.length);
    const digests=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,createHash("sha256").update(JSON.stringify(v)).digest("hex")]));
    return {digests,wallet:data.account.wallet,hands:data.account.hands,activeHand:data.account.session.hand.id,
      events:data.progress.events.length,favorites:data.progress.favorites.length,equityRecords:data.equity.length,
      checkpointIterations:data.checkpoint.checkpoint.iterations,imports:data.imports.map(x=>x.id)};
  }
  async function start(version) {
    await install(options.apk,version);
    js=await coldStart(false,true);
    await wait("document.querySelector('#home-wallet').textContent!=='—'");
  }
  async function finishHand() {
    await wait(visible(fold));
    await js.tap(fold,"true");
    const confirm=".battle-action-dialog[open] [data-testid=battle-confirm-action]";
    await wait(visible(confirm)+" || !"+visible(fold));
    if(await js(visible(confirm))) await tap(confirm);
    await wait(visible(revision?".is-settled .battle-result":review));
  }
  if(options.v11==="play-ai21"){
    return require("./android-ai21.cjs")({options,scenario,report,install,release,coldStart,until,shell,adb,output});
  }
  if(options.v11==="prepare-v11"||options.v11==="prepare-ai21") {
    assert.ok(!fs.existsSync(receipt),"The frozen v10 sample already exists.");
    await scenario("Install baseline debug and save a name and a synthetic import via the original repository",async()=>{
      await start(options.ai21?13:10);
      await js("PokerProfile.save('升级验收')");
      if(options.ai21)await js("PokerProfile.saveAvatar('ace')");
      await go("preflop/index.html",".preflop-cell");
      // Recent builds retain the import repository for migration but no longer load it on the matrix page.
      if(options.ai21)await js(`new Promise((resolve,reject)=>{
        const script=document.createElement("script");script.src="/preflop/strategy-data.js";
        script.onload=()=>resolve(true);script.onerror=()=>reject(Error("offline repository unavailable"));
        document.head.append(script);
      })`);
      const sample=require("./play-learn-fixtures.cjs").dataset();
      await js("PreflopStrategyData.createRepository().save("+JSON.stringify(sample)+").then(()=>true)");
    });
    await scenario("Answer and favorite an offline training question",async()=>{
      if(options.ai21)await go("training/scenario.html#unit=SRP-BTN-BB/IP/river","#start");
      else await go("training/scenario.html#map","[data-family]");
      if(!await js("ScenarioState.read().then(s=>s.favorites.length)")){
        if(options.ai21)await tap("#start","[data-move]");
        else if(await js(visible("#resume"))) await tap("#resume","#favorite, [data-move]");
        else {
          await tap("[data-family=SRP-BTN-BB]","[data-street=flop]");
          await tap("[data-street=flop]","#start:enabled");
          await tap("#start","[data-move]");
        }
        if(await js(visible("[data-move]"))) await tap("[data-move]","#feedback");
        await tap("#favorite");
        await wait("ScenarioState.read().then(s=>s.favorites.length===1)");
      }
      await wait("ScenarioState.read().then(s=>s.events.length && s.favorites.length)");
    });
    await scenario("Save a computed equity record and a real, paused river solver checkpoint",async()=>{
      await go("equity.html","#run");
      if(!await js("JSON.parse(RiverHistory.read()).length")){
        await wait("document.querySelector('#job-status').textContent==='计算完成'");
        await tap("#save");
        await wait("JSON.parse(RiverHistory.read()).length>0");
      }
      await go("strategy/index.html","#gto-run");
      if(!await js("!!RiverHistory.readActiveCheckpoint()")){
        await js("document.querySelector('#gto-run').click();document.querySelector('#gto-pause').click()");
        await wait("document.querySelector('#gto-badge').textContent==='已暂停'");
        await wait("!!RiverHistory.readActiveCheckpoint()");
      }
      await wait("!!RiverHistory.readActiveCheckpoint()");
    });
    await scenario("Settle one hand and persist the next live six-seat player decision",async()=>{
      await go("battle/index.html#lobby","#battle-app button");
      if(!(await state()).session) await tap(".battle-enter:enabled",".battle-seat");
      else await clickText("继续对局");
      if(!(await state()).session.hand) await clickText("开始发牌");
      if(!(await state()).hands) await finishHand();
      if((await state()).session.hand.finished) await clickText("下一手");
      await wait(visible(fold));
      await release();
      js=await coldStart(false,true);
      await wait(visible("#home-session"));
      report.sample=await snapshot();
      if(options.ai21)report.sample.avatar=await js("PokerProfile.readAvatar()");
      await shot(options.ai21?"v13-home":"v10-home");
      fs.writeFileSync(receipt,JSON.stringify(report.sample,null,2)+"\n",{flag:"wx"});
    });
    return;
  }
  if(options.v11==="prepare-v111"){
    await scenario("v11 sample on retained emulator, stop on an active player decision",async()=>{
      await start(11);
      if(!(await state()).session) {
        await go("battle/index.html#lobby",".battle-enter:enabled");
        await tap(".battle-enter:enabled",".battle-seat");
      } else await go("battle/index.html#table",".battle-seat");
      await js("window.costs=[]; const oldDecide=BattleBots.decide; BattleBots.decide=(...a)=>{const t=performance.now();const r=oldDecide(...a);costs.push(performance.now()-t);return r}");
      const hand=(await state()).session.hand;
      if(!hand||hand.finished)await clickText(hand?"下一手":"开始发牌");
      await wait(visible(fold));
      report.decisionMs=await js("costs");
      await shot("original-table");
      await go("index.html","#entry-play");
      report.hadCheckpoint=await js("!!RiverHistory.readActiveCheckpoint()");
      if(!report.hadCheckpoint){
        await go("strategy/index.html","#gto-run");
        await js("document.querySelector('#gto-run').click();document.querySelector('#gto-pause').click()");
        await wait("!!RiverHistory.readActiveCheckpoint()");
        await go("index.html","#entry-play");
      }
      report.sample={...await snapshot(),avatar:await js("PokerProfile.readAvatar()")};
      assert.equal(report.sample.avatar,"ace");
      fs.writeFileSync(receipt,JSON.stringify(report.sample,null,2),{flag:"wx"});
    });
    return;
  }
  if(options.v11==="prepare-v112"){
    await scenario("Freeze retained v11.1 profile, hand, history, training, checkpoint and imports",async()=>{
      await start(12);
      report.sample={...await snapshot(),avatar:await js("PokerProfile.readAvatar()")};
      assert.equal(report.sample.avatar,"ace");
      await shot("v111-home");
      if(fs.existsSync(receipt))assert.deepEqual(report.sample,JSON.parse(fs.readFileSync(receipt,"utf8")));
      else fs.writeFileSync(receipt,JSON.stringify(report.sample,null,2),{flag:"wx"});
    });
    return;
  }
  const cleanGuest=options.v11==="release-ai21"&&options.avd==="RiverNotes_AI21_User";
  const before=cleanGuest?null:JSON.parse(fs.readFileSync(receipt,"utf8"));
  if(options.v11==="release-ai21"||options.v11==="release-v11"||options.v11==="release-v111"||options.v11==="release-v112"){
    await scenario(cleanGuest?"Install release on the dedicated Android user image and verify production flags":"Install release in place, verify production flags and native accessibility tree",async()=>{
      if(cleanGuest){
        assert.equal(await shell("getprop","ro.build.type"),"user");
        assert.equal(await shell("getprop","ro.debuggable"),"0");
        report.cleanInstall=!(await shell("pm","list","packages",pkg)).includes("package:"+pkg);
      }
      await install(options.apk,options.ai21?14:options.v11==="release-v112"?13:revision?12:11);
      assert.doesNotMatch(await shell("dumpsys","package",pkg),/\bDEBUGGABLE\b/);
      await shell("am","force-stop",pkg);
      report.releaseLaunch=await shell("am","start","-W","-n",pkg+"/.MainActivity");
      const xml="/data/local/tmp/poker-v11-home.xml";
      await until(async()=>{
        if(!/dumped to/i.test(await shell("uiautomator","dump","--compressed",xml))) return false;
        const tree=await shell("cat",xml);
        return [cleanGuest?"人机对战":"升级验收","翻前求解","河牌策略研究"].every(label=>tree.includes(label));
      },cleanGuest?"fresh release dashboard":"retained player name and both research entries in release",90000);
      await shot("release-home");
    });
    if(options.ai21)await require("./android-ai21-release.cjs")({scenario,report,shell,until,shot,output});
    return;
  }
  if(options.v11==="check-v112"||options.v11==="check-ai21"){
    const sample=async()=>({...await snapshot(),avatar:await js("PokerProfile.readAvatar()")});
    const fit=async name=>{
      const view=await js("({width:innerWidth,height:innerHeight,page:document.documentElement.scrollWidth})");
      (report.views??={})[name]=view;
      assert.ok(view.page<=view.width,name+" overflows");
      await shot(name);
    };
    await scenario("Upgrade without clearing storage and verify all baseline digests and avatar",async()=>{
      await start(options.ai21?14:13);
      report.current=await sample();
      assert.deepEqual(report.current,before);
      await fit("home");
    });
    await scenario("Check pot details, presets and Android numeric keyboard without committing a bet",async()=>{
      await go("battle/index.html#table",fold);
      assert.doesNotMatch(await js("document.querySelector('[data-testid=battle-pot]').innerText"),/归集/);
      await fit("table");
      const input='[data-testid=battle-raise-input]';
      await tap('[data-testid=battle-raise]:enabled',".battle-preset");
      await tap(".battle-preset");
      report.draft=await js(`(()=>{
        const input=document.querySelector('[data-testid=battle-raise-input]');
        const slider=document.querySelector('[data-testid=battle-raise-range]');
        const options=[...document.querySelectorAll('.battle-preset')];
        return {labels:options.map(n=>n.innerText),target:options[0].dataset.target,amount:input.value,slider:slider.value,mode:input.inputMode};
      })()`);
      assert.equal(report.draft.amount,report.draft.target);
      assert.equal(report.draft.slider,report.draft.target);
      await fit("raise");
      const key="show_ime_with_hard_keyboard",prev=await shell("settings","get","secure",key);
      try {
        if(prev!=="1")await shell("settings","put","secure",key,"1");
        await tap(input,input);
        await until(async()=>/mInputShown=true/.test(await shell("dumpsys","input_method")),"visible Android IME",60000);
        await delay(850);
        report.ime=await js(`(()=>{
          const n=document.activeElement,b=n.getBoundingClientRect();
          return {field:n.dataset.testid,top:b.top,bottom:b.bottom,height:visualViewport.height,
            hit:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===n};
        })()`);
        await shot("numeric-keyboard");
        await shell("input","keyevent","4");
        await until(async()=>/mInputShown=false/.test(await shell("dumpsys","input_method")),"keyboard dismissed");
        assert.equal(report.ime.field,"battle-raise-input");
        assert.ok(report.ime.hit&&report.ime.top>=0&&report.ime.bottom<=report.ime.height);
      } finally {
        if(prev==="null")await shell("settings","delete","secure",key);
        else if(prev!=="1")await shell("settings","put","secure",key,prev);
      }
      await tap("[data-testid=battle-raise-close]");
      await tap(".battle-pot-details");
      await fit("pot-details");
    });
    await scenario("Open existing training progress and traverse the staged map without replacing a round",async()=>{
      await go("training/index.html","#training-more");
      await wait(visible("#training-resume")+"||"+visible("#training-quick-start"));
      await fit("practice");
      await tap("#training-more>summary","#training-river-topic");
      await fit("more");
      await tap("#training-more>summary");
      await go("training/scenario.html#map","[data-category=SRP]");
      await fit("map");
      await tap("[data-category=SRP]","[data-family=SRP-BTN-BB]");
      await tap("[data-family=SRP-BTN-BB]","[data-heroview=OOP]");
      await tap("[data-heroview=OOP]","[data-heroview=OOP][aria-checked=true]");
      await fit("streets");
      await tap("[data-street=river]","#start");
      await tap("[data-mode=frequency]","[data-mode=frequency][aria-checked=true]");
      await tap("#unit-settings>summary","#review");
      await fit("unit");
      await tap("#unit-settings>summary");
      await tap("#unit .navlink","#chapter");
    });
    await scenario("Select nine seats and check the 169-hand matrix",async()=>{
      await go("preflop/index.html",".preflop-cell");
      await tap('button[data-size="9"]');
      await tap('[data-hand="AKs"]');
      assert.ok(await js("document.querySelectorAll('.preflop-cell').length===169&&!document.querySelector('#preflop-metadata')"));
      await fit("matrix");
    });
    await scenario("Open the native model picker, solve a different benchmark and inspect folded results",async()=>{
      await go("strategy/index.html","#gto-resume");
      assert.equal(await js("document.querySelector('#gto-settings').open"),false);
      await tap("#gto-settings>summary","#gto-limit");
      await fit("advanced");
      await tap("#gto-settings>summary");
      const model=await js("document.querySelector('#gto-preset').value");
      const next=model==="weighted"?"equal":"weighted";
      await tap("#gto-preset","#gto-preset");
      await delay(800);
      await shot("native-select");
      const file="/data/local/tmp/poker-v112-model.xml";
      await shell("uiautomator","dump","--compressed",file);
      const xml=await shell("cat",file);
      const label=next==="equal"?"小范围 · 等权":"小范围 · 非等权";
      const node=xml.split("<node ").find(s=>s.includes('text="'+label+'"'));
      const box=node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      assert.ok(box,"native model choice not present");
      await shell("input","tap",String((+box[1]+ +box[3])>>1),String((+box[2]+ +box[4])>>1));
      await wait("document.querySelector('#gto-preset').value==="+JSON.stringify(next));
      await fit("model");
      await tap("#gto-run","#gto-solve");
      await until(()=>js(visible("#gto-recommendation")),"real river result",180000);
      report.river=await js(`({
        preset:document.querySelector("#gto-preset").value,quality:document.querySelector("#gto-quality").textContent,
        error:document.querySelector("#gto-error").textContent,iterations:document.querySelector("#gto-iterations").textContent,
        matrix:document.querySelectorAll("#gto-matrix button").length,details:document.querySelector("#gto-analysis").open,
        actions:document.querySelectorAll("#gto-actions tr").length})`);
      assert.equal(report.river.quality,"已达标");
      assert.ok(parseFloat(report.river.error)<=.1);
      assert.equal(report.river.matrix,169);
      assert.equal(report.river.details,false);
      assert.equal(report.river.actions,3);
      await js("document.querySelector('#gto-results').scrollIntoView()");
      await fit("result");
      await tap("#gto-analysis>summary","#gto-matrix");
      await js("document.querySelector('#gto-matrix').scrollIntoView()");
      await fit("details");
      await tap("#gto-analysis>summary");
      await go("index.html","#home-session");
      assert.deepEqual(await sample(),before);
      report.unchangedAfterUse=true;
    });
    return;
  }
  const loaded = (selector,src) => wait("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");return e?.naturalWidth>0 && e.src.includes("+JSON.stringify(src)+")})()",selector+" "+src);
  if(options.v11==="avatar-v11"){
    const homeAvatar=async()=>{
      await wait("document.querySelector('#home-wallet').textContent!=='—'");
      return js(`(()=>{
        const img=document.querySelector('#home-avatar');
        return {id:PokerProfile.readAvatar(),raw:localStorage.getItem(PokerProfile.avatarKey),
          src:img.src,width:img.naturalWidth,complete:img.complete,ready:document.readyState};
      })()`);
    };
    await scenario("Save a different avatar, background the app, then cold launch the same package",async()=>{
      await start(11);
      report.before=await homeAvatar();
      const account=await state();
      const next=report.before.id==="heart"?"ace":"heart";
      await tap(".home-account","#profile-avatar-edit");
      await tap("#profile-avatar-edit","button[data-avatar="+next+"]");
      await tap("button[data-avatar="+next+"]");
      await tap("#avatar-save");
      await loaded("#profile-avatar",next+".");
      assert.equal(await js("PokerProfile.readAvatar()"),next);
      await shell("input","keyevent","KEYCODE_HOME");
      await delay(2000);
      await release();
      js=await coldStart(false,true);
      report.after=await homeAvatar();
      assert.equal(report.after.id,next);
      await loaded("#home-avatar",next+".");
      assert.deepEqual(await state(),account);
      await shot("background-cold-start");
    });
    return;
  }
  const avatars = () => js("[...document.querySelectorAll('.battle-seat:not(.battle-hero-seat) img.battle-seat-avatar')].map(n=>n.src)");
  const select = (s,v) => js("(()=>{const n=document.querySelector("+JSON.stringify(s)+");n.value="+JSON.stringify(v)+";n.dispatchEvent(new Event('change',{bubbles:true}))})()");
  const hero=".battle-hero-seat img.battle-seat-avatar";
  const testReplay=options.v11.endsWith("replay-v111");
  const workerSample=path.resolve(output,testReplay?"../replay-sample.json":"../worker-offline-sample.json");
  if(options.v11==="before-worker-v111"||options.v11==="before-replay-v111"){
    await scenario("Capture the live six-seat table before background policy upgrade",async()=>{
      await start(12);
      if(testReplay){
        await go("battle/index.html#table",fold);
        if((await state()).session.mode==="challenge"){
          await finishHand();
          await clickText("退桌");
          await wait(visible(".battle-enter:enabled"));
          await select(".controls select","6");
          await select(".controls label:nth-child(2) select","training");
          await tap(".battle-enter:enabled",".battle-seat");
          await clickText("开始发牌");
          await wait(visible(fold));
        }
        await go("index.html","#entry-play");
      }
      report.sample={...await snapshot(),avatar:await js("PokerProfile.readAvatar()")};
      fs.writeFileSync(workerSample,JSON.stringify(report.sample,null,2),{flag:"wx"});
    });
    return;
  }
  if(options.v11==="worker-v111"||options.v11==="replay-v111"){
    await scenario("Compare active hand, avatar and seven groups after background policy install",async()=>{
      await start(12);
      report.sample={...await snapshot(),avatar:await js("PokerProfile.readAvatar()")};
      assert.deepEqual(report.sample,JSON.parse(fs.readFileSync(workerSample,"utf8")));
      await shot("home");
    });
    await scenario("Training at six seats, settlement, review and next hand on the background policy",async()=>{
      await go("battle/index.html#table",fold);
      assert.equal((await state()).session.mode,"training");
      await js(`(()=>{
        const decide=BattleBots.decide;
        window.stats={uiCalls:0,results:[],errors:[],longTasks:[],otherWorkers:0};
        BattleBots.decide=(...a)=>{stats.uiCalls++;return decide(...a)};
        if(PerformanceObserver.supportedEntryTypes.includes("longtask")){
          window.observer=new PerformanceObserver(list=>list.getEntries().forEach(t=>stats.longTasks.push([t.startTime,t.duration])));
          observer.observe({type:"longtask"});
        }else stats.longTasks=null;
        window.Worker=class extends Worker{
          constructor(...args){
            super(...args);
            this.addEventListener("error",e=>stats.errors.push(e.message||"load error"));
            this.addEventListener("message",({data})=>{
              if(!data.choice){stats.otherWorkers++;return}
              stats.results.push({ms:data.ms,fallback:data.fallback,received:performance.now()});
            });
          }
        }
      })()`);
      await loaded(hero,"ace.");
      await shot("training-6");
      await finishHand();
      await shot("training-settled");
      await tap(review,".battle-review-actions");
      await shot("review");
      if(testReplay){
        const account=await state(),before=await js("stats.results.length");
        await clickText("从本手起点重打");
        await wait(visible(fold));
        await shot("practice");
        report.replayDecisions=await js("stats.results.length")-before;
        assert.ok(report.replayDecisions>0);
        await clickText("结束练习并返回复盘");
        await wait(visible(".battle-review-actions"));
        assert.deepEqual(await state(),account);
      }
      await clickText("返回牌桌");
      await clickText("下一手");
      await wait(visible(fold));
      assert.equal(await js("document.querySelectorAll('.battle-review-actions').length"),0);
      report.training=await js("stats");
      assert.ok(report.training.results.length);
      assert.equal(report.training.uiCalls,0);
      assert.deepEqual(report.training.errors,[]);
      assert.ok(report.training.results.every(r=>r.fallback===null));
      await finishHand();
      await clickText("退桌");
      await wait(visible(".battle-enter:enabled"));
      await shot("lobby");
    });
    await scenario("Challenge at nine seats, production AI without review jobs or blocking decisions",async()=>{
      await select(".controls select","9");
      await select(".controls label:nth-child(2) select","challenge");
      await js("stats.results=[];stats.errors=[];stats.otherWorkers=0;stats.uiCalls=0;if(stats.longTasks)stats.longTasks=[]");
      await tap(".battle-enter:enabled",".battle-seat");
      await clickText("开始发牌");
      await wait(visible(fold));
      const a=await state();
      assert.equal(a.session.mode,"challenge");
      assert.deepEqual(await js("[...document.querySelectorAll('.battle-seat-name')].map(n=>n.textContent)"),["升级验收",...a.session.roster.slice(1).map(p=>p.name)]);
      await shot("challenge-9");
      await finishHand();
      await shot("challenge-settled");
      report.challenge=await js("stats");
      assert.equal(await js("document.querySelectorAll('.battle-current-review,.battle-review-actions,.battle-key-action').length"),0);
      assert.ok(report.challenge.results.length);
      assert.equal(report.challenge.uiCalls,0);
      assert.equal(report.challenge.otherWorkers,0);
      assert.deepEqual(report.challenge.errors,[]);
      assert.ok(report.challenge.results.every(r=>r.fallback===null));
      assert.equal((await state()).hands,a.hands+1);
      await js("location.hash='mistakes'");
      await wait(visible(".battle-wallet"));
      assert.doesNotMatch(await js("document.querySelector('#battle-app').innerText"),/复盘|复练|结算|统计/);
      await clickText("继续对局");
      await wait(visible(".is-settled"));
      await clickText("下一手");
      await wait(visible(fold));
    });
    return;
  }
  if(options.v11==="check-v111"){
    await scenario("Compare retained v11 active hand, wallet, name, training, avatar and history",async()=>{
      await start(12);
      const sample={...await snapshot(),avatar:await js("PokerProfile.readAvatar()")};
      report.sample=sample;
      assert.deepEqual(sample,before);
      await shot("home");
    });
    await scenario("Challenge at nine seats, no review at settlement or after old route",async()=>{
      await go("battle/index.html#table",fold);
      assert.equal((await state()).session.mode,"challenge");
      await js("window.workerStarts=0;window.Worker=class extends Worker{constructor(...args){super(...args);workerStarts++}}");
      await js("window.costs=[];const measureDecision=BattleBots.decide;BattleBots.decide=(...a)=>{const t=performance.now();const r=measureDecision(...a);costs.push(performance.now()-t);return r}");
      await shot("challenge-9");
      await finishHand();
      assert.equal(await js("document.querySelectorAll('.battle-current-review,.battle-review-actions,.battle-key-action').length"),0);
      assert.equal(await js("workerStarts"),0);
      report.challengeMs=await js("costs");
      await shot("challenge-settled");
      await js("location.hash='mistakes'");
      await wait(visible(".battle-wallet"));
      assert.doesNotMatch(await js("document.querySelector('#battle-app').innerText"),/复盘|复练|结算|统计/);
      await clickText("继续对局");
      await wait(visible(".is-settled"));
      await clickText("退桌");
      await wait(visible(".battle-enter:enabled"));
      await shot("lobby");
    });
    await scenario("Training at six seats, one current review, advance invalidates it",async()=>{
      await select(".controls select","6");
      await select(".controls label:nth-child(2) select","training");
      await js("window.costs=[];const original=BattleBots.decide;BattleBots.decide=(...a)=>{const t=performance.now();const r=original(...a);costs.push(performance.now()-t);return r}");
      await tap(".battle-enter:enabled",".battle-seat");
      await clickText("开始发牌");
      await wait(visible(fold));
      const names=await js("[...document.querySelectorAll('.battle-seat-name')].map(n=>n.textContent)");
      assert.deepEqual(names,["升级验收",...(await state()).session.roster.slice(1).map(x=>x.name)]);
      await loaded(hero,"ace.");
      await shot("training-6");
      await finishHand();
      await wait(visible(review));
      await shot("training-settled");
      await tap(review,".battle-review-actions");
      await shot("review");
      await clickText("返回牌桌");
      await clickText("下一手");
      await wait(visible(fold));
      assert.equal(await js("document.querySelectorAll('.battle-current-review,.battle-review-actions').length"),0);
      report.decisionMs=await js("costs");
      assert.ok(report.decisionMs.length);
    });
    return;
  }
  const recheck=options.v11==="v11-recheck";
  const upgraded=path.resolve(output,"../upgraded-"+before.activeHand.replace(/[^\w-]/g,"")+".json");
  await scenario(fs.existsSync(upgraded)?"Launch a v11 follow-up (original v10 comparison referenced separately)":"Install v11 debug, compare seven v10 sample hashes before any interactions",async()=>{
    if(recheck) assert.ok(fs.existsSync(upgraded));
    await start(11);
    report.firstAvatar=await js("({id:PokerProfile.readAvatar(),src:document.querySelector('#home-avatar').src})");
    if(fs.existsSync(upgraded)) {
      report.previousComparison=JSON.parse(fs.readFileSync(upgraded,"utf8"));
      assert.deepEqual(report.previousComparison.sample,before);
      if(!recheck) assert.equal(report.previousComparison.apk,report.apks[0].sha256);
      await shot("home");
      return;
    }
    await wait(visible("#home-session"));
    await loaded("#home-avatar","hero.webp");
    report.sample=await snapshot();
    assert.deepEqual(report.sample,before);
    await shot("upgraded-home");
    fs.writeFileSync(upgraded,JSON.stringify({sample:report.sample,apk:report.apks[0].sha256,run:path.basename(output)},null,2)+"\n",{flag:"wx"});
  });
  if(recheck) await scenario("Select two distinct avatars and restore default, immediately force-stopping after each save",async()=>{
    const account=await state();
    report.immediateRestarts=[];
    for(const id of ["moon","crown","hero"]) {
      await tap(".home-account","#profile-avatar-edit");
      await tap("#profile-avatar-edit","#avatar-default");
      await tap(id==="hero"?"#avatar-default":"button[data-avatar="+id+"]");
      const ack=await js(`(()=>{
        document.querySelector('#avatar-save').click();
        return {id:PokerProfile.readAvatar(),closed:!document.querySelector('dialog[open]')};
      })()`);
      const time=performance.now();
      await shell("am","force-stop",pkg);
      const stopMs=Math.round(performance.now()-time);
      assert.deepEqual(ack,{id,closed:true});
      await release();
      js=await coldStart(true,true);
      await wait("document.querySelector('#home-wallet').textContent!=='—'");
      const restored=await js("PokerProfile.readAvatar()");
      const nativeId=await js("RiverHistory.readAvatar()");
      report.immediateRestarts.push({id,ack,restored,nativeId,stopMs});
      assert.equal(restored,id);
      assert.equal(nativeId,id);
      await loaded("#home-avatar",id+".webp");
      assert.deepEqual(await state(),account);
      await shot("immediate-"+id);
    }
  });
  await scenario("Switch between six-seat and nine-seat matrices; inspect an unreachable opening",async()=>{
    await tap("#entry-learn",".preflop-cell");
    assert.equal(await js("document.querySelectorAll('.preflop-cell').length"),169);
    assert.ok(await js("!document.querySelector('#preflop-search,#preflop-hand,#preflop-picker,#preflop-source-select')"));
    await tap('button[data-size="9"]');
    await tap('[data-mode="vsThreeBet"]');
    await select("#preflop-hero","UTG+1");
    await select("#preflop-opponent","LJ");
    await tap('[data-hand="72o"]');
    await wait("document.querySelector('#preflop-summary').textContent.includes('未开池')");
    assert.equal(await js("document.querySelectorAll('.preflop-cell:not([data-mark=missing])').length"),169);
    assert.equal(await js("document.documentElement.scrollWidth<=innerWidth"),true);
    await shot("gto-9");
  });
  await scenario("Use fixed equity link; check saved history and the completed simulation",async()=>{
    await go("index.html","#open-fixed");
    await tap("#open-fixed","#mode-fixed");
    await wait("document.querySelector('#job-status').textContent==='计算完成'");
    assert.ok(await js("location.hash==='#fixed' && document.querySelector('#mode-fixed').getAttribute('aria-pressed')==='true'"));
    assert.equal(await js("JSON.parse(RiverHistory.read()).length"),before.equityRecords);
    await shot("fixed");
  });
  await scenario(report.previousComparison?"Recompute river result and check action bars, matrix and call threshold":"Resume v10 river checkpoint and inspect real v11 action bars, matrix and call threshold",async()=>{
    await go("index.html","#open-strategy");
    await tap("#open-strategy","#gto-run");
    await wait("document.readyState==='complete'");
    if(await js("!!RiverHistory.readActiveCheckpoint()")){
      await wait(visible("#gto-resume:enabled"));
      await tap("#gto-resume");
    } else {
      assert.ok(report.previousComparison);
      await tap("#gto-run");
    }
    await until(()=>js(visible("#gto-size-comparison .decision-track")),"calculated river actions",180000);
    report.river=await js(`({status:document.querySelector("#gto-badge").textContent,
      error:document.querySelector("#gto-error").textContent,iterations:document.querySelector("#gto-iterations").textContent,
      cards:document.querySelector("#gto-pocket").childElementCount,matrix:document.querySelectorAll("#gto-matrix button").length})`);
    assert.equal(report.river.matrix,169);
    assert.equal(report.river.cards,2);
    await select("#gto-history","check/bet:50");
    await wait("document.querySelector('#gto-pot-odds').textContent.includes('25')");
    await js("document.querySelector('#gto-results').scrollIntoView()");
    await shot("river");
  });
  await scenario("Cancel via Android back, save avatar and recover after force-stop without changing opponents or wallet",async()=>{
    await go("index.html","#entry-play");
    await wait("typeof BattleStore!=='undefined' && document.querySelector('#home-wallet')?.textContent!=='—'");
    if(!(await state()).session){
      await go("battle/index.html#lobby",".battle-enter:enabled");
      await tap(".battle-enter:enabled",hero);
    } else await go("battle/index.html#table",hero);
    const bots=await avatars(),account=await state();
    assert.equal(bots.length,account.session.size-1);
    await go("profile/index.html","#profile-avatar-edit");
    await tap("#profile-avatar-edit","button[data-avatar=ace]");
    const original=await js("PokerProfile.readAvatar()");
    await tap("button[data-avatar=ace]");
    await shell("input","keyevent","4");
    await wait("location.pathname==='/profile/index.html' && !document.querySelector('dialog[open]')");
    assert.equal(await js("PokerProfile.readAvatar()"),original);
    await tap("#profile-avatar-edit","button[data-avatar=ace]");
    await tap("button[data-avatar=ace]");
    await shot("avatar-picker");
    await tap("#avatar-save");
    await loaded("#profile-avatar","ace.");
    assert.equal(await js("PokerProfile.readAvatar()"),"ace");
    report.avatarSettleMs=2000;
    await delay(report.avatarSettleMs);
    await release();
    js=await coldStart(false,true);
    await wait("document.querySelector('#home-wallet').textContent!=='—'");
    report.afterRestartAvatar=await js("({id:PokerProfile.readAvatar(),src:document.querySelector('#home-avatar').src})");
    await shot("avatar-restart");
    assert.equal(report.afterRestartAvatar.id,"ace");
    await loaded("#home-avatar","ace.");
    assert.equal(await js("document.querySelector('#home-name').textContent"),"升级验收");
    await go("battle/index.html#lobby",".battle-user-avatar");
    await loaded(".battle-user-avatar","ace.");
    await clickText("继续对局");
    await loaded(hero,"ace.");
    assert.deepEqual(await avatars(),bots);
    assert.deepEqual(await state(),account);
    await shot("resumed-table");
  });
  for(const size of [6,9]) await scenario("Check visible table, player controls and final board at "+size+" seats",async()=>{
    if((await state()).session?.size!==size) {
      if((await state()).session) {
        const prior=(await state()).session.hand;
        if(prior && !prior.finished) await finishHand();
        await tap(".battle-menu-button",".battle-drawer[open]");
        await clickText("退桌并返还筹码");
      }
      await wait(visible(".battle-enter:enabled"));
      await select(".controls select",String(size));
      await select(".controls label:nth-child(2) select",size===9?"challenge":"training");
      await tap(".battle-enter:enabled",".battle-seat");
    }
    const live=(await state()).session;
    if(!live.hand || live.hand.finished) await clickText(live.hand?"下一手":"开始发牌");
    await wait(visible(fold));
    await loaded(hero,"ace.");
    await js("scrollTo(0,0)");
    await delay(300);
    assert.equal(await js("document.querySelectorAll('.battle-seat').length"),size);
    const layout=await js(`({
      width:innerWidth,height:innerHeight,scrollY,
      top:document.querySelector('.battle-table-status').getBoundingClientRect().top,
      bottom:document.querySelector('[data-testid=battle-fold]').getBoundingClientRect().bottom
    })`);
    (report.tables ||= []).push({size,...layout});
    const hands=(await state()).hands;
    await shot("active-"+size);
    assert.ok(layout.top>=-1 && layout.bottom<=layout.height+1,JSON.stringify(layout));
    await finishHand();
    await wait(visible(".is-settled [data-testid=battle-table]"));
    await js("scrollTo(0,0)");
    assert.equal((await state()).hands,hands+1);
    assert.ok(await js("document.querySelector('.battle-result').getBoundingClientRect().top>=document.querySelector('[data-testid=battle-table]').getBoundingClientRect().bottom-1"));
    await shot("settled-"+size);
    await tap(review,".battle-review-actions");
    await shot("review-"+size);
    await clickText("返回牌桌");
    await wait(visible(review));
    if(size===6){
      await tap(".battle-menu-button",".battle-drawer[open]");
      await clickText("退桌并返还筹码");
      await wait(visible(".battle-enter:enabled"));
    }
  });
};
