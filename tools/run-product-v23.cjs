// Keep successful and failed verification attempts separate from historical releases.
const fs=require("node:fs"),crypto=require("node:crypto"),path=require("node:path"),cp=require("node:child_process");
const [name,exe,...args]=process.argv.slice(2);
if(!/^[\w-]+$/.test(name)||!exe)throw Error("name and command required");
const root=path.resolve("reports/product-v23"),dir=path.join(root,"runs",Date.now()+"-"+name);
fs.mkdirSync(dir,{recursive:true});
const keys=Object.keys(require(path.join(root,"hashes-before.json")).assets);
if(fs.existsSync("battle/audio.js"))keys.push("battle/audio.js");
const hash=f=>crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const resources=Object.fromEntries(keys.map(f=>[f,hash(f)]));
const started=new Date(),log=path.join(dir,"output.log"),fd=fs.openSync(log,"wx");
const env={...process.env,POKER_REPORT_DIR:dir,POKER_ANDROID_REPORT_DIR:dir,POKER_ENTRY:path.resolve("index.html")};
const r=cp.spawnSync(exe,args,{env,stdio:["ignore",fd,fd],windowsHide:true});
fs.closeSync(fd);
if(r.error)fs.appendFileSync(log,String(r.error));
const text=fs.readFileSync(log,"utf8"),exit=r.status??1;
const count=(k,d)=>Number(text.match(new RegExp("(?:#|ℹ) "+k+" (\\d+)"))?.[1]??d);
const record={name,command:[exe,...args],started,ended:new Date(),exit,tests:count("tests",1),
  passed:count("pass",+!exit),failed:count("fail",+!!exit),skipped:count("skipped",0),resources,logHash:hash(log)};
fs.writeFileSync(path.join(dir,"run.json"),JSON.stringify(record,null,2));
console.log(dir,text.slice(exit?-2200:-360));process.exitCode=exit;
