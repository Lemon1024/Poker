const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");

const root = path.resolve(__dirname, "..");
const entry = process.env.POKER_ENTRY || path.join(root, "index.html");
const gto = pathToFileURL(path.join(path.dirname(entry), "preflop", "index.html")).href;
const directory = process.env.POKER_REPORT_DIR || path.join(root, ".work", "gto-library");
const screenshots = path.join(directory, "after", "gto");
const reportFile = path.join(directory, "gto-library-browser.json");
const sizes = [[320, 568], [360, 640], [390, 844], [412, 915], [768, 1024], [1366, 768], [1920, 1080]];
fs.mkdirSync(screenshots, {recursive: true});
process.env.TEMP = process.env.TMP = process.env.TMPDIR = directory;

const report = {browser: null, layout: [], checks: [], external: [], errors: []};
const cell = hand => '[data-hand="' + hand + '"]';
const tableSize = size => '.preflop-size [data-size="' + size + '"]';

async function geometry(page, size, width, height) {
  const layout = await page.evaluate(() => {
    const bounds = node => node.getBoundingClientRect();
    const seats = [...document.querySelectorAll("#preflop-table button")];
    const matrix = bounds(document.querySelector("#preflop-matrix"));
    const hits = seats.map(seat => {
      const {left, top, width, height} = bounds(seat);
      return {width, height};
    });
    const overlaps = seats.flatMap((seat, index) => seats.slice(index + 1).filter(other => {
      const a = bounds(seat), b = bounds(other);
      return Math.min(a.right, b.right) > Math.max(a.left, b.left) + 0.5 &&
        Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 0.5;
    }).map(other => [seat.dataset.position, other.dataset.position]));
    return {
      scrollWidth: document.documentElement.scrollWidth, matrixLeft: matrix.left, matrixRight: matrix.right,
      matrixTop: matrix.top, handClasses: document.querySelectorAll(".preflop-cell").length, hits, overlaps
    };
  });
  const label = width + "×" + height + ", " + size + " seats";
  assert.ok(layout.scrollWidth <= width, label + " page fits viewport");
  assert.ok(layout.matrixLeft >= 0 && layout.matrixRight <= width, label + " matrix fits viewport");
  assert.equal(layout.handClasses, 169, label + " 169 hand classes");
  assert.equal(layout.hits.length, size, label + " seat count");
  assert.ok(layout.hits.every(hit => hit.width >= 44 && hit.height >= 44), label + " each seat has a 44px target");
  assert.deepEqual(layout.overlaps, [], label + " seats do not overlap");
  for (const seat of await page.locator("#preflop-table button").all()) {
    await seat.evaluate(node=>node.scrollIntoView({block:"center",behavior:"instant"}));
    assert.ok(await seat.evaluate(node=>{
      const r=node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    }),label+" each position remains reachable by scrolling");
  }
  await page.locator(cell("A5s")).tap();
  assert.equal(await page.locator(cell("A5s")).getAttribute("aria-pressed"), "true", label + " matrix remains reachable by scrolling");
  assert.equal(await page.locator("#preflop-hand").inputValue(),"A5s");
  await page.evaluate(() => window.scrollTo(0, 0));
  return layout;
}

async function missingNode(page) {
  assert.equal(await page.locator("#preflop-matrix").isVisible(),true,"missing data preserves the hand grid");
  assert.equal(await page.locator("#preflop-matrix .preflop-cell").count(),169);
  assert.equal(await page.locator('#preflop-matrix .preflop-cell[data-mark="missing"]').count(),169);
  assert.deepEqual(await page.locator('#preflop-numeric-actions [data-field="frequency"], #preflop-numeric-actions [data-field="ev"]').allTextContents(),
    Array(6).fill("—"),"a missing node cannot borrow another node's numbers");
}

