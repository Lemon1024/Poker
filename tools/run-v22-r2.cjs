// Record a process even when a test fails. Outputs are relative to the report directory.
const fs=require("node:fs"),crypto=require("node:crypto"),cp=require("node:child_process");
const root="reports/ai-quality-v22-r2/",now=Date.now();
const [label,command,...args]=process.argv.slice(2);
if(!/^[a-z0-9-]+$/.test(label)||!command)throw Error("label command [args]");
const digest=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const hash=p=>digest(fs.readFileSync(p));
const input=Object.keys(require("../"+root+"hashes-before.json").files).filter(p=>!p.startsWith("reports/"));
for(const dir of ["battle","tools","tests"])for(const name of fs.readdirSync(dir))
  if(/r2|river-catch-calibration|made-hand-semantics|solver-telemetry/.test(name))input.push(dir+"/"+name);
for(const n of ["experiment-design.md","domains.json","hashes-after.json"])if(fs.existsSync(root+n))input.push(root+n);
const inputs=Object.fromEntries([...new Set(input)].sort().map(p=>[p,hash(p)]));
const fingerprint=digest(JSON.stringify(inputs));
const folder=root+"runs/";
fs.mkdirSync(folder,{recursive:true});
const name=folder+label+"-"+now,log=name+".log";
const meta={command:[command,...args],node:process.version,start:new Date(now),fingerprint,inputs,
  env:Object.fromEntries(["R2_REFERENCE","POKER_BROWSER","POKER_ENTRY","POKER_PLAYWRIGHT","POKER_REPORT_DIR"].map(k=>[k,process.env[k]]))};
const save=()=>fs.writeFileSync(name+".json",JSON.stringify(meta,null,2));
save();
const fd=fs.openSync(log,"wx");
const r=cp.spawnSync(command,args,{stdio:["ignore",fd,fd],windowsHide:true});
fs.closeSync(fd);
const outputs=Object.fromEntries(fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isFile()&&
  fs.statSync(root+e.name).mtimeMs>=now-2).map(e=>[e.name,hash(root+e.name)]));
Object.assign(meta,{elapsedMs:Date.now()-now,exit:r.status,error:r.error?.message,signal:r.signal,outputs,log,sha256:hash(log)});
save();
console.log(log,meta.exit,meta.elapsedMs,meta.error||"",fs.readFileSync(log,"utf8").slice(-850));
process.exitCode=r.status??1;
