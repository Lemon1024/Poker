const assert = require('node:assert/strict');

// Shared assertions for the standalone file and the installed Android WebView.
module.exports = async function exercisePreflop(js, waitFor) {
  const $ = locator => 'document.querySelector('+JSON.stringify(locator)+')';
  const text = locator => js($(locator)+'.textContent');
  const cell = hand => '#preflop-matrix [data-hand='+JSON.stringify(hand)+']';
  const select = async (id,value) => {
    const selector='#preflop-'+id;
    if (js.select) return js.select(selector,value);
    await js(`(()=>{const el=${$(selector)};el.value=${JSON.stringify(value)};
      el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  };
  const options = id => js(`Array.from(${$('#preflop-'+id)}.options,option=>option.value)`);
  const tier = move => js($('#preflop-tiers [data-action='+move+']')+'.dataset.tier');
  const mark = hand => js($(cell(hand))+'.dataset.mark');
  const navigate = js.navigate || js.tap;

  await navigate('#open-preflop');
  await waitFor("document.querySelectorAll('.preflop-cell').length===169",'169 hand classes');
  await select('source-select','');
  await select('mode','open');
  assert.ok(await js('window.innerWidth<window.innerHeight'),'portrait viewport');
  assert.ok(await js('document.documentElement.scrollWidth<=window.innerWidth'),'matrix fits portrait viewport');
  assert.equal(await text('#preflop-version'),'1.0.0');
  assert.deepEqual(await options('hero'),['UTG','HJ','CO','BTN','SB']);
  await select('hero','UTG');
  await js.tap('.preflop-filters summary');
  await select('action','raise');
  await select('frequency','low');
  assert.equal(await mark('AA'),'unmatched');
  assert.equal(await mark('A7s'),'low');
  await js.tap(cell('A7s'));
  assert.equal(await tier('raise'),'low');
  assert.equal(await tier('fold'),'high');

  await select('mode','vsOpen');
  await select('hero','BTN');
  await select('opponent','UTG');
  assert.deepEqual(await options('opponent'),['UTG','HJ','CO']);
  await js.tap(cell('99'));
  assert.equal(await tier('call'),'high');
  await select('opponent','CO');
  assert.equal(await js($('#preflop-hand')+'.value'),'99');
  assert.equal(await tier('threeBet'),'high');
  assert.equal(await text('#preflop-tiers [data-action="threeBet"]'),'首选 加注');
  assert.match(await text('#preflop-metadata'),/开池累计 2\.5 BB.*3-bet 累计 7\.5 BB/);
  assert.doesNotMatch(await text('#preflop-tiers'),/\d\s*BB|加到/);
  await select('frequency','high');
  assert.equal(await mark('99'),'high');
  assert.equal(await mark('A5s'),'unmatched');
  await select('frequency','low');
  assert.equal(await mark('99'),'unmatched');
  assert.equal(await mark('A5s'),'low');
  await js.tap(cell('A5s'));
  assert.equal(await tier('threeBet'),'low');
  assert.match(await text('#preflop-reason'),/阻挡/);

  await select('mode','vsThreeBet');
  await select('opponent','BB');
  assert.match(await text('#preflop-line'),/6 人桌.*BTN 对 BB.*面对 3-bet/);
  assert.match(await text('#preflop-metadata'),/开池累计 2\.5 BB.*3-bet 累计 10 BB.*4-bet 累计 22 BB/);
  await select('hand','AA');
  assert.equal(await tier('fourBet'),'high');
  assert.equal(await text('#preflop-tiers [data-action="fourBet"]'),'首选 加注');
  await select('hero','UTG');
  await js.tap(cell('72o'));
  assert.equal(await mark('72o'),'outside');
  assert.equal(await text('#preflop-reason'),'此牌不在该位置此前开池范围。');
  assert.equal(await text('#preflop-tiers'),'');
  await select('hero','SB');
  assert.deepEqual(await options('opponent'),['BB']);
  assert.match(await text('#preflop-line'),/6 人桌.*SB 对 BB.*面对 3-bet/);
  assert.match(await text('#preflop-metadata'),/开池累计 3 BB.*3-bet 累计 9 BB/);
  await select('mode','vsOpen');
  await select('hero','BB');
  await select('opponent','SB');
  await js.tap(cell('AA'));
  assert.equal(await tier('threeBet'),'high');
  assert.equal(await text('#preflop-tiers [data-action="threeBet"]'),'首选 加注');
  assert.match(await text('#preflop-metadata'),/开池累计 3 BB.*3-bet 累计 9 BB/);
  assert.deepEqual(await js(`Array.from(document.querySelectorAll('#preflop-numeric-actions [data-field="frequency"], #preflop-numeric-actions [data-field="ev"]'),node=>node.textContent)`),
    Array(6).fill('—'),'teaching bands must not become numerical solver data');

  await navigate('#preflop-home');
  await waitFor("!!document.querySelector('#start-training') || document.querySelector('#job-status')?.textContent==='计算完成'",'return to home');
};
