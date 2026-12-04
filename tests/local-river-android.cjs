// Acceptance against the signed strategy APK on an explicitly named offline test AVD.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {dataset} = require("./play-learn-fixtures.cjs");

const [adb, serial, avd, apk, output] = process.argv.slice(2);
assert.ok(adb && /^emulator-\d+$/.test(serial) && /^RiverNotes_(ProductUI_V9|LocalRiverAudit)$/.test(avd) && apk && output,
  "Supply adb, an offline RiverNotes_ProductUI_V9 or RiverNotes_LocalRiverAudit emulator, the APK and a report directory");
const pkg = "org.rivernotes.poker";
const call = (...args) => execFileSync(adb, ["-s", serial, ...args], {windowsHide:true,timeout:30000,maxBuffer:24*1024*1024});
const shell = (...args) => call("shell", ...args).toString().trim();
const activity = () => shell("am","start","-W","-n",`${pkg}/.MainActivity`);
function restart() {
  if (/topResumedActivity=.*documentsui\//i.test(shell("dumpsys","activity","activities"))) {
    shell("input","keyevent","KEYCODE_BACK");
  }
  shell("am","force-stop",pkg);
  return activity();
}
const report = {serial,avd,apk:path.basename(apk),checks:[],screenshots:[]};
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
const remoteDump = "/data/local/tmp/poker-local-river-ui.xml";

async function until(read, name, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = read();
    if (result) return result;
    await sleep(700);
  }
  throw Error(`Timed out: ${name}`);
}

function dump() {
  try {
    const result = shell("uiautomator","dump","--compressed",remoteDump);
    if (!/dumped to/i.test(result)) return "";
    return shell("cat",remoteDump);
  } catch { return ""; }
}

function bounds(xml, label, prerequisites = "", exact = false, clickable = false) {
  if (prerequisites && !xml.includes(prerequisites)) return null;
  for (const node of xml.match(/<node\s[^>]*>/g) ?? []) {
    if (clickable && !node.includes('clickable="true"')) continue;
    const text = node.match(/\btext="([^"]*)"/)?.[1];
    const description = node.match(/\bcontent-desc="([^"]*)"/)?.[1];
    const resource = node.match(/\bresource-id="([^"]*)"/)?.[1];
    if (exact ? text !== label : ![text,description,resource].some(value => value?.includes(label))) continue;
    const match = node.match(/\bbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (match) {
      const [left,top,right,bottom] = match.slice(1).map(Number);
      if (right > left && bottom > top) return [Math.round((left+right)/2),Math.round((top+bottom)/2)];
    }
  }
  return null;
}

async function tap(label, prerequisites, reveal, exact = false, clickable = false) {
  const [x,y] = await until(() => {
    const coordinates = bounds(dump(),label,prerequisites,exact,clickable);
    if (!coordinates) reveal?.();
    return coordinates;
  }, label);
  shell("input","tap",String(x),String(y));
}

function inFiles(xml) { return /package="[^"]*documentsui"/i.test(xml) && xml; }

async function chooseFile(filename) {
  const xml = await until(() => inFiles(dump()), "Android file picker");
  if (!bounds(xml,filename,"",true) && !xml.includes('text="Downloads"')) {
    const button = bounds(xml,"Show roots") ?? bounds(xml,"Open navigation drawer") ?? bounds(xml,"android:id/home");
    if (button) {
      shell("input","tap",...button.map(String));
      await tap("Downloads","documentsui");
    }
  }
  await tap(filename,"documentsui",null,true);
}

function capture(label) {
  const name = `${label}.png`;
  fs.writeFileSync(path.join(output,name),call("exec-out","screencap","-p"));
  report.screenshots.push(name);
}

