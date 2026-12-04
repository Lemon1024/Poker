const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");

module.exports = async function verify({options, scenario, report, install, release, coldStart, until, shell, adb, productReportDir}) {
  const pkg = "org.rivernotes.poker";
  assert.ok(options.baseline && options.upgrade, "--product requires v8 debug, v9 debug and v9 release APKs");
  fs.mkdirSync(productReportDir, {recursive: true});
  const capture = name => fs.writeFileSync(path.join(productReportDir, name),
    execFileSync(adb, ["-s", options.serial, "exec-out", "screencap", "-p"],
      {windowsHide: true, timeout: 30000, maxBuffer: 128 * 1024 * 1024}));
  let js;
  const wait = (expression, label) => until(() => js(expression), label, 60000);
  const visible = selector => `!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`;
  const brand = name => `document.title.includes(${JSON.stringify(name)})`;
  const nav = (name, target) => js.tap(`[data-product-nav] a[href$="${name}"]`, `location.pathname==='${target}'`);
  const account = () => js(`(async()=>{const db=await BattleStore.open();try{
    return {state:await db.read(),records:await db.history(4)};
  }finally{db.close();}})()`);
  const foldSelector = '[data-testid="battle-fold"]:enabled';
  async function tapButton(name) {
    const match = `[...document.querySelectorAll('#battle-app button:not(:disabled)')].find(b=>b.textContent===${JSON.stringify(name)}&&b.getClientRects().length)`;
    await wait(`!!(${match})`, name);
    const target = await js(`(()=>{const b=${match};b.id='product-test-target';return '#'+b.id;})()`);
    await js.tap(target, "true");
  }
  async function fold() {
    await wait(visible(foldSelector), "hero fold control");
    await js.tap(foldSelector, "true");
    const confirmation = '.battle-action-dialog[open] [data-testid="battle-confirm-action"]';
    if (await js(visible(confirmation))) await js.tap(confirmation, "true");
    await wait(visible('[data-testid="battle-settlement"]:enabled'), "settled hand details");
  }
  let original, training;
  await scenario("create training history and a saved live table on the v8 APK", async () => {
    await install(options.baseline, 8);
    js = await coldStart(false, true);
    await js.tap("#start-training", "location.pathname==='/training/index.html'");
    await wait(visible("#training-actions button"), "first offline training question");
    await js.tap("#training-actions button", visible("#training-feedback"));
    training = await js("localStorage.getItem(TrainingSession.key)");
    assert.ok(training);
    await js.tap("#training-home", "location.pathname==='/index.html'");
    await js.tap("#open-battle", "location.pathname==='/battle/index.html'");
    await wait(visible(".room-row button:not(:disabled)"), "v8 lobby");
    await js.tap(".room-row button:not(:disabled)", visible('[data-testid="battle-seat"]'));
    await tapButton("开始发牌");
    await fold();
    await tapButton("下一手");
    await wait(visible(foldSelector), "v8 saved hero turn");
    original = await account();
    assert.equal(original.state.hands, 1);
    assert.equal(original.records.length, 1);
    assert.equal(original.state.session.hand.finished, false);
    await release();
  });
  await scenario("cover-install v9 and use Home, GTO and Profile offline", async () => {
    await install(options.apk, 9);
    js = await coldStart(false, true);
    await wait(brand("德扑训练营"), "new app title");
    await wait(visible("#home-session"), "home detects the original table");
    assert.deepEqual(await account(), original);
    assert.equal(await js("localStorage.getItem(TrainingSession.key)"), training);
    await wait("document.querySelector('.product-brand img').naturalWidth>0", "SVG brand image from Android whitelist");
    capture("home.png");
    await nav("preflop/index.html", "/preflop/index.html");
    await wait(visible("#preflop-matrix .preflop-cell"), "six-handed chart");
    await js.tap('.preflop-size [data-size="9"]', "document.querySelector('#preflop-table').dataset.size==='9'");
    assert.equal(await js("document.querySelectorAll('#preflop-table button').length"), 9);
    assert.equal(await js("document.querySelectorAll('.preflop-cell').length"), 169);
    capture("gto-9.png");
    await nav("profile/index.html", "/profile/index.html");
    await wait("document.querySelector('#profile-hands')?.textContent==='1'", "profile ledger projection");
    await js("document.querySelector('#profile-input').value='设备验收';document.querySelector('#profile-form').requestSubmit()");
    assert.equal(await js("document.querySelector('#profile-name').textContent"), "设备验收");
    capture("profile.png");
    await js.tap("#profile-play", "location.pathname==='/battle/index.html'&&location.hash==='#table'");
    await wait(visible(foldSelector), "v8 hand resumes on the v9 table");
    assert.deepEqual(await account(), original);
    assert.equal(await js("!document.querySelector('[data-product-nav]').getClientRects().length"), true);
    capture("resumed-battle.png");
    await fold();
    await tapButton("整手复盘");
    await wait(visible(".battle-review-focus"), "v9 compact review");
    capture("review.png");
    report.retained = {hands: original.state.hands, activeVersion: original.state.session.hand.version,
      wallet: original.state.wallet, activeViewAndHistoryEqual: true, trainingEqual: true};
    await release();
  });
  await scenario("start the byte-verified v9 release and read its Android UI", async () => {
    await install(options.upgrade, 9);
    assert.doesNotMatch(await shell("dumpsys", "package", pkg), /\bDEBUGGABLE\b/);
    await shell("am", "force-stop", pkg);
    report.releaseLaunch = await shell("am", "start", "-W", "-n", pkg + "/.MainActivity");
    const dump = "/data/local/tmp/poker-product-v9.xml";
    await until(async () => {
      const result = await shell("uiautomator", "dump", "--compressed", dump);
      if (!/dumped to/i.test(result)) return false;
      const ui = await shell("cat", dump);
      return /德扑训练营/.test(ui) && /继续训练/.test(ui) && /继续对局/.test(ui);
    }, "native v9 brand and retained training/session entry", 90000);
    capture("release-home.png");
  });
  await scenario("find the v9 app icon and name in the Android launcher", async () => {
    await shell("input", "keyevent", "KEYCODE_HOME");
    const display = await shell("wm", "size");
    const [, width, height] = display.match(/(\d+)x(\d+)/).map(Number);
    const coord = fraction => String(Math.round(height * fraction));
    const center = String(Math.round(width / 2));
    await shell("input", "swipe", center, coord(.85), center, coord(.27), "320");
    const dump = "/data/local/tmp/poker-product-launcher.xml";
    await until(async () => {
      const result = await shell("uiautomator", "dump", "--compressed", dump);
      if (!/dumped to/i.test(result)) return false;
      const ui = await shell("cat", dump);
      if (/德扑训练营/.test(ui)) return true;
      await shell("input", "swipe", center, coord(.80), center, coord(.32), "250");
      return false;
    }, "launcher displays the installed poker app", 30000);
    capture("launcher.png");
  });
};
