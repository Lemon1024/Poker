// Physical screen taps on the specific private AVD used by android-scenario.cjs.
const {execFileSync}=require("node:child_process"),fs=require("node:fs"),assert=require("node:assert/strict");
const dir="reports/scenario-training/android/",pkg="org.rivernotes.poker";
const runtime=require("../reports/scenario-training/android/runtime.json");
const build=require("../reports/android-build-strategy-v10-release.json");
const adb=(...args)=>execFileSync(".work/toolchain/android-sdk/platform-tools/adb.exe",["-s","emulator-5612",...args],{timeout:60000,windowsHide:true});
const shell=(...args)=>adb("shell",...args).toString().trim();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const shot=name=>fs.writeFileSync(dir+"release-"+name+".png",adb("exec-out","screencap","-p"));
(async()=>{
  assert.equal(runtime.status,"passed");
  assert.equal(shell("getprop","ro.boot.qemu.avd_name"),"RiverNotes_Scenario_V10");
  assert.equal(shell("cat","/proc/sys/kernel/random/boot_id"),fs.readFileSync(".work/avd/devices/RiverNotes_Scenario_V10.avd/launcher-boot-id.txt","utf8").trim());
  assert.match(shell("dumpsys","connectivity"),/Active default network: (?:none|null|-1)/);
  assert.match(adb("install","-r","dist/"+build.artifact).toString(),/Success/);
  const installed=shell("pm","path",pkg).replace(/^package:/,"");
  assert.equal(shell("sha256sum",installed).split(/\s/)[0],build.sha256);
  assert.doesNotMatch(shell("dumpsys","package",pkg),/\bDEBUGGABLE\b|android.permission.INTERNET/);
  shell("am","force-stop",pkg);
  shell("am","start","-W","-n",pkg+"/.MainActivity");
  await wait(4500);
  shot("home");
  for(const [selector,page] of [["#entry-train","lobby"],["#training-scenarios","map"],["#resume","question"]]){
    const win=shell("dumpsys","window");
    assert.match(win,/mCurrentFocus=.*org.rivernotes.poker/);
    const {x,y}=runtime.touches.findLast(t=>t.selector===selector).cssPixels;
    shell("input","tap",String(Math.round(x)),String(Math.round(y)+24));
    await wait(1500);
    shot(page);
  }
  fs.writeFileSync(dir+"release.json",JSON.stringify({apk:build.artifact,installedSHA256:build.sha256,debuggable:false,
    avd:runtime.device.avd,offline:true,visualCheck:"Compare release-question.png with resumed.png"},null,2));
})().catch(e=>{console.error(e.message.slice(0,400));process.exitCode=1;});
