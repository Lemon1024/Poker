const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
module.exports=async({options,scenario,report,install,coldStart,until,adb,productReportDir})=>{
  const shot=name=>fs.writeFileSync(path.join(productReportDir,name+".png"),
    execFileSync(adb,["-s",options.serial,"exec-out","screencap","-p"],{windowsHide:true,timeout:45000,maxBuffer:16*1024*1024}));
  let js;
  const wait=(text,label)=>until(()=>js(text),label,90000);
  const visible=s=>"!!document.querySelector("+JSON.stringify(s)+")?.getClientRects().length";
  const goto=async url=>{await js("location.href="+JSON.stringify(url)+";true")};
  await scenario(options.finalMode?"V2.4 Debug, isolated offline WebView":"V2.3 Debug, isolated offline WebView",async()=>{
    await install(options.apk,options.finalMode?15:14);
    js=await coldStart(false,true);
    await goto("/battle/index.html");await wait(visible(".battle-wallet"),"lobby");
    report.viewport=await js("({width:innerWidth,height:innerHeight,audio:typeof AudioContext,voice:typeof speechSynthesis})");
    assert.equal(await js("typeof BattleAudio.create"),"function");
  });
  await scenario("9 seats, real decisions, settled dock, purchase and reload",async()=>{
    await js(`(async()=>{
      localStorage.setItem("poker-battle-fast-motion","on");
      const db=await BattleStore.open();
      try {
        let a=await db.read();
        const send=async(type,payload)=>{a=await db.execute(BattleSession.command(a,type,payload))};
        if(!a.session)await send("enter",{roomId:1,mode:"training",size:9});
        if(!a.session.number)await send("start");
        for(let i=0;i<120 && a.session.hand && !a.session.hand.finished;i++){
          if(a.session.hand.actor===0)await send("act",{action:{type:"fold"}});
          else await send("bot");
        }
        if (!BattleSession.currentId(a))throw Error("did not settle");
        return true;
      }finally{db.close()}
    })()`);
    await goto("/index.html");await wait(visible("#entry-train"),"return to home");
    await goto("/battle/index.html#table");await wait(visible(".battle-settlement-dock"),"dock");
    report.dock=await js(`({scroll:scrollY,buttons:[...document.querySelectorAll(".battle-settlement-dock button")].map(b=>{
      const r=b.getBoundingClientRect();return {text:b.innerText,top:r.top,bottom:r.bottom,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
    })})`);
    assert.equal(report.dock.scroll,0);assert.ok(report.dock.buttons.every(b=>b.hit&&b.bottom<=report.viewport.height));
    assert.deepEqual(report.dock.buttons.slice(0,2).map(b=>b.text),["下一手","退桌"]);shot("android-dock");
    if(await js(visible(".battle-reveal-buy"))){
      await js.tap(".battle-reveal-buy",visible(".battle-drawer[open]"));
      await js.tap(".battle-drawer .primary",visible(".battle-paid-cards")+' || !!document.querySelector(".battle-paid-cards")');
    }
    const origin=await js("performance.timeOrigin");
    await js("location.reload();true");await wait("performance.timeOrigin!=="+origin+" && document.querySelectorAll('.battle-seat-cards [role=img]').length===18","paid cards");
    report.receipt=await js(`(async()=>{const d=await BattleStore.open();try{const a=await d.read(),r=await d.handReveal(a.lastHandId);
      return {fee:r.feeChips,stack:a.session.stacks[0],after:r.after,count:r.players.length}}finally{d.close()}})()`);
    assert.equal(report.receipt.fee,4);assert.equal(report.receipt.count,9);assert.equal(report.receipt.after,report.receipt.stack);
    shot("android-paid");
    await js.tap(".battle-settlement-actions button:last-child",visible(".battle-enter"));
  });
  await scenario("river Worker, card editor and invalidation",async()=>{
    await goto("/strategy/index.html");await wait(visible("#gto-run"),"river input");
    await js("document.querySelector('#gto-limit').value='40';true");await js.tap("#gto-run",visible("#gto-results"));
    await js.tap("#gto-edit-pocket",visible("#gto-picker[open]"));
    assert.equal(await js("document.querySelectorAll('#gto-deck [data-card]').length"),52);
    assert.ok(await js("document.querySelector('#gto-picker').scrollWidth<=document.querySelector('#gto-picker').clientWidth+1"));
    shot("android-picker");
    await js.tap("#gto-deck [data-card='4c']");await js.tap("#gto-deck [data-card='5s']");
    await js.tap("#gto-picker-apply","document.querySelector('#gto-results').hidden");
    await js.tap("#gto-run",visible("#gto-results"));
    assert.ok(await js("[...document.querySelector('#gto-hand').options].some(o=>o.value.includes('4c')&&o.value.includes('5s'))"));
  });
};
