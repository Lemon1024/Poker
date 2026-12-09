// Evaluate only after independently re-counting every extended block. No release code is modified here.
const fs=require("node:fs"),path=require("node:path");
const read=file=>fs.readFileSync(path.join(__dirname,file),"utf8").replace(/^\uFEFF/,"");
const json=file=>JSON.parse(read(file));
const s=json("simulation-extended.json"),audit=json("audit-extended.json"),fixed=json("fixed.json");
const g=s.groups,all=g.all,a=all.candidate,b=all.baseline;
const worker=json("worker-frozen.log"),timing=json("worker-ms.json"),frozen=json("frozen.json");
const gates={},exits=read("exits.txt").trim().split(/\r?\n/);
const passed=name=>exits.findLast(x=>x.startsWith(name+" "))?.split(" ")[1]==="0";
const targets=["stack/18","stack/40","target/flopValue"];
const negative=Object.keys(g).filter(k=>g[k].evidence==="negative");
const checks=["smoke","audit-smoke","standard","audit-standard","extended","audit-extended","freeze-after-extended",
  "node-preview","runtime-preview","feedback-isolated","risk","fixed","performance","worker-frozen"];
gates.executed=checks.every(passed);
gates.frozen=s.signature===audit.signature&&audit.signature===frozen.signature&&s.variant==="combined"&&s.seeds.length===1&&s.seeds[0]===0x33005e17;
gates.complete=all.pairs===800000&&audit.pairs===all.pairs&&audit.groupsChecked===Object.keys(g).length&&audit.replayed.length===8&&
  Object.entries(g).filter(([k])=>k.startsWith("cell/")).every(([,r])=>r.pairs===100000);
gates.integrity=s.guards.validatedHands===all.pairs*2&&s.guards.decisions===s.guards.accepted&&
  ["illegal","chipErrors","refundErrors","sidePotErrors","duplicateCards","unfinished","projectionErrors"].every(x=>s.guards[x]===0)&&
  a.tableFallback===0&&a.tableBudget===0;
gates.nonnegative=all.deltaBB100>=0;
gates.lowerBound=all.ci95[0]>=-.25;
gates.targets=targets.filter(k=>g[k].ci95[0]>0).length>=2&&!targets.some(k=>g[k].ci95[1]<0);
gates.rolesAndAbility=!negative.some(k=>k.startsWith("role/")||/^level\/[56]$/.test(k));
gates.bluffs=a.invalidBluff===0&&["pure-bluff","semi-bluff"].every(k=>s.actionCI["candidate/"+k].ci95BB[0]>0);
gates.value=fixed.priorRaisesLost===0&&fixed.flop.c>=fixed.flop.b&&["value/flop","thin-value/flop"].reduce((n,k)=>
  n+a.actions[k].attempts-b.actions[k].attempts,0)>0;
gates.worker=worker.value&&worker.switched===3&&worker.timeout.safe&&worker.timeout.stopped===1&&
  timing.current.n===timing.baseline.n&&timing.current.n===943&&timing.current.fallback===0&&timing.current.ms.p100<8000;
const risk=json("risk.json");
gates.noJamInflation=risk.signature===s.signature&&risk.jam.ci95pp[0]<=0&&risk.allin.ci95pp[0]<=0;
const result={verdict:Object.values(gates).every(Boolean)?"PASS":"FAIL",gates,signature:s.signature,negative,
  targets:Object.fromEntries([...targets,"target/firstIn","target/flopCbet","target/blind"].map(k=>[k,g[k].evidence])),
  missing:checks.filter(k=>!passed(k)),jamDeltaPP:100*(a.jamRate-b.jamRate),allinDeltaPP:100*(a.allinRate-b.allinRate)};
console.log(JSON.stringify(result,null,2));
fs.writeFileSync(path.join(__dirname,"gate.json"),JSON.stringify(result,null,2));
if(result.verdict!=="PASS")process.exitCode=1;
