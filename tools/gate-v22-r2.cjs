// Release policy is frozen with the candidate, before any confirmation deals.
const fs=require("node:fs"),assert=require("node:assert/strict");
const {root,json,digest}=require("./river-nodes-v22-r2.cjs");
const {checkFreeze,signature,receipt}=require("./simulate-ai-v22-r2.cjs");
const load=file=>JSON.parse(fs.readFileSync(root+file+".json"));
const bytes=file=>digest(fs.readFileSync(file));
function gate(){
  checkFreeze();
  const summary=load("simulation-summary"),verified=load("verified"),replay=load("replayed");
  const performance=load("performance"),fixed=load("fixedConfirm-paired"),natural=load("natural-extended"),thin=load("fixedConfirm-thin");
  const tests=load("regression"),frozen=load("hashes-before");
  const total=summary.groups.all,problems=[],short=[],checks={};
  function check(name,b){checks[name]=!!b;if(!b)problems.push(name);}
  function sample(name,b){checks[name]=!!b;if(!b)short.push(name);}
  const mismatch=Object.entries(frozen.files).filter(([file,sha])=>bytes(file)!==sha).map(([file])=>file);
  check("historicalInputsAndReports",mismatch.length===0);
  const stages=["smoke","standard","extended"];
  check("matrix",stages.every((s,i)=>{
    const r=receipt(s),stats=load("simulation-"+s);
    return r.signature===signature&&r.pairs===[1600,160000,800000][i]&&r.blocksHash===stats.receipt.blocksHash&&
      Object.entries(stats.groups).filter(([k,row])=>k.startsWith("cell/")&&row.n===r.pairs/8).length===8;
  }));
  check("integrity",summary.signature===signature&&verified.signature===signature&&verified.blocks===16000&&
    replay.signature===signature&&replay.replayed.length===8&&Object.values(summary.errors).every(x=>x===0));
  check("fixedEvidence",bytes(root+"nodes/fixedConfirm-paired.json.gz")===fixed.sha256&&
    bytes(root+"nodes/fixedConfirm-thin.json.gz")===thin.sha256&&fixed.domain==="fixedConfirm");
  check("tests",["battle","all"].every(k=>tests[k].pass>0&&tests[k].fail===0&&tests[k].skipped===0&&tests[k].exit===0));
  check("workerIntegration",tests.worker===0&&tests.sessions===0);
  check("route",performance.routes.length===6&&performance.routes.every(x=>!x.mismatches&&!x.fallback&&!x.unexpected.length));
  const p=performance.routes.find(r=>r.key==="v22r2");
  check("workerBudget",p.n>=900&&p.ms.p99<25&&!p.legacyFloatDiffs);
  check("solver",summary.telemetry.solverAttempted===0&&summary.telemetry.heuristicFallback===0&&
    summary.telemetry.heuristicDefault===summary.r2.riverDecisions);
  check("nonnegative",total.delta>=0);check("lowerBound",total.ci[0]>=-.25);
  const losses=Object.entries(summary.groups).filter(([name,g])=>
    /^(stack|table|role|level|target|position)\//.test(name)&&g.ci?.[1]<0&&!g.uncertain).map(([k])=>k);
  check("noNegativeMajorGroup",!losses.length);
  check("allIn",summary.r2.jam<=summary.r1.jam&&summary.r2.allin<=summary.r1.allin);
  check("calls",summary.r2.calls>=summary.r1.calls*.98&&summary.r2.riverCalls>=summary.r1.riverCalls*.95);
  sample("onePairSample",fixed.one.matched>=1000&&natural.one.matched>=100&&fixed.one.blocks>=20);
  sample("twoPairSample",fixed.two.matched>=500&&natural.two.matched>=100);
  check("fixedOneBrier",fixed.one.bluffDelta.ci95?.[1]<0);
  check("naturalOneBrier",natural.one.bluffDelta.ci95?.[0]<=0);
  check("onePairPayoff",natural.one.actionDelta.ci95?.[1]>=0);
  check("twoPairBrier",natural.two.bluffDelta.ci95?.[0]<=0);
  sample("thinNodes",thin.all.n>=5000&&thin.valueBetToCheck.n>=200);
  check("thinPayoff",thin.all.r1ToR2.ci95?.[1]>=0&&thin.valueBetToCheck.r1ToR2.ci95?.[1]>=0);
  const strategy=problems.length?"FAIL":short.length?"CONDITIONAL PASS":"PASS";
  const result={signature,strategy,checks,problems,short,mismatch,losses,total,worker:p.ms,android:"NOT VERIFIED",
    release:strategy==="FAIL"?"FAIL":"CONDITIONAL PASS",discussRelease:false,default:"v21",experiment:"v22",candidate:"v22r2"};
  json("release-gate.json",result);console.log(result);
  assert.equal(result.default,"v21");return result;
}
if(require.main===module)gate();
module.exports={gate};