async function main() {
  const browser = await chromium.launch({headless: true,
    channel: process.env.POKER_BROWSER ? undefined : "chrome", executablePath: process.env.POKER_BROWSER,
    args: ["--disable-breakpad", "--disable-crash-reporter"]});
  report.browser = browser.version();
  try {
    const context = await browser.newContext({offline: true, hasTouch: true, reducedMotion: "reduce"});
    const page = await context.newPage();
    page.on("pageerror", error => report.errors.push(error.message));
    page.on("request", request => {
      if (/^(https?|wss?):/.test(request.url())) report.external.push(request.url());
    });
    page.on("requestfailed", request => report.errors.push(request.url() + " " + request.failure().errorText));
    page.on("console", message => {
      if (message.type() === "error") report.errors.push(message.text());
    });
    async function openChart(hash) {
      await page.goto("about:blank");
      await page.goto(gto + hash);
    }

    for (const [width, height] of sizes) {
      await page.setViewportSize({width, height});
      for (const size of [6, 9]) {
        await openChart("#size=" + size + "&mode=open&hero=UTG&hand=99");
        await page.locator("#preflop-matrix .preflop-cell").first().waitFor();
        const layout = await geometry(page, size, width, height);
        const filename = "gto-" + size + "-" + width + "x" + height + ".png";
        await page.screenshot({path: path.join(screenshots, filename), fullPage: true});
        report.layout.push({size, width, height, matrixTop: layout.matrixTop,
          screenshot: path.posix.join("after", "gto", filename)});
      }
    }

    await page.setViewportSize({width: 390, height: 844});
    await openChart("#mode=open&hero=UTG&hand=55");
    assert.equal(await page.locator(cell("55")).getAttribute("data-mark"), "raise");
    await page.locator(tableSize(9)).tap();
    assert.equal(await page.locator(cell("55")).getAttribute("data-mark"), "fold");
    assert.equal(await page.locator("#preflop-hero option").count(), 8);
    assert.match(await page.locator("#preflop-coverage").textContent(), /首选覆盖率 · 完整起手牌 1326 组合/);
    assert.match(await page.locator("#preflop-key").textContent(), /细条标示备选，不表示求解概率/);
    assert.equal(await page.locator("#preflop-practice").isVisible(), false);
    assert.equal(await page.locator("#preflop-practice").getAttribute("href"), null);
    await page.locator('#preflop-table [data-position="BB"]').tap();
    assert.equal(await page.locator("#preflop-mode").inputValue(), "vsOpen");
    assert.match(await page.locator("#preflop-line").textContent(), /9 人桌.*BB 对 SB.*面对开池/);
    assert.match(await page.locator("#preflop-metadata").textContent(), /开池累计 3 BB/);
    await page.locator("#preflop-search").fill("ako");
    assert.equal(await page.locator("#preflop-hand").inputValue(), "AKo");
    assert.equal(await page.locator(cell("AKo")).getAttribute("aria-pressed"), "true");
    await page.locator('#preflop-conditions summary').tap();
    assert.match(await page.locator("#preflop-metadata").textContent(), /教学复用.*牌张分布未建模/);
    await page.locator("#preflop-opponent").selectOption("BTN");
    await missingNode(page);
    assert.match(await page.locator("#preflop-unavailable").textContent(), /该场景暂未收录/);
    await page.locator("#preflop-mode").selectOption("vsThreeBet");
    await missingNode(page);
    report.checks.push("Nine-handed positions, distinct bands, coverage, search, SB defense, provenance and honest gaps");

    await page.locator(tableSize(6)).tap();
    await page.locator("#preflop-hero").selectOption("UTG");
    await page.locator("#preflop-opponent").selectOption("BB");
    assert.match(await page.locator("#preflop-coverage").textContent(), /此前开池范围/);
    await page.locator("#preflop-hand").selectOption("72o");
    assert.equal(await page.locator(cell("72o")).getAttribute("data-mark"), "outside");
    assert.equal(await page.locator("#preflop-practice").getAttribute("href"),
      "../training/index.html#mode=vsThreeBet&hero=UTG&opponent=BB");
    await page.locator("#preflop-practice").tap();
    await page.locator('#training-question').waitFor();
    assert.equal(await page.locator("#training-question").getAttribute("data-mode"), "vsThreeBet");
    assert.equal(await page.locator("#training-question").getAttribute("data-hero"), "UTG");
    assert.equal(await page.locator("#training-question").getAttribute("data-opponent"), "BB");
    report.checks.push("Six-handed reachable-range coverage and original exact training hash");
    assert.deepEqual(report.errors, [], "browser errors");
    assert.deepEqual(report.external, [], "offline strategy library requests no external resources");
  } finally {
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    await browser.close();
  }
  console.log("GTO library: " + report.layout.length + " viewport scenarios and " + report.checks.length + " interaction sets");
}

main().catch(error => {console.error(error); process.exitCode = 1;});
