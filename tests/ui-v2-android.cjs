// The shared harness verifies AVD name, serial, QEMU, no default network and installed hash.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {setTimeout: wait} = require("node:timers/promises");
module.exports = async ({options,scenario,report,install,coldStart,until,shell,adb,output})=>{
  let js;
  const capture = name => fs.writeFileSync(path.join(output,name+".png"),
    execFileSync(adb,["-s",options.serial,"exec-out","screencap","-p"],
      {windowsHide:true,timeout:30000,maxBuffer:16*1024*1024}));
  await scenario("Install and start offline",async()=>{
    await install(options.apk,options.finalMode?15:10);
    js=await coldStart(false,true);
    await until(()=>js(options.finalMode?"!!document.querySelector('#entry-train')":"document.getElementById('home-wallet').textContent!=='—'"),"loaded account");
    await wait(800);
    capture("home");
  });
  const visible=sel=>"!!document.querySelector("+JSON.stringify(sel)+")?.getClientRects().length";
  const tap=async (sel,arrival)=>{
    await until(()=>js(visible(sel)),sel);
    await js.tap(sel,visible(arrival));
  };
  async function keyboard(sel,name) {
    const before=await js("innerHeight");
    await tap(sel,sel);
    await until(async()=>/mInputShown=true/.test(await shell("dumpsys","input_method")),"visible Android IME");
    await wait(650);
    const measure=await js(`(()=>{
      const el=document.querySelector(${JSON.stringify(sel)});
      const b=el.getBoundingClientRect();
      return {focused:el===document.activeElement,top:b.top,bottom:b.bottom,height:innerHeight,
        visual:visualViewport.height,width:innerWidth,dpr:devicePixelRatio,
        hit:el===document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)};
    })()`);
    (report.keyboard ||= []).push({name,before,...measure});
    capture(name+"-open");
    if (name==="frequency") {
      const reachable=await js(`(async()=>{
        const n=document.querySelector("#submit");
        n.scrollIntoView({block:"center"});
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const b=n.getBoundingClientRect();
        return b.top>=0 && b.bottom<=visualViewport.height && n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      })()`);
      capture("frequency-submit");
      assert.ok(reachable);
    }
    await shell("input","keyevent","4");
    await until(()=>js("innerHeight>="+before),"keyboard dismissed");
    await wait(500); capture(name+"-closed");
    assert.ok(measure.focused && measure.hit && measure.top>=0 && measure.bottom<=measure.visual);
  }
  // The dedicated x86 emulator advertises a physical keyboard.
  const option="show_ime_with_hard_keyboard";
  const previous=await shell("settings","get","secure",option);
  try {
    if(previous!=="1")await shell("settings","put","secure",option,"1");
    await scenario("Edit profile with system keyboard",async()=>{
      await tap(".home-account","#profile-edit");await tap("#profile-edit","#profile-input");
      await keyboard("#profile-input","profile");
    });
    await scenario("Search a hand with system keyboard",async()=>{
      if(options.finalMode){
        await js("location.assign('/equity.html')");
        await tap("#history-open","#history-search");
        await keyboard("#history-search","search");
        return;
      }
      await tap('a[href="../preflop/index.html"]',"#preflop-search");
      await keyboard("#preflop-search","search");
    });
    await scenario("Edit an offline frequency decision",async()=>{
      if(options.finalMode)await js("location.assign('/index.html')");
      else await tap('.product-nav a[href="../index.html"]',"#entry-train");
      await tap("#entry-train","#training-scenarios");
      await tap("#training-scenarios",options.finalMode?"[data-category=SRP]":"[data-family]");
      if (await js(visible("#resume"))) {
        await tap("#resume","input[type=number]");
      } else {
        if(options.finalMode){
          await tap("[data-category=SRP]","[data-family]");
          await tap('[data-family="SRP-BTN-BB"]',"[data-street=river]");
          await tap("[data-street=river]","[data-mode=frequency]");
        }else await tap('[data-family="SRP-BTN-BB"]',"[data-mode=frequency]");
        await tap("[data-mode=frequency]","#start:enabled");
        await tap("#start","input[type=number]");
      }
      await keyboard("input[type=number]","frequency");
    });
    await scenario("Open the legal raise editor without executing a bet",async()=>{
      await js("location.assign('../battle/index.html#lobby')");
      await until(()=>js(visible(".battle-enter:enabled")+" || "+visible("#battle-app .actions .primary")),"lobby");
      if (await js(visible(".battle-enter:enabled"))) await tap(".battle-enter","#battle-app .battle-seat");
      else await tap("#battle-app .actions .primary","#battle-app .battle-seat");
      if (await js("document.querySelector('#battle-app .primary')?.textContent==='开始发牌'"))
        await tap("#battle-app .primary",".battle-action-raise:enabled");
      await tap(".battle-action-raise:enabled",".battle-raise-input");
      await keyboard(".battle-raise-input","amount");
    });
  } finally {
    if(previous==="null") await shell("settings","delete","secure",option);
    else if(previous!=="1")await shell("settings","put","secure",option,previous);
  }
};
