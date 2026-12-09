const {run,assert,fixture,path}=require("./product-browser-lib.cjs");
run(async({open,report,dir})=>{
  for (const size of [6,9]) {
    const p=await open(390,844,size===9);
    await fixture(p,size);
    await p.addInitScript(()=>{
      window.meter={created:0,started:0,resumed:0,remote:0};
      const Native=window.AudioContext;
      window.AudioContext=class extends Native{
        constructor(){super();meter.created++}
        resume(){meter.resumed++;return super.resume()}
        createOscillator(){const o=super.createOscillator(),start=o.start.bind(o);o.start=(...args)=>{meter.started++;return start(...args)};return o}
      };
      Object.defineProperty(window,"speechSynthesis",{value:{getVoices:()=>[{lang:"zh-CN",localService:false}],speak:()=>meter.remote++}});
    });
    await p.reload();const button=name=>p.getByRole("button",{name,exact:true});
    await button("继续对局").waitFor();
    assert.equal(await p.evaluate(()=>meter.created),0);await button("继续对局").click();
    await p.locator(".battle-reveal-buy").waitFor();assert.equal(await p.evaluate(()=>meter.started),0);
    await button("更多").click();await p.getByText("音效与角色语音",{exact:true}).click();
    await p.getByLabel("主音量").fill("35");await p.getByLabel("台词频率").selectOption("often");
    await p.getByLabel("动作音效").uncheck();await p.getByLabel("角色语音").uncheck();
    await p.screenshot({path:path.join(dir,"audio-"+size+".png")});
    await button("关闭").click();await p.reload();await button("继续对局").click();
    await button("更多").click();await p.getByText("音效与角色语音",{exact:true}).click();
    assert.equal(await p.getByLabel("主音量").inputValue(),"35");assert.equal(await p.getByLabel("台词频率").inputValue(),"often");
    assert.ok(!await p.getByLabel("动作音效").isChecked());assert.ok(!await p.getByLabel("角色语音").isChecked());
    await p.getByLabel("动作音效").check();await p.getByLabel("角色语音").check();await button("关闭").click();
    await p.locator(".battle-reveal-buy").click();await button("取消").click();assert.equal(await p.evaluate(()=>meter.started),0);
    await p.locator(".battle-reveal-buy").click();await button("确认查看").click();await button("全部手牌 · 已购买").waitFor();
    assert.equal(await p.evaluate(()=>meter.started),4);
    await p.evaluate(()=>{window.dispatchEvent(new Event("resize"));document.dispatchEvent(new Event("visibilitychange"));new BroadcastChannel("poker-battle-v1").postMessage(1)});
    await button("更多").click();await button("关闭").click();assert.equal(await p.evaluate(()=>meter.started),4);
    await p.reload();await button("继续对局").click();await button("下一手").waitFor();
    assert.equal(await p.evaluate(()=>meter.started),0);
    await button("下一手").click();await p.waitForFunction(()=>meter.started>=4);
    const meter=await p.evaluate(()=>window.meter);assert.ok(meter.created>0 && meter.remote===0);
    report.checks.at(-1).audio=meter;
    await p.context().close();
  }
}).catch(e=>{console.error(e);process.exitCode=1});
