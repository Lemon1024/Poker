const assert=require("node:assert/strict"),fs=require("node:fs"),crypto=require("node:crypto"),cp=require("node:child_process");
const T=require("./table.cjs"),C=require("./candidate"),M=require("./metrics.cjs"),E=require("../../battle/engine");
const prior=require("../../battle/bots"),bluff=require("../../battle/bluff-policy");
const out="reports/ai-quality-v24/",names={explore:96,develop:288,confirm:2304};
const file=p=>fs.readFileSync(p,"utf8"),load=p=>JSON.parse(file(out+p+".json"));
const save=(p,x)=>fs.writeFileSync(out+p,typeof x==="string"?x:JSON.stringify(x,null,2)+"\n",{flag:"wx"});
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
const domain=k=>"poker/v24/c1/20261210/"+k;
function fingerprint(){
  const inputs=[...["experiment.cjs","metrics.cjs","table.cjs","candidate.js","range-lab.js"].map(p=>"research/v24/"+p),
    "battle/route-r2.js",...require("./sources.cjs"),out+"experiment-design.md",out+"seed-inventory.json","tests/calibration-v24.test.cjs",
    "tests/range-v24.test.cjs","tests/range-runtime.cjs","tests/c1-worker.cjs","research/v24/sources.cjs"];
  const hashes=Object.fromEntries([...new Set(inputs)].sort().map(p=>[p,hash(fs.readFileSync(p))]));
  return {baselineCommit:cp.execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),
    candidateCommit:null,node:process.version,tree:hash(JSON.stringify(hashes)),hashes};
}
function freeze(){
  const all={},deals=new Set();
  for(const [k,n] of Object.entries(names)){
    all[k]=Array.from({length:n},(_,i)=>{
      const key=domain(k)+"/"+i,deal=T.seed(key+"/deal");
      assert(!deals.has(deal));deals.add(deal);
      const {size,depth,room,button,roster}=T.setup(domain(k),i);
      return {key,deal,seats:T.seed(key+"/seats"),size,depth,room,button,role:roster[0].role};
    });
  }
  save("seed-inventory.json",all);
  save("hashes-before.json",fingerprint());
  fs.mkdirSync(out+"blocks");
}
function verify(){
  const before=load("hashes-before");
  assert.deepEqual(fingerprint(),before);
  assert.equal(before.baselineCommit,"a0e3578982351f900c6bbaabd3dec15b3830a197");
}
function run(t,candidate=false,collect){
  const {depth,room,button,size,roster}=t;
  const groups=new Set(["size"+size,"depth"+depth,"level"+room,roster[0].role,
    (size===6?["BTN","SB","BB","UTG","HJ","CO"]:["BTN","SB","BB","UTG","UTG+1","UTG+2","LJ","HJ","CO"])[(size-button)%size]]);
  let h=t.h,node,actions=0,allIn=0,call=0,fold=0;
  while(!h.finished){
    const {v,p,rng,d,next}=T.step(t,h,candidate?C.decide:undefined);
    if(v.seat===0){
      actions++;const a=d.action.type;
      allIn+=Number(["raise","call"].includes(a)&&!next.players[0].stack);
      call+=Number(a==="call");fold+=Number(a==="fold");
      if(!candidate){
        const eligible=C.eligible(v,d);
        if(collect)collect([v,p,rng],eligible);
        if(v.street!=="preflop"){
          const c=prior.context(v),cat=c.texture.category;
          groups.add(v.street);
          if(c.opponents>1)groups.add("multiway");
          if(cat>0)groups.add(cat===1?"pair":cat===2?"two-pair":"strong");
          if(v.street==="river"&&cat===1&&a==="call")groups.add("bluff-catch");
          if(a==="raise"){
            if(bluff.line(c)==="turn-barrel")groups.add("second-barrel");
            if(d.basis?.strategyClass==="thin-value"&&v.legal.check)groups.add("thin-open");
            if(/bluff/.test(d.basis?.strategyClass))groups.add("bluff");
          }
        }
        if(!node&&eligible){
          const {bet,check,veto}=C.evaluate(v,p,rng,d);
          let alt=E.act(h,{type:"check"});
          while(!alt.finished)alt=T.step(t,alt).next;
          T.valid(t,alt);
          node={street:v.street,index:v.history.length,committed:v.players[0].contribution/2,
            bet:[bet.ev/2,null,bet.uncertainty/2],check:[check.ev/2,alt.result.net[0]/2+v.players[0].contribution/2,check.uncertainty/2],
            prob:Object.values(bet.branches),veto};
          assert(node.prob.every(p=>Number.isFinite(p)&&p>=0&&p<=1));
          assert(Math.abs(node.prob.reduce((x,y)=>x+y)-1)<1e-8);
        }
      }
    }
    h=next;
  }
  T.valid(t,h);
  const bb=h.result.net[0]/2;
  if(node){
    const following=h.history.slice(node.index+1).filter(a=>a.street===node.street);
    node.truth=following.some(a=>a.type==="raise")?2:following.some(a=>a.type==="call")?1:0;
    node.bet[1]=bb+node.committed;
    assert([...node.bet,...node.check].every(Number.isFinite));
  }
  return {history:h.history,arm:{actions,allIn,call,fold,bb,sidePots:Math.max(0,h.result.pots.length-1),refunds:h.result.refunds.length},
    groups:[...groups],node};
}
function pair(k,i){
  const t=T.setup(domain(k),i),a=run(t),b=run(t,true);
  const j=a.history.findIndex((x,i)=>JSON.stringify(x)!==JSON.stringify(b.history[i]));
  let first=null;
  if(j>=0){
    const x=a.history[j],y=b.history[j];
    assert(x.seat===0&&y.seat===0&&x.type==="raise"&&y.type==="check"&&x.street!=="preflop");
    first={index:j,street:x.street,baseline:x.type,candidate:y.type};
  }else assert.deepEqual(a.history,b.history);
  return {i,groups:a.groups,a:a.arm,b:b.arm,first,node:a.node};
}
function simulate(k,replay){
  verify();assert(Object.hasOwn(names,k));
  const index=Object.keys(names).indexOf(k);
  if(index)load(Object.keys(names)[index-1]+"-blocks");
  if(k==="confirm")load("performance");
  const hashes={};
  for(let start=0;start<names[k];start+=48){
    const path="blocks/"+k+"-"+start+".jsonl";
    const data=Array.from({length:48},(_,i)=>JSON.stringify(pair(k,start+i))).join("\n")+"\n";
    hashes[path]=hash(data);
    if(replay)assert.equal(hash(file(out+path)),hashes[path]);
    else save(path,data);
  }
  if(replay)assert.deepEqual(hashes,load(k+"-blocks"));
  else save(k+"-blocks.json",hashes);
  console.log(k,names[k],replay?"identical":"sealed",hash(JSON.stringify(hashes)));
}
function recompute(){
  verify();
  const summaries={},calibration={},first={},manifests={};
  for(const k of Object.keys(names)){
    const manifest=load(k+"-blocks"),rows=[];
    for(const [p,digest] of Object.entries(manifest)){
      const raw=file(out+p);assert.equal(hash(raw),digest);
      rows.push(...raw.trim().split("\n").map(s=>JSON.parse(s)));
    }
    assert.equal(rows.length,names[k]);rows.forEach((r,i)=>assert.equal(r.i,i));
    summaries[k]=M.summary(rows,k);calibration[k]=M.calibrate(rows.flatMap(r=>r.node?[r.node]:[]));
    first[k]=rows.filter(r=>r.first).map(r=>({i:r.i,...r.first}));
    manifests[k]=hash(JSON.stringify(manifest));
  }
  return {summaries,calibration,first,manifests};
}
function report(write){
  const {summaries,calibration,first,manifests}=recompute();
  const replay=load("replay"),worker=load("performance");
  assert.deepEqual(manifests,replay);
  const gate=M.gate(summaries.confirm,worker,true,load("hashes-before").candidateCommit);
  const results={"simulation-summary":summaries,calibration,"first-divergence":first,"release-gate":gate,
    "hashes-after":fingerprint(),regression:{replay,integrity:"identical",default:require("../../battle/route-r2")().version,
      tests:load("unit-evidence")}};
  for(const [p,x] of Object.entries(results)){
    if(write)save(p+".json",x);
    else assert.deepEqual(x,load(p));
  }
  const csv="domain,hands,baselineBB100,candidateBB100,deltaBB100,low,high,diverged,changed,calibrated\n"+
    Object.values(summaries).map(x=>[x.domain,x.n,x.baseline.bb100,x.candidate.bb100,x.bb100,...x.ci95,x.diverged,x.changed,x.calibrated].join(",")).join("\n")+"\n";
  if(write)save("simulation-summary.csv",csv);else assert.equal(csv,file(out+"simulation-summary.csv"));
  console.log(csv,gate.status,gate.failed);
}
module.exports={domain,run,verify,save};
if(require.main===module){
  const cmd=process.argv[2];
  if(cmd==="freeze")freeze();
  else if(cmd==="replay"){
    const digests={};
    for(const k of Object.keys(names)){simulate(k,true);digests[k]=hash(JSON.stringify(load(k+"-blocks")));}
    save("replay.json",digests);
  }else if(["report","check"].includes(cmd))report(cmd==="report");
  else simulate(cmd,false);
}
