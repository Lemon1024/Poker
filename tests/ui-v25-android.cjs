"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {createHash}=require("node:crypto");
const {setTimeout:delay}=require("node:timers/promises");

module.exports=async({options,scenario,report,install,coldStart,until,shell,adb,output})=>{
  let js;
  const shots=[];
  function shot(label) {
    const file=path.join(output,label+".png");
    const data=execFileSync(adb,["-s",options.serial,"exec-out","screencap","-p"],{windowsHide:true,maxBuffer:16000000,timeout:60000});
    fs.writeFileSync(file,data,{flag:"wx"});
    shots.push({file:path.relative(process.cwd(),file).replaceAll("\\","/"),sha256:createHash("sha256").update(data).digest("hex")});
  }
  const json=JSON.stringify;
  const exists=sel=>"!!document.querySelector("+json(sel)+")?.getClientRects().length";
  const wait=(expression,label)=>until(()=>js(expression),label,90000);
  const visible=sel=>wait(exists(sel),sel);
  const tap=async(sel,dest)=>{await visible(sel);await js.tap(sel,dest&&exists(dest));};
  const nav=async(route,dest)=>{
    await js("location.assign("+json("/"+route)+")");
    await wait("location.pathname==="+json("/"+route.split("#")[0])+"&&("+exists(dest)+")",route);
  };
  const button=async(label,dest)=>{
    await wait(`[...document.querySelectorAll("#battle-app button")]
      .some(n=>!n.disabled&&n.textContent===${json(label)}&&n.checkVisibility())`,label);
    const sel=await js(`(()=>{
      document.querySelectorAll("[data-v25-tap]").forEach(n=>delete n.dataset.v25Tap);
      const b=[...document.querySelectorAll("#battle-app button")].find(n=>!n.disabled&&n.textContent===${json(label)}&&n.checkVisibility());
      if(!b)return null;
      b.dataset.v25Tap="true";
      return '[data-v25-tap=true]';
    })()`);
    assert.ok(sel,label);
    await tap(sel,dest);
  };
  async function keyboard(sel,label) {
    const height=await js("innerHeight");
    await tap(sel);
    await until(async()=>/mInputShown=true/.test(await shell("dumpsys","input_method")),"visible Android IME",40000);
    await delay(500);
    const metrics=await js(`(()=>{
      const e=document.querySelector(${json(sel)}),r=e.getBoundingClientRect();
      return {active:e===document.activeElement,height:visualViewport.height,top:r.top,bottom:r.bottom,dpr:devicePixelRatio,width:innerWidth,
        hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
    })()`);
    assert.ok(metrics.active&&metrics.hit&&metrics.top>=0&&metrics.bottom<=metrics.height&&metrics.height<height,JSON.stringify(metrics));
    (report.keyboard??=[]).push({label,originalHeight:height,...metrics});
    shot(label+"-ime");
  }
  const back=()=>shell("input","keyevent","KEYCODE_BACK");
  const snapshot=()=>js("ScenarioState.read()");
  const balance=()=>js(`(async()=>{
    const db=await BattleStore.open();
    try{
      const raw=JSON.stringify({account:await db.read(),hands:await db.history()});
      return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw)))]
        .map(b=>b.toString(16).padStart(2,"0")).join("");
    }finally{db.close();}
  })()`);
  await scenario("Install hashed Debug APK and open the offline dashboard",async()=>{
    const version=Number(path.basename(options.apk).match(/-v(\d+)-debug/)?.[1]);
    assert.ok([15,16].includes(version));
    await install(options.apk,version);
    js=await coldStart(false,true);await visible("#entry-play");
    report.apkVersionCode=version;
    shot("P01");
  });
  const key="show_ime_with_hard_keyboard",previous=await shell("settings","get","secure",key);
  try{
    if(previous!=="1")await shell("settings","put","secure",key,"1");
    await scenario("P03 derived statistics and profile IME",async()=>{
      await tap(".home-account","#profile-analytics");
      await wait('typeof TrainingAnalytics!=="undefined" && typeof ScenarioState!=="undefined" && typeof TrainingSession!=="undefined"',
        "profile analysis scripts loaded");
      const expected=await js(`(async()=>{
        const training=TrainingAnalytics.analyze(
          TrainingSession.read(undefined,{persistMigration:false}),await ScenarioState.read());
        return ["teaching","action","frequency"].map(mode=>String(training[mode].first));
      })()`);
      await wait(`["teaching","action","frequency"].map(mode=>
        document.querySelector("#analysis-"+mode+"-first")?.textContent
      ).every((value,index)=>value===${json(expected)}[index])`,"three statistics match local snapshots");
      report.profileFirstCounts=expected;
      await tap("#profile-edit","#profile-input");
      await keyboard("#profile-input","P03");
      await back();
    });
    await scenario("P02 HandPicker indexes every hand and accepts a trusted touch",async()=>{
      await nav("preflop/index.html","#hand-chooser summary");
      await tap("#hand-chooser summary","#preflop-search");
      assert.equal(await js('document.querySelectorAll("#hand-options button").length'),169);
      await keyboard("#preflop-search","P02");
      await shell("input","text","KQs");await back();
      await wait('document.querySelector("#hand-options button:not([hidden])")?.textContent==="KQs"',"filtered hand list");
      await tap("#hand-options button:not([hidden])");
      assert.equal(await js('document.querySelector(".preflop-cell[aria-selected=true]").textContent'),"KQs");
      shot("P02-selected");
    });
    await scenario("P04–P07 offline map, missing pack, retry and start",async()=>{
      await nav("index.html","#entry-train");await tap("#entry-train","#training-scenarios");shot("P04");
      await tap("#training-scenarios","#map");shot("P05");
      // A failed prior run may leave a synthetic round active. Archive it through
      // the real UI, retaining all practice records and the retry evidence.
      if(await js(exists("#resume"))) {
        const prior=await snapshot();
        await tap("#resume","#end");
        await tap("#end","#end-confirm");
        await tap("#end-confirm","#map");
        assert.deepEqual((await snapshot()).events,prior.events);
      }
      await js(`(()=>{
        const append=HTMLHeadElement.prototype.append;
        HTMLHeadElement.prototype.append=function(...nodes){
          if(window.missingV25)for(const n of nodes)if(n instanceof HTMLScriptElement&&n.src.includes("/data/training/"))
            n.src=n.src.replace(/\\.js$/,".v25-test-missing.js");
          return append.apply(this,nodes);
        };
        window.missingV25=true;
      })()`);
      const before=await snapshot();
      await tap("[data-category=SRP]","[data-family]");await tap('[data-family="SRP-BTN-BB"]',"[data-street=river]");
      await tap("[data-street=river]","#retry");
      assert.match(await js('document.querySelector("main").innerText'),/当前设备没有此题包/);
      assert.deepEqual(await snapshot(),before);shot("P06-pack-missing");
      await js("window.missingV25=false");
      await tap("#retry","#start");shot("P06");await tap("#start","[data-move]");shot("P07");
    });
    await scenario("P08 and P13 preserve frozen feedback across read-only strategy drilldown",async()=>{
      await tap("[data-move]","#feedback");
      shot("P08");
      const before=await snapshot();
      await tap("#learn","#back");shot("P13");
      await tap("#back","#feedback");assert.deepEqual(await snapshot(),before);
      await tap("#next","#end");await tap("#end","#end-confirm");await tap("#end-confirm","#map");
    });
    await scenario("P09 IME, P15 original question and P14 frequency summary",async()=>{
      await tap("[data-category=SRP]","[data-family]");await tap('[data-family="SRP-BTN-BB"]',"[data-street=river]");
      await tap("[data-street=river]","#start");await tap("[data-mode=frequency]","[data-mode=frequency][aria-checked=true]");await tap("#start","#submit");
      const input=".freq input[type=number]";
      await keyboard(input,"P09");
      await js(`(()=>{
        [...document.querySelectorAll(${json(input)})].forEach((n,i)=>{n.value=i===0?"100":"0";n.dispatchEvent(new Event("input"));});
      })()`);
      const submitReachable=`(()=>{
        const n=document.querySelector("#submit:enabled"),r=n?.getBoundingClientRect();
        return r&&r.top>=0&&r.bottom<=visualViewport.height&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      })()`;
      if(!await js(submitReachable)){
        const [width,height]=await js("[innerWidth*devicePixelRatio,visualViewport.height*devicePixelRatio]");
        const x=Math.floor(width)-16,y=Math.floor(height)-12,end=Math.max(40,y-150);
        await shell("input","swipe",String(x),String(y),String(x),String(end),"400");
        report.frequencyImeSwipe={x,from:y,to:end};
      }
      await wait(submitReachable,"valid frequency submit reachable above IME");
      assert.match(await shell("dumpsys","input_method"),/mInputShown=true/);
      shot("P09-submit-visible");await back();
      await tap("#submit:enabled","#feedback");await tap("#favorite","#favorite[aria-pressed=true]");
      await tap("#next","#end");await tap("#end","#end-confirm");await tap("#end-confirm","#map");
      await tap('a[href="#review"]','a[href="#favorites"]');await tap('a[href="#favorites"]',"#repeat:enabled");shot("P15");
      await tap("#repeat:enabled",input);
      await js(`(()=>{
        [...document.querySelectorAll(${json(input)})].forEach((n,i)=>{n.value=i===0?"100":"0";n.dispatchEvent(new Event("input"));});
      })()`);
      await tap("#submit:enabled","#feedback");await tap("#next","#summary");shot("P14");
      const before=await snapshot(),origin=await js("performance.timeOrigin");
      await shell("input","keyevent","KEYCODE_HOME");await wait("document.hidden","WebView backgrounded");
      await shell("am","start","-W","-n","org.rivernotes.poker/.MainActivity");
      await wait("!document.hidden","WebView foregrounded");
      assert.equal(await js("performance.timeOrigin"),origin);
      assert.deepEqual(await snapshot(),before);
    });
    await scenario("P10–P12 six/nine seats, legal editor, IME cancellation and read-only replay",async()=>{
      const enter=".battle-enter:not([disabled])";
      for(const size of [6,9]){
        await nav("battle/index.html#lobby",enter);if(size===6)shot("P10");
        await js(`(()=>{
          const list=document.querySelector(".controls select");list.value="${size}";
          list.dispatchEvent(new Event("change"));
          BattleBots.decide=(view,_profile,rngState)=>({rngState,action:{type:view.legal.call?"call":"check"}});
        })()`);
        await tap(enter,".battle-seat-button");
        assert.equal(await js('document.querySelectorAll(".battle-seat-button").length'),size);
        await button("开始发牌","[data-testid=battle-raise]:enabled");
        const start=await balance();
        await tap(".battle-seat-button",".battle-drawer[open]");await tap(".battle-drawer-close");
        await tap("[data-testid=battle-raise]:enabled","[data-testid=battle-raise-input]");
        await keyboard("[data-testid=battle-raise-input]","P11-"+size);
        await back();
        await tap("[data-testid=battle-raise-close]");
        assert.equal(await balance(),start);
        for(let i=0;i<4;i++)await tap("[data-testid=battle-passive]:enabled");
        await visible("[data-testid=battle-settlement]");
        const before=await balance();
        await tap("[data-testid=battle-settlement]","[data-testid=hand-replay]");
        await tap("[data-testid=hand-replay] summary",".battle-replay-output");
        await tap(".battle-replay-controls button");
        assert.equal(await js('document.querySelector(".battle-replay-controls button").getAttribute("aria-pressed")'),"true");
        shot("P12-"+size);
        await button("返回牌桌","[data-testid=battle-settlement]");
        assert.equal(await balance(),before);
        await button("退桌",enter);
      }
    });
  }finally{
    report.screenshots=shots;
    if(previous==="null")await shell("settings","delete","secure",key);
    else if(previous!=="1")await shell("settings","put","secure",key,previous);
  }
};
