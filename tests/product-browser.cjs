// Validate the three product entries in disposable offline browser contexts.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");

const root = path.resolve(__dirname, "..");
const entry = pathToFileURL(process.env.POKER_ENTRY || path.join(root, "index.html"));
const output = process.env.POKER_REPORT_DIR || path.join(root, ".work", "product-browser");
fs.mkdirSync(output, {recursive: true});
process.env.TEMP = process.env.TMP = process.env.TMPDIR = output;
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
const report = {viewports: [], flows: [], errors: [], external: []};
const viewports = [[320, 568], [320, 640], [360, 780], [430, 932], [1366, 768], [360, 640], [390, 844], [412, 915], [768, 1024], [915, 412]];
const url = value => new URL(value, entry).href;
const nav = page => page.getByRole("navigation", {name: "主导航"});
const navItem = (page, name) => nav(page).getByRole("link", {name, exact: true});
async function readyHome(page) {
  await page.waitForFunction(() => !document.querySelector("#home-setup").hidden);
  if (!await page.locator("#play").evaluate(node=>node.open)) await page.locator("#play summary").click();
}
const readyProfile = page => page.waitForFunction(() => {
  const wallet = document.getElementById("profile-wallet");
  return wallet && wallet.textContent !== "—";
});
const accept = (page, selector, text) => page.waitForFunction(([id, value]) => document.querySelector(id).textContent === value, [selector, text]);
const shot = (page, file) => page.screenshot({path: path.join(output, file)});
const button = (page, name) => page.getByRole("button", {name, exact: true});
const saveReport = () => fs.writeFileSync(path.join(output, "product-browser.json"), JSON.stringify(report, null, 2));

