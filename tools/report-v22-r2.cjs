// Read-only reduction. Never update strategies, read models or raw blocks.
const fs=require("node:fs"),assert=require("node:assert/strict");
const {digest,json,root,seeds,domains}=require("./river-nodes-v22-r2.cjs");
const {tasks,signature,checkFreeze,read,receipt}=require("./simulate-ai-v22-r2.cjs");
const {summarize}=require("./calibrate-river-response-v22-r2.cjs");
const {interval}=require("./ai-simulation-metrics.cjs");
function add(obj,k,n=1){obj[k]=(obj[k]||0)+n;}
function groups(c,r){
  const pos=(c.hero-r.button+c.size)%c.size;
  const name=(c.size===6?["BTN","SB","BB","UTG","HJ","CO"]:["BTN","SB","BB","UTG","UTG+1","UTG+2","LJ","HJ","CO"])[pos];
  const keys=new Set(["all","cell/"+c.size+"-"+c.depth,"stack/"+c.depth,"table/"+c.size,
    "position/"+name,"level/"+c.level,"role/"+c.role,"mode/"+c.mode,"field/"+c.field]);
  for(const x of r.b.actions){
    if(x.first&&x.made&&x.street!=="preflop")keys.add("target/"+x.street+"Value");
    if(x.barrel)keys.add("target/turnBarrel");
    if(x.street!=="river")continue;
    if(x.group)keys.add("hand/"+x.group);
    if(x.first&&x.made)keys.add("riverPlayers/"+x.players);
    if(x.call&&x.players===2)keys.add("target/"+(x.cat===1?"one":x.cat===2?"two":x.cat>=3?"strong":"high"));
  }
  return keys;
}
function arm(t,r){
  add(t,"hands");add(t,"net",r.net);add(t,"actions",r.decisions);
  add(t,"side",+r.side);add(t,"refund",+r.refund);
  add(t,"jam",+r.actions.some(x=>x.jam));add(t,"allin",+r.actions.some(x=>x.jam||x.allin));
  for(const x of r.actions){
    add(t,"heroActions");add(t,"calls",+(x.type==="call"));
    if(x.street!=="river")continue;
    add(t,"riverDecisions");add(t,"riverCalls",+(x.type==="call"));
    if(!x.first)continue;
    add(t,"first");add(t,"madeFirst",+x.made);
    if(x.type!=="raise")continue;
    add(t,"bet");
    const k=x.to/x.pot,band=k<=.4?"small":k<=.7?"medium":k<=1.01?"pot":"over";
    for(const s of ["size/"+band,"class/"+x.kind,"allBets"]){
      const a=t.prices[s]??={};
      add(a,"n");add(a,"evBB",x.ev/2);add(a,x.payment);
    }
  }
}
function finish(t){
  for(const a of Object.values(t.prices)){
    a.meanEV=a.evBB/a.n;
    for(const k of ["stronger","weaker","raise","tie","fold"])a[k+"Rate"]=(a[k]||0)/a.n;
  }
  t.bb100=50*t.net/t.hands;
  return t;
}
function accumulate(target,stats){
  for(const [k,v] of Object.entries(stats))if(typeof v==="number")add(target,k,v);
}
function reduce(stage){
  checkFreeze();
  const gate=receipt(stage);assert.equal(gate.signature,signature);
  const list=tasks(stage),pairs={},nodes=[],raw=[],hashes=[],seen=new Set(),diff=[],changes={};
  const r1={prices:{}},r2={prices:{}},computation={},telemetry={};
  let shared=0,delta=0;
  for(const c of list){
    const {data,sha256,compressed}=read(c),tmp={};
    hashes.push(sha256);raw.push(compressed);
    accumulate(computation,data.r1Stats);accumulate(computation,data.stats);
    for(const k of ["solverNotRequested","solverAttempted","solverHit","solverRejected","heuristicDefault","heuristicFallback"])
      add(telemetry,k,data.stats[k]||0);
    for(const [i,r] of data.rows.entries()){
      const a=r.a||r.b,b=r.b;
      assert.equal(r.deal,seeds(c,i).deal);assert(!seen.has(r.deal));seen.add(r.deal);
      if(!r.a)shared++;
      arm(r1,b);arm(r2,a);
      const d=(a.net-b.net)/2;delta+=d;
      nodes.push(...r.nodes);
      if(r.diff){
        const id=[c.seed,c.cell,c.index,i].join("-");
        diff.push({seed:c.seed,handId:id,deal:r.deal,...r.diff,netChips:[b.net,a.net]});
        for(const key of [r.diff.change,r.diff.baseline.street,r.diff.opponent?"opponent":"hero",
          ...(r.diff.lostRiver?["lostRiver"]:[]),...(r.diff.sideOrAllin?["sideOrAllin"]:[])]){
          const t=changes[key]??={n:0,deltaBB:0};t.n++;t.deltaBB+=d;
        }
      }else assert.equal(d,0);
      for(const k of groups(c,r)){
        const t=tmp[k]??={sum:0,count:0,b:0,a:0};t.sum+=d;t.count++;t.b+=b.net/2;t.a+=a.net/2;
      }
    }
    for(const [k,t] of Object.entries(tmp))(pairs[k]??=[]).push(t);
  }
  assert.equal(gate.blocksHash,digest(JSON.stringify(hashes)));
  assert.equal(gate.filesHash,digest(JSON.stringify(raw)));assert.equal(gate.pairs,seen.size);
  assert.equal(gate.deltaBB100,100*delta/seen.size);
  assert.equal(telemetry.solverNotRequested+telemetry.solverAttempted,r2.riverDecisions);
  const results={};
  for(const [k,items] of Object.entries(pairs)){
    const sum=key=>items.reduce((a,b)=>a+b[key],0),n=sum("count");
    const reps=k==="all"?5000:1000;
    const ci=items.every(x=>x.sum===0)&&items.length>1?[0,0]:interval(items,domains.confirmation^0x80000000,reps);
    results[k]={n,blocks:items.length,r1:sum("b")*100/n,r2:sum("a")*100/n,delta:sum("sum")*100/n,ci,
      uncertain:n<100||items.length<20,reps};
  }
  for(const k of ["solverHits","solverMisses","heuristicFallbacks","solverHit","solverAttempted","solverNotRequested",
    "solverRejected","heuristicDefault","heuristicFallback"])delete computation[k];
  const errors={illegal:0,incomplete:0,settlement:0,sidePot:0,refund:0,chipConservation:0,projection:0,duplicateDeal:0};
  const summary={stage,signature,pairs:seen.size,blocks:list.length,shared,distinctPaths:seen.size*2-shared,
    r1:finish(r1),r2:finish(r2),errors,telemetry,computation,groups:results,receipt:gate};
  json("simulation-"+stage+".json",summary);
  const natural=summarize(nodes);json("natural-"+stage+".json",natural);
  if(stage==="extended"){
    json("simulation-summary.json",summary);
    fs.writeFileSync(root+"simulation-summary.csv",["group,pairs,blocks,R1_BB100,R2_BB100,delta,lower95,upper95,uncertain",
      ...Object.entries(results).map(([k,x])=>[k,x.n,x.blocks,x.r1,x.r2,x.delta,...(x.ci||["",""]),x.uncertain].join(","))].join("\n")+"\n");
    json("first-divergence.json",{signature,pairs:seen.size,unchanged:seen.size-diff.length,changes,diff,
      mapping:"For all pairs, hand id = seed-cell-block-offset. Row.diff=null means no divergence. Null arm a reuses identical verified b."});
    json("verified.json",{signature,pairs:seen.size,blocks:list.length,hashes:gate.blocksHash,compressed:gate.filesHash,errors});
  }
  console.log(stage,results.all,telemetry,changes);
  return summary;
}
if(require.main===module)reduce(process.argv[2]||"extended");
module.exports={reduce};