async function main() {
  assert.equal(shell("getprop","ro.boot.qemu.avd_name"),avd);
  assert.ok([shell("getprop","ro.kernel.qemu"),shell("getprop","ro.boot.qemu")].includes("1"));
  assert.equal(shell("settings","get","global","airplane_mode_on"),"1");
  assert.equal(shell("settings","get","global","wifi_on"),"0");
  const connections = shell("dumpsys","connectivity");
  assert.match(connections,/Active default network:\s*none/i);
  report.checks.push("Verified dedicated test AVD and no default network");
  assert.match(call("install","-r",apk).toString(),/Success/);
  const apkPath = shell("pm","path",pkg).split(/\r?\n/).find(line => line.endsWith("/base.apk"))?.slice("package:".length);
  assert.ok(apkPath);
  report.sha256 = crypto.createHash("sha256").update(fs.readFileSync(apk)).digest("hex");
  assert.equal(shell("sha256sum",apkPath).split(/\s/)[0],report.sha256);
  assert.doesNotMatch(shell("dumpsys","package",pkg),/\bDEBUGGABLE\b/);
  report.checks.push("Installed with -r, installed SHA-256 equals signed release, app non-debuggable");
  report.launch = restart();
  const [,width,height] = shell("wm","size").match(/(\d+)x(\d+)\s*$/).map(Number);
  const swipe = (from,to) => shell("input","swipe",String(width*.5|0),String(height*from|0),String(width*.5|0),String(height*to|0),"350");
  const scroll = () => swipe(.77,.36);
  await until(() => dump().includes("德扑训练营"),"offline home");
  capture("android-home");
  await tap("GTO","德扑训练营");
  await tap("河牌策略与本地求解","策略学习");
  const initial = await until(() => {
    const xml = dump();
    return /随包预计算|命中本机缓存/.test(xml) && xml;
  },"offline model result");
  report.initialSource = initial.includes("命中本机缓存") ? "previously committed test result" : "bundled result";
  capture("android-bundled");
  await tap("重新计算","河牌策略学习");
  await until(() => dump().includes("本机计算已保存"),"offline Worker and committed result");
  capture("android-computed");
  await tap("练这个决策","河牌策略学习",scroll);
  await tap("Fold · 弃牌","河牌专题练习");
  await until(() => /最高.*EV/.test(dump()),"scored practice feedback");
  capture("android-drill");
  report.checks.push("GTO → offline model → background run → persisted result → drill and EV feedback");
  restart();
  await tap("GTO","德扑训练营");
  await tap("河牌策略与本地求解","策略学习");
  await until(() => dump().includes("命中本机缓存"),"reopen cached model after app process restart");
  capture("android-cache-restart");
  report.checks.push("App restart looks up the committed model cache");

  const testTag = `goal-mobile-saf-${Date.now()}`;
  const files = path.join(__dirname,"..",".work",testTag);
  fs.mkdirSync(files,{recursive:true});
  const valid = {...dataset(),id:testTag,label:`Mobile SAF ${testTag.slice(-6)}`};
  const good = `${testTag}-valid.json`;
  const bad = `${testTag}-invalid.json`;
  fs.writeFileSync(path.join(files,good),JSON.stringify(valid));
  fs.writeFileSync(path.join(files,bad),JSON.stringify({...valid,evDefinition:{unit:"chips",reference:"decision_incremental"}}));
  for (const name of [good,bad]) call("push",path.join(files,name),`/sdcard/Download/${name}`);
  await tap("翻前学习","河牌策略学习");
  await tap("导入策略数据","策略学习",scroll);
  await until(() => inFiles(dump()),"file chooser to cancel");
  shell("input","keyevent","KEYCODE_BACK");
  await tap("导入策略数据","策略学习",scroll);
  await chooseFile(good);
  await until(() => dump().includes(valid.label),"valid strategy selected after picker cancellation");
  capture("android-import");
  await tap("导入策略数据","策略学习");
  await chooseFile(bad);
  await until(() => {
    if (dump().includes("EV 必须以 BB")) return true;
    scroll();
    return false;
  },"invalid unit rejected by Android WebView");
  await tap("策略来源","",() => swipe(.28,.82),true,true);
  await until(() => dump().includes(valid.label),"previous strategy preserved in the native source menu");
  shell("input","keyevent","KEYCODE_BACK");
  report.checks.push("Native picker cancel, reopen, import 1326 combinations, reject wrong EV units and keep prior dataset");
}

fs.mkdirSync(output, {recursive:true});
main().then(() => {report.status = "passed"; console.log(`${report.checks.length} Android checks`);})
  .catch(error => {report.status = "failed"; report.failure = error.message; console.error(error); process.exitCode=1;})
  .finally(() => fs.writeFileSync(path.join(output,"local-river-android.json"),JSON.stringify(report,null,2)+"\n"));
