"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),crypto=require("node:crypto");
const pkg="org.rivernotes.poker",digest=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
module.exports=async({options,scenario,report,install,release,coldStart,until,shell,installedDigest,command})=>{
  const {apk,finalMode:mode}=options;
  if(mode==="--release-v24"){
    const baseline="dist/poker-strategy-android-v14-release-2.apk";
    const manifest=require("../reports/product-v24/release-manifest.json");
    assert.equal(digest(baseline),require("../reports/android-build-strategy-v14-release-2.json").sha256);
    assert.equal(digest(apk),manifest.apkSha256);
    assert.equal(manifest.signingCertSha256,require("../reports/android-build-strategy-v14-release-2.json").signer_certificate_sha256);
    assert.equal(await shell("getprop","ro.build.type"),"user");
    assert.equal(await shell("getprop","ro.debuggable"),"0");
    const launch=async()=>{
      await shell("am","force-stop",pkg);
      const launch=await shell("am","start","-W","-n",pkg+"/.MainActivity");
      (report.starts??=[]).push(launch);
      await until(async()=>/topResumedActivity=.*org\.rivernotes\.poker\/\.MainActivity/.test(
        await shell("dumpsys","activity","activities")),"resumed Activity",90000);
      const file="/data/local/tmp/poker-v24-"+Date.now()+".xml";
      await until(async()=>{
        if(!/dumped to/i.test(await shell("uiautomator","dump","--compressed",file)))return false;
        const xml=await shell("cat",file);
        return xml.includes("今天练什么")&&xml.includes("人机对战")&&xml.includes("德扑训练营");
      },"visible offline dashboard",90000);
    };
    await scenario("fresh user image, signed baseline and in-place upgrade",async()=>{
      const installed=(await shell("pm","list","packages",pkg)).split(/\r?\n/).includes("package:"+pkg);
      if(!installed)await install(baseline,14);
      const before=await installedDigest();
      if(before===digest(baseline)){
        await launch();
        report.previousSha256=before;
      }else assert.equal(before,digest(apk),"Unexpected prior software");
      await install(apk,15);
      const manifest=await shell("dumpsys","package",pkg);
      assert.doesNotMatch(manifest,/\bDEBUGGABLE\b/);
      assert.match(manifest,/\bversionName=11\.4\b/);
    });
    await scenario("offline Release dashboard and disabled WebView debugging on user build",async()=>{
      await launch();
      const pid=await shell("pidof",pkg);
      assert.match(pid,/^\d+$/);
      const sockets=await shell("cat","/proc/net/unix");
      assert.match(sockets,/^Num\s+RefCount\s+Protocol.*Inode\s+Path/m);
      assert(!sockets.includes("@webview_devtools_remote_"+pid));
      report.release={build:"user",osDebuggable:false,debugSocket:false,homeVisible:true,offline:true};
    });
    return;
  }
  async function snapshot(js){
    await js("location.href='/full-backup.html'");
    await until(()=>js("typeof FullStorage!=='undefined' && document.readyState==='complete'"),"backup ready",90000);
    return js("(async()=>{const d=(await FullStorage.snapshot()).data;return {hash:await FullBackup.hash(d),"+
      "history:d.research.history.length,sections:Object.keys(d).sort(),pending:FullStorage.pending()}})()");
  }
  if(mode==="--final-v24"){
    const before=await scenario("synthetic data fingerprint before upgrade",async()=>{
      const prior=await installedDigest();
      assert([digest("dist/poker-strategy-android-v15-debug.apk"),digest(apk)].includes(prior));
      report.previousSha256=prior;
      const result=await snapshot(await coldStart(false,true));await release();return result;
    });
    await scenario("in-place Debug upgrade",()=>install(apk,15));
    const js=await coldStart(false,true);
    await scenario("complete storage retained, background and foreground",async()=>{
      const after=await snapshot(js);
      assert.deepEqual(after,before);assert(after.history>0&&!after.pending);
      const origin=await js("performance.timeOrigin");
      await shell("input","keyevent","KEYCODE_HOME");
      await until(()=>js("document.hidden"),"in background");
      await shell("am","start","-W","-n",pkg+"/.MainActivity");
      await until(()=>js("!document.hidden"),"resumed");
      assert.equal(await js("performance.timeOrigin"),origin);
      report.data={before,after,foreground:true};
    });
    return;
  }
  assert.equal(await installedDigest(),digest(apk));
  const js=await coldStart(false,true);
  if(mode==="--saf-final-v24")await scenario("integrated SAF round trip and native rollback",()=>
    require("./android-backup-saf.cjs")({js,shell,until,command,report,full:true}));
  else if(mode==="--restart-final-v24")await scenario("integrated process recovery",()=>
    require("./android-full-restart.cjs")({js,shell,until,release,coldStart,report}));
  else throw Error("unknown device operation");
};
