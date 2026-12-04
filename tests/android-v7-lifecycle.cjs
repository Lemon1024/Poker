const assert = require('node:assert/strict');
const cardControls = require('./card-controls.cjs');

module.exports = async function verify({js,shell,until,report,scenario,coldStart,release}) {
  const click=selector=>js('document.querySelector('+JSON.stringify(selector)+').click()');
  const fill=(selector,value,event='input')=>js('(()=>{const n=document.querySelector('+JSON.stringify(selector)+');'+
    'n.value='+JSON.stringify(value)+';n.dispatchEvent(new Event('+JSON.stringify(event)+',{bubbles:true}));})()');
  const wait=(expression,label)=>until(()=>js(expression),label,60000);
  const {setHand}=cardControls({click,fill,count:s=>js('document.querySelectorAll('+JSON.stringify(s)+').length'),
    readCards:s=>js('Array.from(document.querySelectorAll('+JSON.stringify(s+' [data-slot]')+'),b=>b.dataset.card)')});
  const result=()=>js("document.querySelector('[data-prob=equity]').textContent");
  await scenario('touch numeric range, compute fixed flop and inspect next-card blockers',async()=>{
    await click('#open-equity');
    await wait("document.querySelector('#job-status')?.textContent==='计算完成'",'first result');
    await js.tap('#mode-range');
    await setHand('#hero-preview','As Ks');await setHand('#board-preview','2s 7s Td');
    await fill('#range-kind','weighted','change');
    await js.tap('#matrix-range');
    assert.equal(await js("document.querySelectorAll('.numeric-grid button').length"),169);
    await click('.numeric-editor details:nth-of-type(2) summary');
    await fill('[data-expression]','9c9d');
    await js.tap('[data-parse]');await js.tap('[data-apply]');
    await js.tap('#run');
    await wait("document.querySelector('#job-status').textContent==='计算完成'",'exact flop');
    const counters=await js("document.querySelector('#rows details').textContent");
    assert.match(counters,/赢 545 · 平 0 · 输 445/);
    assert.equal(await result(),'55.05%');
    await js.tap('#next-cards summary');
    assert.equal(await js("document.querySelectorAll('#next-card-rows tr').length"),47);
    assert.match(await js("document.querySelector('#next-card-rows [data-card=\"9c\"]').textContent"),/不可能出现/);
    report.flop={counts:counters,method:await js("document.querySelector('#method').textContent")};
  });
  await scenario('home and screen lock cancel active Worker; cold restart restores persistent data',async()=>{
    await click('#mode-fixed');
    await fill('#simulation-samples','10000000');
    for (const key of ['KEYCODE_HOME','KEYCODE_SLEEP']) {
      await click('#run');
      await shell('input','keyevent',key);
      if (key==='KEYCODE_SLEEP') {
        await until(async()=>/mWakefulness=Asleep|Display Power: state=OFF/i.test(await shell('dumpsys','power')),'screen off',15000);
        await shell('input','keyevent','KEYCODE_WAKEUP');
        await shell('wm','dismiss-keyguard');
      }
      await shell('am','start','-W','-n','org.rivernotes.poker/.MainActivity');
      await wait("document.querySelector('#job-status').textContent.includes('已取消计算')",'cancel on '+key);
      assert.equal(await result(),'—');
    }
    await click('a[href="index.html"]');
    await wait("location.pathname==='/index.html' && !!document.querySelector('#open-strategy')",'home');
    await click('#open-strategy');
    await wait("location.pathname==='/strategy/index.html' && typeof RiverRunner==='object'",'strategy');
    await js("document.querySelector('#gto-run').click();document.querySelector('#gto-pause').click()");
    await wait("document.querySelector('#gto-badge').textContent==='已暂停' && !!RiverHistory.readActiveCheckpoint()",'fresh paused checkpoint on disk');
    const snapshot=()=>js(`({saved:JSON.parse(RiverHistory.page('',0,12)).records.map(r=>r.id),
      ranges:RiverHistory.readRanges(),training:localStorage.getItem('river-notes.training.v1'),
      checkpoint:RiverHistory.readActiveCheckpoint(),checkpointLibrary:RiverHistory.readCheckpointLibrary()})`);
    const before=await snapshot();
    assert.ok(before.saved.length && before.training && before.checkpoint);
    await release();
    js=await coldStart(false,true);
    assert.deepEqual(await snapshot(),before);
    report.lifecycle={home:true,lock:true,processRestart:true,visibleSavedRecords:before.saved.length};
  });
};
