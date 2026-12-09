// Use only native accessibility bounds and Android input on the release build, never CDP.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
module.exports=async({scenario,report,shell,until,shot,output})=>{
  const file="/data/local/tmp/poker-ai21-release.xml";
  const actions=report.nativeActions=[];
  async function find(pattern,name){
    let found,last="";
    try{
      await until(async()=>{
        const result=await shell("uiautomator","dump","--compressed",file);
        if(!/dumped to/i.test(result))return false;
        last=await shell("cat",file);
        const nodes=last.split("<node ").slice(1).map(s=>s.split(">")[0]);
        for(const node of nodes){
          if(!node.includes('package="org.rivernotes.poker"')||!node.includes('enabled="true"'))continue;
          const label=node.match(/\btext="([^"]*)"/)?.[1]||node.match(/content-desc="([^"]*)"/)?.[1];
          if(!label||!pattern.test(label))continue;
          const box=node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
          if(!box||+box[3]<=+box[1]||+box[4]<=+box[2])continue;
          found={label,x:(+box[1]+ +box[3])>>1,y:(+box[2]+ +box[4])>>1};return true;
        }
        return false;
      },name,60000);
    }finally{fs.writeFileSync(path.join(output,name+".xml"),last);}
    return found;
  }
  async function tap(pattern,name){
    const p=await find(pattern,name);actions.push(p);
    await shell("input","tap",String(p.x),String(p.y));return p;
  }
  await scenario("Release without DevTools: enter table, let the bots act, fold and verify actual settlement",async()=>{
    const pid=await shell("pidof","org.rivernotes.poker");
    assert.match(pid,/^\d+$/);
    const build=await shell("getprop","ro.build.type");
    const systemDebug=await shell("getprop","ro.debuggable");
    const socket=(await shell("cat","/proc/net/unix")).split("\n").some(s=>s.trim().endsWith("@webview_devtools_remote_"+pid));
    report.webview={build,systemDebug,socket,provider:(await shell("dumpsys","webviewupdate")).split("\n").find(s=>s.includes("Current WebView package"))?.trim()};
    // An AOSP userdebug system can expose a socket even when the app's debug flag is off.
    // Keep this visible in the result and reject it on a production OS.
    if(socket)assert.ok(build==="userdebug"&&systemDebug==="1","unexpected WebView debug socket on a production OS");
    assert.doesNotMatch(await shell("dumpsys","package","org.rivernotes.poker"),/\bDEBUGGABLE\b/);
    await tap(/人机对战/,"play");
    const first=await tap(/^(带入\s*\d+|领取\s*\d+.*筹码|继续对局)$/,"lobby");
    if(first.label.startsWith("领取"))await tap(/^带入\s*\d+/,"buy-in");
    if(!first.label.includes("继续"))await tap(/^开始发牌$/,"start");
    const next=await find(/^(弃牌|本手结束|开始发牌|下一手)$/,"table");
    if(next.label!=="弃牌"){
      await shell("input","tap",String(next.x),String(next.y));
      await find(/^弃牌$/,"player");
    }
    await shot("release-table");
    await tap(/^弃牌$/,"fold");
    const end=await find(/^(继续弃牌|本手结束|下一手|整手复盘)$/,"after-fold");
    if(end.label==="继续弃牌")await shell("input","tap",String(end.x),String(end.y));
    await find(/^(本手结束|下一手|整手复盘)$/,"settled");
    const tree=fs.readFileSync(path.join(output,"settled.xml"),"utf8");
    assert.match(tree,/你，[^"]*已弃牌/);
    assert.match(tree,/本手结束/);
    await shot("release-settled");
    report.releaseSettlement=true;
  });
};
