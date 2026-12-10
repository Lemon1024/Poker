"use strict";
const assert=require("node:assert/strict");
module.exports=async({js,shell,until,release,coldStart,report})=>{
  await js("location.href='/full-backup.html'");
  await until(()=>js("typeof FullStorage!=='undefined'"),"backup page");
  await js("(async()=>{const d=(await FullStorage.snapshot()).data;"+
    "d.profile.name=d.profile.name==='进程恢复甲'?'进程恢复乙':'进程恢复甲';"+
    "const file=await FullBackup.encode(d,{platform:'android',appVersion:RiverHistory.appVersion()});"+
    "const plan=await FullStorage.preview(file,'replace');window.expected=d.profile.name;"+
    "FullStorage.commit(plan,k=>k==='native'?new Promise(()=>{window.interrupted=true}):null)"+
    ".catch(e=>window.failure=e.message)})()");
  await until(()=>js("window.interrupted||window.failure"),"native transaction committed");
  assert.equal(await js("window.failure||''"),"");
  const name=await js("window.expected");
  assert.equal(await js("!!RiverHistory.restorePending()"),true);
  await release();
  await shell("am","force-stop","org.rivernotes.poker");
  const next=await coldStart(true,true,true);
  await next.tap("#resume");
  await until(()=>next("document.querySelector('#status').textContent.includes('恢复完成')"),"verified restore");
  assert.equal(await next("FullStorage.pending()"),false);
  assert.equal(await next("localStorage.getItem(PokerProfile.key)"),name);
  assert.notEqual(report.starts.at(-1).pid,report.starts.at(-2).pid);
  report.restart={cut:"after SQLite and preferences, before localStorage",verified:true};
};
