// A gate result is evidence only. There is deliberately no release side effect.
const fs=require("node:fs"),path=require("node:path");
const S=require("./simulate-ai-v22.cjs"),{targets,protectedGroups}=require("./report-ai-v22.cjs");
const read=file=>fs.readFileSync(path.join(S.out,file),"utf8").replace(/^\uFEFF/,"");
const json=file=>JSON.parse(read(file));
const valid=x=>x?.pairs>0&&x.ci95?.length===2&&x.ci95.every(Number.isFinite)&&x.ci95[0]<=x.ci95[1];
function quality(s){
  const g=s.groups,a=s.candidate,b=s.baseline;
  return {
    nonnegative:g.all?.deltaBB100>=0,
    lowerBound:!!valid(g.all)&&g.all.ci95[0]>=-.25,
    targets:targets.every(k=>valid(g[k])&&g[k].ci95[1]>=0)&&targets.filter(k=>g[k].ci95[0]>0).length>=2,
    noRegression:protectedGroups.every(k=>valid(g[k])&&g[k].ci95[1]>=0),
    noJamInflation:a.jamRate-b.jamRate<=.001+1e-12&&a.allinRate-b.allinRate<=.001+1e-12&&
      g["risk/00"]?.deltaBB100>=0
  };
}
function precisionQuality(primary,pooled){
  return [primary,pooled].every(g=>valid(g.all)&&g.all.deltaBB100>=0&&g.all.ci95[0]>=-.25&&
    [...targets,...protectedGroups].every(k=>valid(g[k])&&g[k].ci95[1]>=0)&&
    targets.filter(k=>g[k].ci95[0]>0).length>=2);
}
function intact(s){
  return s.guards.validatedHands===2*s.pairs&&s.guards.accepted>0&&
    ["illegal","chipErrors","sidePotErrors","refundErrors","unfinished","projectionErrors","duplicateDeals"]
      .every(k=>s.guards[k]===0)&&!s.stats.budget&&!s.stats.fallback;
}
function needsExtension(s,review){
  const x=s.groups["target/riverValue"];
  return !!valid(x)&&x.ci95[0]<=0&&x.ci95[1]>=0&&review.groups.shadow.ci95BB?.[1]>=0&&
    Object.values(quality(s)).every(Boolean);
}
function run(){
  S.freeze();
  if(!S.revision)require("./supplement-ai-v22.cjs").pin();
  const extra=S.revision?null:json("simulation-supplement.json"),receipt=S.revision?null:json("supplement-receipt.json");
  const p=S.revision?null:json("precision.json"),review=S.revision?json("river-extended.json"):null;
  const s=json("simulation-summary.json"),g=s.groups,perf=json("performance.json"),fixed=json("fixed-calibration.json");
  const log=read("test-results.log"),worker=["","stable","v2","v21","v22"].map(x=>json("worker-"+x+".log"));
  const stages=["smoke","standard","extended"].map(x=>json(x+"-receipt.json"));
  const assets=json("assets.json"),frozen=json("hashes-after.json");
  const paths=["battle/value-release.js","battle/stable-bots.js","battle/value-bots.js"];
  const original=json("hashes-before.json").hashes;
  const extend=S.revision&&needsExtension(s,review);
  const pooled=extend?json("precision.json"):null,extension=extend?json("simulation-extension.json"):null;
  const checks={
    ...quality(s),
    defaultV21:paths.every(f=>S.inputs[f]===original[f])&&worker[0].value&&!worker[0].candidate,
    frozen:s.signature===frozen.signature&&s.signature===S.signature&&s.seed===S.domains.confirmation&&
      frozen.prefixes.length===new Set(frozen.prefixes).size&&stages.every((r,i)=>r.signature===s.signature&&
        r.seed===s.seed&&r.pairs===[1600,160000,800000][i])&&stages[2].blocksHash===s.blocksHash,
    complete:s.pairs===800000&&g.all.pairs===s.pairs&&g.all.blocks===16000&&s.replayed.length===8&&
      [6,9].every(n=>[18,40,100,160].every(d=>g["cell/"+n+"-"+d]?.pairs===100000)),
    integrity:intact(s)&&(S.revision||intact(extra))&&(!extend||intact(extension)),
    ...(S.revision?{
      ...(extend?{extension:extension.signature===s.signature&&extension.seed===S.domains.extension&&
        extension.pairs===160000&&extension.replayed.length===8&&extension.blocksHash===json("extension-receipt.json").blocksHash&&
        pooled.signature===s.signature&&pooled.extendedHash===s.blocksHash&&pooled.supplementHash===extension.blocksHash&&
        pooled.replicates===10000&&pooled.seed===s.bootstrap.seed&&pooled.pooled.all.pairs===960000&&
        precisionQuality(pooled.primary,pooled.pooled)}:{}),
      precision:s.bootstrap.pairedPrecision?.replicates===10000&&["all",...targets,...protectedGroups]
        .every(k=>s.bootstrap.pairedPrecision.groups.includes(k)),
      matchedRiver:review.signature===s.signature&&review.blocksHash===s.blocksHash&&
        review.groups.shadow.n===g["target/riverValue"].pairs&&review.groups.shadow.replicates===10000&&
        review.groups.shadow.ci95BB?.[1]>=0&&Math.abs(review.groups.opportunity.meanBB*100-g["target/riverValue"].deltaBB100)<1e-8,
      catchAudit:review.groups["matched/original-call/absoluteErrorChange"]?.ci95BB?.[0]<=0&&
        review.groups["matched/all/revised"]?.n===review.groups["catch/any"]?.n&&
        review.groups["catch/call"]?.n===s.actions["candidate/bluff-catch"]?.decisions&&
        review.groups["catch/fold"]?.n>0&&Number.isFinite(review.groups["catch/call"]?.modelBB)&&
        Math.abs(review.groups["catch/call"].meanBB-s.actions["candidate/bluff-catch"].realizedBB)<1e-8
    }:{
    supplement:extra.signature===S.signature&&extra.seed===json("supplement-freeze.json").seed&&
      extra.blocksHash===receipt.blocksHash&&extra.pairs===160000&&extra.replayed.length===8&&
      [6,9].every(n=>[18,40,100,160].every(d=>extra.groups["cell/"+n+"-"+d]?.pairs===20000))&&
      p.signature===s.signature&&p.replicates===10000&&p.seed===s.bootstrap.seed&&
      p.extendedHash===s.blocksHash&&p.supplementHash===extra.blocksHash&&
      ["all",...targets,...protectedGroups].every(k=>p.primary[k]?.pairs===g[k].pairs&&
        p.primary[k].deltaBB100===g[k].deltaBB100&&p.pooled[k]?.pairs===g[k].pairs+extra.groups[k].pairs),
    precision:precisionQuality(p.primary,p.pooled),
    }),
    tests:/tests [1-9]\d*/.test(log)&&["fail","cancelled","skipped","todo"].every(k=>log.includes(k+" 0"))&&
      log.includes("response prices change the chosen size")&&log.includes("Node session uses V2.1"),
    unifiedEV:["flop","turn","river"].every(k=>s.stats.streets[k]>0)&&
      ["value","thin-value","protection","pure-bluff","semi-bluff","bluff-catch"].every(k=>s.stats.classes[k]>0)&&
      fixed.cases===10368&&fixed.strong.flop.lost===0&&!Object.keys(fixed.fallback).length,
    worker:[perf.baseline,perf.current].every(r=>r.n===943&&r.fallback===0&&r.mismatches===0&&r.ms.p99<=25&&r.ms.p100<8000)&&
      perf.current.quality==="v22"&&perf.baseline.quality==="v21"&&worker.every(r=>r.mainCalls===0&&r.stale==="STALE"&&
        r.versionDelta===1&&r.timeout.safe&&r.timeout.stopped===1&&r.timeout.unchanged&&r.timeout.fallback&&r.replay&&
        r.tests.length===2&&r.tests.every(x=>x.matches&&!x.otherCards)&&r.multi.length===3&&r.multi.every(x=>x.match&&!x.fallback)),
    assets:assets.missing.length===0&&assets.count===Object.keys(assets.sha256).length&&
      Object.entries(assets.sha256).every(([p,h])=>S.digest(fs.readFileSync(path.resolve(__dirname,"..",p)))===h)
  };
  const negative=Object.keys(g).filter(k=>valid(g[k])&&g[k].ci95[1]<0);
  const failed=Object.keys(checks).filter(k=>!checks[k]);
  const undecided=failed.length===1&&failed[0]==="targets"&&targets.every(k=>valid(g[k])&&g[k].ci95[1]>=0);
  const inconclusive=extend&&pooled.pooled["target/riverValue"].ci95[0]<=0;
  const verdict=failed.length&&!undecided?"FAIL":undecided||inconclusive?"CONDITIONAL PASS":"PASS";
  const negativeIn=groups=>Object.keys(groups).filter(k=>valid(groups[k])&&groups[k].ci95[1]<0);
  const result={verdict,signature:s.signature,default:"V2.1",eligibleForDiscussion:verdict==="PASS",checks,failed,
    precision:S.revision?{...s.bootstrap.pairedPrecision,shadow:review.groups.shadow,catch:review.groups["catch/call"],
      originalCallsErrorChange:review.groups["matched/original-call/absoluteErrorChange"],extension:pooled?.pooled["target/riverValue"]}:
      {replicates:p.replicates,primaryNegative:negativeIn(p.primary),pooledNegative:negativeIn(p.pooled),
      pooled:p.pooled.all,targets:Object.fromEntries(targets.map(k=>[k,{primary:p.primary[k],pooled:p.pooled[k]}]))},
    deltaBB100:g.all.deltaBB100,ci95:g.all.ci95,negative,protectedNegative:negative.filter(k=>protectedGroups.includes(k)),
    targets:Object.fromEntries(targets.map(k=>[k,g[k].evidence])),
    jamDeltaPP:100*(s.candidate.jamRate-s.baseline.jamRate),allinDeltaPP:100*(s.candidate.allinRate-s.baseline.allinRate)};
  fs.writeFileSync(path.join(S.out,"release-gate.json"),JSON.stringify(result,null,2));
  console.log(result);
  if(verdict!=="PASS")process.exitCode=1;
}
if(require.main===module)run();
module.exports={quality,precisionQuality,protectedGroups,needsExtension};
