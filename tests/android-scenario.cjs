// Invoked by android-emulator.cjs after QEMU, exact AVD and offline checks.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {execFileSync}=require("node:child_process");

module.exports=async function verify({options,scenario,report,install,release,coldStart,until,shell,adb,output}) {
  const avd="RiverNotes_Scenario_V10";
  assert.equal(options.avd,avd);
  assert.equal(options.serial,"emulator-5612");
  const marker=path.resolve(__dirname,"../.work/avd/devices",avd+".avd","launcher-boot-id.txt");
  const boot=fs.readFileSync(marker,"utf8").trim();
  assert.match(boot,/^[0-9a-f-]{36}$/);
  const owned=async()=>assert.equal(await shell("cat","/proc/sys/kernel/random/boot_id"),boot,
    "Only the current guest created by tests/android-start-emulator.ps1 may be tested");
  fs.mkdirSync(output,{recursive:true});
  async function capture(name) {
    await js("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
    await new Promise(done=>setTimeout(done,500));
    assert.doesNotMatch(await shell("dumpsys","window","windows"),/Application Not Responding:/);
    fs.writeFileSync(path.join(output,name+".png"),
      execFileSync(adb,["-s",options.serial,"exec-out","screencap","-p"],
        {windowsHide:true,timeout:30000,maxBuffer:16*1024*1024}));
  }
  let js;
  const visible=selector=>"!!document.querySelector("+JSON.stringify(selector)+")?.getClientRects().length";
  const wait=selector=>until(()=>js(visible(selector)),selector);
  async function tap(selector,target) {
    await wait(selector);
    await js.tap(selector,visible(target));
  }
  async function enter() {
    await owned();
    js=await coldStart(false,true);
    await tap("#entry-train","#training-scenarios");
    await tap("#training-scenarios","[data-family='SRP-BTN-BB']");
    assert.equal(await js("document.querySelectorAll('[data-family]').length"),12);
  }
  const position=()=>js(`(async()=>{
    const {round:r,events}=await ScenarioState.read();
    return r && {id:r.id,index:r.index,count:r.count,answered:r.answers.length,
      questionId:r.questions[r.index]?.questionId,street:r.questions[r.index]?.street,
      events:events.length,feedback:r.answers[r.index]?.grade.label};
  })()`);
  await scenario("install verified v10 debug bytes on the project-private offline guest",async()=>{
    await owned();
    await install(options.apk,10);
  });
  let frozen;
  await scenario("open 12 chapters from home and submit three distinct offline flop decisions",async()=>{
    await enter();
    await capture("map");
    const active=await js("ScenarioState.read().then(s=>ScenarioState.ongoing(s))");
    await tap("[data-family='SRP-BTN-BB']","[data-street=flop]");
    await tap("[data-street=flop]","#start:enabled");
    await tap("#start",active?"#switch":"[data-move]");
    if(active) await tap("#switch","[data-move]");
    const first=await position();
    assert.equal(first.street,"flop");
    assert.equal(first.count,10);
    assert.equal(first.index,0);
    await capture("question");
    report.answerMs=[];
    for (let i=first.index;i<3;i++) {
      const old=await position();
      assert.equal(old.index,i);
      if (old.answered===i) {
        const labels=await js("[...document.querySelectorAll('[data-move]')].map(b=>b.innerText.trim())");
        assert.ok(labels.length>=2 && labels.every(x=>["过牌","下注","弃牌","跟注","加注"].includes(x)));
        const start=performance.now();
        await tap("[data-move]","#feedback");
        report.answerMs.push(Math.round(performance.now()-start));
        const after=await position();
        assert.equal(after.answered,i+1);
        assert.equal(after.events,old.events+1);
        assert.ok(after.feedback);
        assert.equal(after.questionId,old.questionId);
        if (i===0) await capture("feedback");
      }
      await tap("#next","[data-move]");
      await until(async()=> (await position()).index===i+1,"committed next cursor");
    }
    frozen=await position();
    assert.equal(frozen.answered,3);
    assert.equal(frozen.index,3);
    assert.ok(frozen.questionId);
    report.beforeStop=frozen;
    await release();
  });
  await scenario("force-stop and recover the same fourth decision with no extra event",async()=>{
    await enter();
    await tap("#resume","[data-move]");
    report.afterRestart=await position();
    assert.deepEqual(report.afterRestart,frozen);
    await capture("resumed");
  });
};