async function observe(context) {
  const page = await context.newPage();
  page.on("pageerror", error => report.errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") report.errors.push(message.text()); });
  page.on("request", request => { if (/^(https?|wss?):/.test(request.url())) report.external.push(request.url()); });
  return page;
}

function snapshot(page) {
  return page.evaluate(async () => {
    const db = await BattleStore.open();
    try { return await db.read(); }
    finally { db.close(); }
  });
}

async function activeNav(page, label) {
  const current = nav(page).locator("[aria-current=page]");
  await current.first().waitFor();
  assert.equal(await current.count(), 1);
  assert.equal(await current.textContent(), label);
  assert.deepEqual(await nav(page).getByRole("link").allTextContents(), ["首页", "GTO", "我的"]);
  const geometry = await current.evaluate(link => {
    const {left, top, width, height} = link.getBoundingClientRect();
    return {width, height, hit: link.contains(document.elementFromPoint(left + width / 2, top + height / 2)),
      bottomDock: Math.abs(link.closest("nav").getBoundingClientRect().bottom - innerHeight) < 1,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth};
  });
  assert.ok(geometry.width >= 44 && geometry.height >= 44 && geometry.hit, JSON.stringify(geometry));
  assert.equal(geometry.bottomDock, true, label + " 使用底部导航");
  assert.equal(geometry.horizontalOverflow, false, label + " 横向溢出");
}

async function responsive(browser) {
  const context = await browser.newContext({offline: true});
  try {
    const page = await observe(context);
    for (const [width, height] of viewports) {
      await page.setViewportSize({width, height});
      await page.goto(entry.href);
      await readyHome(page);
      await activeNav(page, "首页");
      for(const id of ["open-fixed","open-strategy"])assert.ok(await page.locator("#"+id).isVisible());
      if(width===390){
        await page.locator("#open-fixed").click();
        assert.equal(await page.locator("#mode-fixed").getAttribute("aria-pressed"),"true");
        await page.locator("#mode-range").click();
        await page.goBack();
        await page.locator("#open-strategy").click();
        await page.waitForURL(/strategy\/index.html/);
        await page.goBack();
        await readyHome(page);
      }
      assert.equal(await page.locator(".home-room").count(), 6);
      assert.equal(await page.locator(".product-brand img").evaluate(img => img.complete && img.naturalWidth > 0), true);
      await shot(page, `home-${width}x${height}.png`);
      if (width === 390) {
        await page.locator("#open-equity").scrollIntoViewIfNeeded();
        await shot(page, "home-390x844-learning.png");
      }
      assert.ok(await button(page, "开始对战").evaluate(node => {
        node.scrollIntoView({block:"center"});
        const r = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }), "移动底栏不遮挡滚动到操作区后的开始按钮");
      await navItem(page, "GTO").click();
      await activeNav(page, "GTO");
      await navItem(page, "我的").click();
      await readyProfile(page);
      await activeNav(page, "我的");
      assert.equal(await page.locator("#profile-bb100").textContent(), "—");
      await shot(page, `profile-${width}x${height}.png`);
      report.viewports.push({width, height, pages: ["首页", "GTO", "我的"]});
    }
  } finally { await context.close(); }
}

async function productFlow(browser) {
  const context = await browser.newContext({offline: true, viewport: {width: 390, height: 844}});
  try {
    const page = await observe(context);
    await page.goto(entry.href);
    await readyHome(page);
    const initial = await snapshot(page);
    assert.deepEqual([initial.wallet, initial.grants, initial.hands, initial.session], [200, 200, 0, null]);
    await page.getByText("大师场", {exact: true}).click();
    assert.equal(await button(page, "开始对战").isDisabled(), true);
    assert.equal(await button(page, "领取起步筹码").isVisible(), false);
    await page.getByText("新手场", {exact: true}).click();
    await page.getByText("9 人", {exact: true}).click();
    await page.getByText("挑战", {exact: true}).click();
    await navItem(page, "我的").click();
    await readyProfile(page);
    await page.locator("#profile-edit").click();
    await page.getByRole("textbox", {name: "用户名"}).fill("<b>青竹</b>");
    await button(page, "保存用户名").click();
    await accept(page, "#profile-name", "<b>青竹</b>");
    assert.equal(await page.locator("#profile-name b").count(), 0);
    await page.reload();
    await accept(page, "#profile-name", "<b>青竹</b>");
    await navItem(page, "GTO").click();
    await navItem(page, "首页").click();
    await readyHome(page);
    await accept(page, "#home-name", "<b>青竹</b>");
    assert.equal(await page.locator('[name="size"]:checked').inputValue(), "9");
    assert.equal(await page.locator('[name="mode"]:checked').inputValue(), "challenge");
    assert.deepEqual(await snapshot(page), initial);

    const other = await observe(context);
    await other.goto(entry.href);
    await readyHome(other);
    await button(page, "开始对战").dblclick({noWaitAfter: true});
    await page.waitForURL(url("battle/index.html#table"));
    await button(page, "开始发牌").waitFor();
    const bought = await snapshot(page);
    assert.deepEqual([bought.version, bought.wallet, bought.session.roomId, bought.session.stacks[0],
      bought.session.size, bought.session.mode, bought.grants], [1, 0, 1, 200, 9, "challenge", 200]);
    await other.getByRole("link", {name: "继续对局", exact: true}).waitFor();
    assert.equal(await button(other, "领取起步筹码").isVisible(), false);
    await button(page, "开始发牌").click();
    await page.locator('[data-testid="battle-fold"]:enabled').waitFor();
    assert.equal(await nav(page).isVisible(), false);
    const hero = page.locator(".battle-hero-seat .battle-seat-button");
    await hero.waitFor();
    assert.equal((await hero.getAttribute("aria-label")).split("，")[0], "<b>青竹</b>");
    assert.equal(await hero.locator("b").count(), 0);
    const active = await snapshot(page);

    await navItem(other, "我的").click();
    await readyProfile(other);
    assert.equal(await other.locator("#profile-wallet").textContent(), "0");
    assert.equal(await other.locator("#profile-stack").textContent(), String(active.session.stacks[0]));
    assert.equal(await other.locator("#profile-invested").textContent(), String(active.session.hand.players[0].contribution));
    assert.equal(await other.locator("#profile-hands").textContent(), String(active.hands));
    await other.getByRole("link", {name: "继续对局", exact: true}).click();
    await other.locator('[data-testid="battle-fold"]:enabled').waitFor();
    assert.deepEqual(await snapshot(other), active);
    await other.reload();
    await other.locator('[data-testid="battle-fold"]:enabled').waitFor();
    assert.deepEqual(await snapshot(other), active);

    await other.locator('[data-testid="battle-fold"]:enabled').click();
    const confirm = other.getByTestId("battle-confirm-action");
    if (await confirm.isVisible()) await confirm.click();
    await button(other, "下一手").waitFor();
    const settled = await snapshot(other);
    assert.equal(settled.hands, 1);
    await other.goto(url("profile/index.html"));
    await readyProfile(other);
    assert.equal(await other.locator("#profile-hands").textContent(), "1");
    const signed = new Intl.NumberFormat("zh-CN", {signDisplay: "exceptZero", maximumFractionDigits: 2}).format;
    assert.equal(await other.locator("#profile-net").textContent(), signed(settled.net));
    assert.equal(await other.locator("#profile-bb100").textContent(), signed(100 * settled.stats[0].bbNet));
    assert.equal(await other.locator("#profile-invested-group").isVisible(), false);
    await other.getByRole("link", {name: "离线备份与恢复", exact: true}).click();
    await other.waitForURL(url("equity.html#backup"));
    await other.locator("#history-dialog[open] #backup-details[open] #backup-export").waitFor();
    report.flows.push("三入口与配置持久化", "用户名文本显示与跨页同步", "双击仅入场一次", "第二窗口看到续桌", "零钱包保持活跃手牌", "继续对局与刷新保留投影视图", "已结算战绩与账本一致", "个人页直达离线备份");
  } finally { await context.close(); }
}

async function staleStart(browser) {
  const context = await browser.newContext({offline: true, viewport: {width: 390, height: 844}});
  try {
    const first = await observe(context);
    const stale = await observe(context);
    await Promise.all([first, stale].map(page => page.goto(entry.href)));
    await Promise.all([first, stale].map(readyHome));
    // Hold one requested purchase until the other window has committed. The real store
    // still receives both commands with their original version and session identifiers.
    await stale.evaluate(() => {
      const open = BattleStore.open;
      BattleStore.open = async () => {
        const db = await open();
        return {...db, execute: async command => {
          await new Promise(resolve => { window.releasePurchase = resolve; });
          return db.execute(command);
        }};
      };
    });
    await button(stale, "开始对战").click();
    await stale.waitForFunction(() => typeof window.releasePurchase === "function");
    await button(first, "开始对战").click();
    await first.waitForURL(url("battle/index.html#table"));
    await stale.evaluate(() => window.releasePurchase());
    await accept(stale, "#home-status", "另一窗口已更新账户。请确认最新状态后再操作。");
    assert.equal(stale.url(), entry.href);
    await stale.getByRole("link", {name: "继续对局", exact: true}).waitFor();
    const account = await snapshot(stale);
    assert.deepEqual([account.version, account.wallet, account.grants, account.session.stacks[0]], [1, 0, 200, 200]);
    report.flows.push("双窗口过期买入拒绝且等待新的操作");
  } finally { await context.close(); }
}

async function shortBuyIn(browser) {
  const context = await browser.newContext({offline: true, viewport: {width: 360, height: 640}});
  try {
    const page = await observe(context);
    await page.goto(entry.href);
    await readyHome(page);
    // Seed a fresh disposable account and its initial ledger entry, with full consistency checks.
    await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open("river-notes.battle");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(["account", "events"], "readwrite");
        const account = tx.objectStore("account");
        const events = tx.objectStore("events");
        const read = account.get("active");
        read.onsuccess = () => {
          const state = read.result;
          if (state.version !== 0 || state.wallet !== 200 || state.session) { tx.abort(); return; }
          state.grants = state.wallet = 137;
          state.eligibleRooms = BattleSession.eligibility(state.wallet);
          BattleSession.check(state);
          account.put(state, "active");
          const grant = events.get("initial");
          grant.onsuccess = () => events.put({...grant.result, amount: 137});
        };
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error || Error("Expected an isolated fresh account")); };
      };
    }));
    await page.reload();
    await readyHome(page);
    await button(page, "剩余筹码入场").waitFor();
    assert.equal(await page.locator("#home-buyin").textContent(), "本次带入 137");
    assert.equal(await button(page, "领取起步筹码").isVisible(), false);
    await button(page, "剩余筹码入场").click();
    await page.waitForURL(url("battle/index.html#table"));
    const account = await snapshot(page);
    assert.deepEqual([account.wallet, account.grants, account.session.stacks[0], account.session.size], [0, 137, 137, 6]);
    report.flows.push("137 筹码短买入、六人训练模式");
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({headless: true, executablePath: process.env.POKER_BROWSER,
    channel: process.env.POKER_BROWSER ? undefined : "chrome", args: ["--disable-breakpad", "--disable-crash-reporter"]});
  try {
    report.browser = browser.version();
    await responsive(browser);
    await productFlow(browser);
    await staleStart(browser);
    await shortBuyIn(browser);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.external, []);
    report.status = "passed";
  } catch (error) {
    report.status = "failed";
    report.failure = error.message;
    throw error;
  } finally {
    saveReport();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
