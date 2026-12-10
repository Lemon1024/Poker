// Call from the v7 emulator suite after its upgrade/lifecycle checks.
// await require("./android-backup-saf.cjs")({js,shell,until,command,report});
// js is the live debug WebView evaluator with js.tap(), shell/command are bound to its already-verified serial.
// The visible SAF pickers choose one real Downloads file. No URI or File object is injected into WebView.
"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const delay = require("node:timers/promises").setTimeout;

function nativeNodes(xml) {
  return Array.from(xml.matchAll(/<node\s+([^>]+)>/g), ([,attributes]) => {
    const node = Object.fromEntries(Array.from(attributes.matchAll(/([\w-]+)="([^"]*)"/g),m=>[m[1],m[2]]));
    const bounds = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(node.bounds);
    if (bounds) {
      node.x = Math.floor((Number(bounds[1])+Number(bounds[3]))/2);
      node.y = Math.floor((Number(bounds[2])+Number(bounds[4]))/2);
    }
    return node;
  });
}

module.exports = async function backupSaf({js,shell,until,command,report,full=false}) {
  const tag = "gto-saf-"+Date.now()+"-"+crypto.randomBytes(3).toString("hex");
  const filename = tag+".json", badFile = tag+"-invalid.json";
  const dumpPath = "/data/local/tmp/"+tag+".xml";
  const scratch = path.resolve(__dirname,"../.work",tag);
  fs.mkdirSync(scratch,{recursive:true});
  const evidence = {tag,filename,status:"running",pickerActions:[]};
  report.saf = evidence;
  const click = selector => js("document.querySelector("+JSON.stringify(selector)+").click()");
  const fill = (selector,value) => js("(()=>{const el=document.querySelector("+JSON.stringify(selector)+");el.value="+
    JSON.stringify(value)+";el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  const query = term => js("JSON.parse(RiverHistory.page("+JSON.stringify(term)+",0,2))");
  const waitJs = (expression,label) => until(()=>js(expression),label,60000);
  async function nodes() {
    const output = await shell("uiautomator","dump","--compressed",dumpPath);
    if (!/dumped to/i.test(output)) return [];
    return nativeNodes(await shell("cat",dumpPath)).filter(n=>/documentsui$/i.test(n.package || "") &&
      n.enabled==="true" && Number.isFinite(n.x) && Number.isFinite(n.y));
  }
  async function target(find,label) {
    let match, last=[];
    const deadline = Date.now()+30000;
    do {
      last=await nodes();match=last.find(find);
      if (match) return match;
      await delay(200);
    } while(Date.now()<deadline);
    throw Error("DocumentsUI "+label+" missing: "+last.map(n=>n.text||n["content-desc"]||n["resource-id"]).filter(Boolean).slice(-30).join(", "));
  }
  async function tapNative(find,label) {
    const n = await target(find,label);
    evidence.pickerActions.push({action:label,package:n.package,text:n.text,description:n["content-desc"],id:n["resource-id"]});
    await shell("input","tap",String(n.x),String(n.y));
    await delay(250);
  }
  const downloadLabel = s => /^(downloads?|下载|下载内容|下載|下載項目)$/i.test(s || "");
  const drawerButton = n => /show roots|open navigation drawer|显示根目录|显示根位置|打开导航抽屉|顯示根目錄|開啟導覽/i.test(n["content-desc"]) ||
    n["resource-id"]==="android:id/home";
  async function downloads() {
    const list = await nodes();
    if (list.some(n=>downloadLabel(n.text)) && !list.some(drawerButton)) {
      await tapNative(n=>downloadLabel(n.text),"Downloads root");
      return;
    }
    await tapNative(drawerButton,"Open roots menu");
    await tapNative(n=>downloadLabel(n.text),"Downloads root");
  }
  async function openFile(name) {
    await js.tap(full?"#file":"#backup-import");
    await downloads();
    const isFile = n => n.text===name || n["content-desc"]===name;
    if (!(await nodes()).some(isFile)) {
      // A long Downloads directory may keep the newly created file outside the visible grid.
      await tapNative(n=>/search|搜索|搜尋/i.test(n["content-desc"] || "") ||
        /:id\/menu_search$/.test(n["resource-id"]),"Search downloads");
      await shell("input","text",name);
      await shell("input","keyevent","KEYCODE_ENTER");
    }
    await tapNative(isFile,"Open "+name);
  }
  try {
    if (await js("location.pathname!=='/equity.html'")) {
      await js("location.href='/equity.html'");
    }
    await waitJs("location.pathname==='/equity.html' && !!document.querySelector('#backup-import')","equity backup entry");
    if (await js("document.querySelector('#history-dialog').open")) await click("#history-close");
    await click("#mode-fixed");
    await click("#run");
    await waitJs("!document.querySelector('#save').disabled","new synthetic equity result ready");
    const oldTop = (await query("")).records[0]?.id;
    await click("#save");
    const saved = (await query("")).records[0];
    assert.ok(saved?.id && saved.id!==oldTop,"expected a newly appended test hand");
    await click("#history-open");
    await fill("#history-search","");
    await click("#history-list .secondary");
    await fill("#history-name",tag);
    await fill("#history-memo","SAF round trip");
    await click("#history-update");
    const named = await query(tag);
    assert.equal(named.total,1);
    assert.equal(named.records[0].id,saved.id);
    const original = await js("RiverHistory.getRecord("+JSON.stringify(saved.id)+")");
    if (full) {
      assert.equal(await js("RiverHistory.setRestoreId('aaaaaaaa-1234-1234-1234-123456789abc')"),false);
      await js("RiverHistory.writeAvatar('club');RiverHistory.saveRange('SAF','As Ah');location.href='/full-backup.html'");
      await waitJs("typeof FullStorage!=='undefined' && !!document.querySelector('#export')","full entry");
      await js.tap("#export");
      await downloads();
      const name=(await target(n=>n.class==="android.widget.EditText"&&/^poker-full-[0-9]+[.]json$/.test(n.text),"full filename")).text;
      await tapNative(n=>/^(save|保存|儲存)$/i.test(n.text) || /:id\/button1$/.test(n["resource-id"]),"Save full backup");
      await waitJs("document.querySelector('#status')?.textContent.includes('已写入')","SAF write callback");
      const dest=path.join(scratch,name);
      await command(["pull","/sdcard/Download/"+name,dest]);
      const bytes=fs.readFileSync(dest);
      evidence.filename=name;evidence.fileSha256=crypto.createHash("sha256").update(bytes).digest("hex");
      const backup=await require("../web/full-backup").decode(bytes.toString("utf8"));
      assert.equal(backup.data.profile.avatar,"club");
      assert.deepEqual(backup.data.research.history.find(r=>r.id===saved.id),JSON.parse(original));
      assert.equal(await js("RiverHistory.remove("+JSON.stringify(saved.id)+")"),true);
      await js("RiverHistory.writeAvatar('heart')");
      await openFile(name);
      await waitJs("!document.querySelector('#apply')?.disabled","validated SAF preview");
      assert.equal((await query(tag)).total,0);
      const rollback=await js("(async()=>{const file=await document.querySelector('#file').files[0].text();"+
        "const plan=await FullStorage.preview(file,'replace');try{await FullStorage.commit(plan,k=>{if(k==='native')throw Error('fault')})}"+
        "catch(e){return [e.message,RiverHistory.readAvatar(),FullStorage.pending()]}})()");
      assert.match(rollback[0],/已回滚.*fault/);assert.deepEqual(rollback.slice(1),["heart",false]);
      assert.equal((await query(tag)).total,0);
      await js.tap("#apply");
      await waitJs("document.querySelector('#status')?.textContent.includes('恢复完成')","full restore");
      assert.equal((await query(tag)).total,1);
      assert.equal(await js("RiverHistory.readAvatar()"),"heart");
      assert.deepEqual(JSON.parse(await js("RiverHistory.getRecord("+JSON.stringify(saved.id)+")")),JSON.parse(original));
      evidence.status="passed";evidence.rollback=true;return evidence;
    }
    if (!(await js("document.querySelector('#history-dialog details').open"))) await click("#history-dialog details summary");
    await js.tap("#backup-export");
    await downloads();
    await tapNative(n=>n.class==="android.widget.EditText","Unique export filename");
    await shell("input","keycombination","KEYCODE_CTRL_LEFT","KEYCODE_A");
    await shell("input","text",filename);
    await target(n=>n.class==="android.widget.EditText" && n.text===filename,"filename entered");
    await tapNative(n=>/^(save|保存|儲存)$/i.test(n.text) || /:id\/button1$/.test(n["resource-id"]),"Create backup document");
    await waitJs("document.querySelector('#backup-status').textContent.includes('已写入')","native create document callback");
    const hash = await shell("sha256sum","/sdcard/Download/"+filename);
    evidence.fileSha256 = hash.split(/\s+/)[0];
    assert.match(evidence.fileSha256,/^[a-f0-9]{64}$/);
    if (command) {
      const exportedPath=path.join(scratch,filename);
      await command(["pull","/sdcard/Download/"+filename,exportedPath]);
      const bytes=fs.readFileSync(exportedPath);
      assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),evidence.fileSha256);
      const exported=JSON.parse(bytes);
      assert.deepEqual(exported.history.find(entry=>entry.id===saved.id),JSON.parse(original));
      assert.ok(Object.keys(exported.ranges).length);
      assert.ok(exported.training.events.length);
      assert.ok(exported.checkpoints.some(entry=>entry.checkpoint?.iterations>0));
      evidence.exported={history:exported.history.length,ranges:Object.keys(exported.ranges).length,
        trainingEvents:exported.training.events.length,checkpoints:exported.checkpoints.length};
    }
    await fill("#history-search",tag);
    assert.equal(await js("document.querySelectorAll('[data-history-open]').length"),1);
    assert.equal((await query(tag)).records[0].id,saved.id);
    await click("#history-list .secondary");
    assert.equal(await js("document.querySelector('#history-name').value"),tag);
    await click("#history-delete");
    await click("#history-delete");
    assert.equal((await query(tag)).total,0);
    await openFile(filename);
    await waitJs("document.querySelector('#backup-status').textContent.includes('已合并 1 个局面')","selected file restored");
    const restored = await js("JSON.parse(RiverHistory.getRecord("+JSON.stringify(saved.id)+"))");
    assert.deepEqual(restored,JSON.parse(original));
    evidence.restored = {id:saved.id,name:restored.name,note:restored.note,method:restored.result.method};
    await openFile(filename);
    await waitJs("document.querySelector('#backup-status').textContent.includes('已合并 0 个局面')","duplicate import deduplicated");
    assert.equal((await query(tag)).total,1);
    evidence.duplicate = true;
    if (command) {
      const badPath = path.join(scratch,badFile);
      fs.writeFileSync(badPath,'{"format":"invalid"}');
      await command(["push",badPath,"/sdcard/Download/"+badFile]);
      await openFile(badFile);
      await waitJs("document.querySelector('#backup-status').textContent.includes('导入失败')","bad file rejected");
      assert.deepEqual(JSON.parse(await js("RiverHistory.getRecord("+JSON.stringify(saved.id)+")")),restored);
      evidence.invalidRejected = true;
    }
    evidence.status = "passed";
    return evidence;
  } catch (error) {
    evidence.status = "failed";evidence.failure = error.message;
    throw error;
  } finally {
    fs.writeFileSync(path.join(scratch,"saf.json"),JSON.stringify(evidence,null,2)+"\n");
  }
};
