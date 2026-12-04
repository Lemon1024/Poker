const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function verify({options,scenario,report,install,release,coldStart,until,shell,adb}) {
  const pkg = 'org.rivernotes.poker';
  await scenario('install and verify the offline battle debug APK',()=>install(options.apk,8));
  let js = await coldStart(false,true);
  const wait = (expression,label) => until(()=>js(expression),label,60000);
  const click = selector => js('document.querySelector('+JSON.stringify(selector)+').click()');
  const selector = id => '[data-testid="'+id+'"]';
  const foldSelector = selector('battle-fold')+':enabled';
  const ready = value => '!!document.querySelector('+JSON.stringify(value)+')';
  const confirmFold = `const dialog=document.querySelector('.battle-action-dialog[open]');
    if(dialog?.querySelector('h2')?.textContent==='可以免费过牌') dialog.querySelector('${selector('battle-confirm-action')}').click();`;
  function capture(name) {
    const folder=process.env.POKER_ANDROID_REPORT_DIR || path.resolve(__dirname,'../reports/battle-v8');
    fs.mkdirSync(folder,{recursive:true});
    const image=execFileSync(adb,['-s',options.serial,'exec-out','screencap','-p'],
      {windowsHide:true,timeout:30000,maxBuffer:128*1024*1024});
    fs.writeFileSync(path.join(folder,name),image);
  }
  const findButton = label => "Array.from(document.querySelectorAll('#battle-app button')).find(b=>!b.disabled&&b.textContent==="+JSON.stringify(label)+")";
  const press = label => wait("(()=>{const b="+findButton(label)+";if(!b)return false;b.click();return true;})()",label);
  const openBattle = async () => {
    await js.tap('#open-battle',"location.pathname==='/battle/index.html'");
    await wait("document.querySelectorAll('.room-row').length===6",'six offline rooms');
  };
  const account = () => js('(async()=>{const d=await BattleStore.open();try{return await d.read();}finally{d.close();}})()');
  // Compare the complete persisted account, including deck and RNG, without logging private cards.
  const fingerprint = () => js(`(async()=>{
    const d=await new Promise((resolve,reject)=>{const r=indexedDB.open('river-notes.battle');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const a=await new Promise((resolve,reject)=>{const r=d.transaction('account').objectStore('account').get('active');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    d.close();const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a)));
    return {sha256:Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join(''),version:a.version,
      hand:a.session?.hand?.id,handVersion:a.session?.hand?.version,finished:a.session?.hand?.finished,
      heroLastAction:a.session?.hand?.history.filter(x=>x.seat===0).at(-1)?.type,
      actions:a.session?.hand?.history.length,hands:a.hands};
  })()`);
  const finish = async () => {
    await wait(`(()=>{const fold=document.querySelector('${foldSelector}');if(fold)fold.click();${confirmFold}
      return !!document.querySelector('${selector('battle-settlement')}:enabled')})()`,'settled hand');
  };
  const enter = async (size,mode) => {
    for (const [i,v] of [[0,size],[1,mode]]) await js("(()=>{const e=document.querySelectorAll('.controls select')["+i+"];e.value="+JSON.stringify(String(v))+";e.dispatchEvent(new Event('change'));})()");
    await js.tap('.room-row button',`document.querySelectorAll('${selector('battle-seat')}').length===${size}`);
    await wait(`Array.from(document.querySelectorAll('.battle-seat-avatar')).every(img=>img.complete&&img.naturalWidth>0)`,'local portraits loaded');
    await js.tap(selector('battle-menu'));
    assert.equal(await js("document.querySelector('.battle-drawer[open]').textContent.includes('查看本桌机器人倾向')"),mode==='training');
    await js.tap('.battle-drawer-close');
    assert.equal(await js('document.documentElement.scrollWidth<=innerWidth'),true);
    await press('开始发牌');
    await wait(ready(foldSelector),'hero turn');
  };
  const viewReport = [];
  let trainingRecord;
  await scenario('answer an existing preflop exercise and preserve its progress', async()=>{
    await click('#start-training');
    await wait("document.querySelector('#training-feedback') && !document.querySelector('#training-question').hidden",'training hand');
    if (await js("document.querySelector('#training-feedback').hidden")) await js.tap('#training-actions button');
    await wait("!document.querySelector('#training-feedback').hidden",'saved answer');
    trainingRecord=await js('localStorage.getItem(TrainingSession.key)');
    assert.ok(trainingRecord);
    await click('#training-home');
    await wait("!!document.querySelector('#open-battle')",'home');
    await openBattle();
  });
  // Repeated runs preserve previous records and close any session left on this test AVD.
  if ((await account()).session) {
    await press('继续对局');
    if (!(await account()).session.hand?.finished && (await account()).session.hand) await finish();
    await press('退桌并返还筹码');
    await wait("document.querySelectorAll('.room-row').length===6",'returned to lobby');
  }
  if ((await account()).bankruptcy) await press('领取 200 筹码');
  const start = await account();
  async function keyboard() {
    const raise=selector('battle-raise')+':enabled';
    if (!(await js(ready(raise)))) return;
    await js.tap(raise,ready(selector('battle-raise-editor')+':not([hidden])'));
    const startingHeight=await js('visualViewport.height');
    const field=selector('battle-raise-input');
    const point=await js(`(()=>{const box=document.querySelector('${field}').getBoundingClientRect();
      return {x:(box.x+box.width/2)*devicePixelRatio,y:(box.y+box.height/2)*devicePixelRatio};})()`);
    const insets=await shell('dumpsys','window','displays');
    const statusTop=Number(insets.match(/type=statusBars frame=\[0,0\]\[\d+,(\d+)\] visible=true/)?.[1] || 0);
    await shell('input','tap',String(Math.round(point.x)),String(Math.round(point.y+statusTop)));
    await wait(`document.activeElement?.matches('${field}')===true`,'native touch focused amount field');
    await until(()=>js('document.body.classList.contains("battle-keyboard-open")'),'WebView soft keyboard resized the editor',30000);
    const visible=await js(`(()=>{const bounds=s=>document.querySelector(s).getBoundingClientRect();const controls=[
       '${selector('battle-raise')}','${selector('battle-raise-close')}','${field}','${selector('battle-board')}','${selector('battle-hero-cards')}'];
       return {viewport:visualViewport.height,areas:controls.map(bounds).map(r=>[r.top,r.bottom,r.width]),screen:innerWidth};})()`);
    assert.ok(visible.viewport<startingHeight-80);
    assert.ok(visible.areas.every(([top,bottom,width])=>top>=0&&bottom<=visible.viewport+1&&width>0));
    report.battleSoftKeyboard={startingHeight,...visible,nativeTouch:true};
    capture('android-battle-keyboard.png');
    await shell('input','keyevent','4');
    await until(()=>js(`!document.body.classList.contains('battle-keyboard-open')&&location.pathname==='/battle/index.html'`),'dismiss soft keyboard',30000);
    await js.tap(selector('battle-raise-close'));
  }
  await scenario('play six-handed training; restore a committed decision after Android force-stop',async()=>{
    await enter(6,'training');
    capture('android-battle-table-6.png');
    const before = (await account()).session.hand;
    assert.equal(before.actor,0);
    assert.equal(await js("document.querySelector('#history-nav').disabled"),true);
    assert.equal(await js("!!document.querySelector('.estimate')"),false);
    // Leave the battle page as soon as the committed action paints, before its next scheduled bot.
    await js(`(()=>{const app=document.querySelector('#battle-app');const ob=new MutationObserver(()=>{
      if(app.getAttribute('aria-busy')==='false'&&!document.querySelector('${foldSelector}')){
        ob.disconnect();document.querySelector('a.brand').click();
      }});ob.observe(app,{attributes:true,childList:true,subtree:true});document.querySelector('${foldSelector}').click();${confirmFold}})()`);
    await wait("!!document.querySelector('#open-battle')",'dashboard after action');
    const expected=await fingerprint();
    assert.equal(expected.hand,before.id); assert.ok(expected.handVersion>=before.version+1);
    assert.equal(expected.heroLastAction,'fold'); assert.equal(expected.finished,false);
    await release(); await shell('am','force-stop',pkg);
    js=await coldStart(true,true);
    assert.deepEqual(await fingerprint(),expected);
    report.restoredAccount=expected;
    await openBattle();
    await press('继续对局'); await finish();
    viewReport.push({size:6,mode:'training',net:(await account()).net-start.net});
    await press('整手复盘');
    await wait("document.querySelector('.estimate')?.textContent.includes('联合抽样')",'WebView analysis Worker estimate');
    report.sample=await js("document.querySelector('.estimate').textContent");
    await press('加入复练本');
    await wait("document.querySelector('#notice').textContent.includes('已加入')",'review marked');
    await press('返回牌桌'); await press('退桌并返还筹码');
    await wait("document.querySelectorAll('.room-row').length===6",'cashout');
  });
  await scenario('finish a nine-handed challenge hand with hidden role parameters',async()=>{
    await enter(9,'challenge');
    capture('android-battle-table-9.png');
    await keyboard();
    assert.ok((await account()).session.roster.slice(1).every(p=>Object.keys(p).join(',')==='name'));
    await finish();
    const after=await account();
    assert.equal(after.hands,start.hands+2);
    assert.ok(after.stats.some(r=>r.size===9 && r.mode==='challenge'));
    assert.ok(after.stats.some(r=>r.size===6 && r.mode==='training'));
    viewReport.push({size:9,mode:'challenge',net:after.net-start.net-viewReport[0].net});
    report.tables=viewReport;
    assert.ok(report.battleSoftKeyboard,'Expected the numeric editor to be exercised with the real soft keyboard');
    await press('退桌并返还筹码');
    await wait("document.querySelectorAll('.room-row').length===6",'second cashout');
  });
  await scenario('old training data survives; equity and river Workers remain reachable',async()=>{
    await click('a.brand');
    await wait("!!document.querySelector('#start-training')",'home');
    await click('#start-training');
    await wait("!!document.querySelector('#training-feedback')",'training');
    assert.equal(await js('localStorage.getItem(TrainingSession.key)'),trainingRecord);
    await click('#training-home');
    await wait("!!document.querySelector('#open-equity')",'home tools');
    await click('#open-equity');
    await wait("document.querySelector('#job-status')?.textContent==='计算完成'",'equity Worker');
    await click('a[href="index.html"]');
    await wait("!!document.querySelector('#open-strategy')",'river tool');
    await click('#open-strategy');
    await wait("!!document.querySelector('#gto-run')",'river screen');
    await js("document.querySelector('#gto-run').click();document.querySelector('#gto-pause').click()");
    await wait("document.querySelector('#gto-badge')?.textContent==='已暂停' && !!RiverHistory.readActiveCheckpoint()",'durable solver checkpoint');
  });
  if (options.upgrade) await scenario('start the byte-verified release APK offline with retained training progress',async()=>{
    await click('a[href="../index.html"]');
    await wait("document.querySelector('#start-training')?.textContent.includes('继续训练') && !!document.querySelector('#open-battle')",'debug dashboard reference');
    await js('window.scrollTo(0,0);document.fonts.ready');
    function capture(...flags) {
      return execFileSync(adb,['-s',options.serial,'exec-out','screencap',...flags],
        {windowsHide:true,timeout:20000,maxBuffer:128*1024*1024});
    }
    function dashboardPixels() {
      const raw=capture(),width=raw.readUInt32LE(0),height=raw.readUInt32LE(4);
      const header=raw.length-width*height*4;
      assert.ok([12,16].includes(header));
      // Compare the app content with the DOM-verified debug dashboard on this same screen.
      // Exclude Android status/navigation bars and clock with a proportional vertical crop.
      const first=header+Math.ceil(height*.10)*width*4, end=header+Math.floor(height*.90)*width*4;
      return createHash('sha256').update(raw.subarray(first,end)).digest('hex');
    }
    const reference=dashboardPixels();
    await release();
    await install(options.upgrade,8);
    assert.doesNotMatch(await shell('dumpsys','package',pkg),/\bDEBUGGABLE\b/);
    await shell('am','force-stop',pkg);
    report.releaseLaunch=await shell('am','start','-W','-n',pkg+'/.MainActivity');
    await until(()=>dashboardPixels()===reference,'release dashboard matches debug rendering',60000);
    report.releaseDashboardPixelHash=reference;
    const artifactDir=process.env.POKER_ANDROID_REPORT_DIR || path.resolve(__dirname,'../reports/battle-v8');
    fs.mkdirSync(artifactDir,{recursive:true});fs.writeFileSync(path.join(artifactDir,'android-release.png'),capture('-p'));
    report.releaseVisible=['继续训练','人机对战'];
  });
};
