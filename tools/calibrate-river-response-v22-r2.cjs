// Only the evaluator sees showdown labels. Neither policy receives a hand object.
const {E,R,hand,verify,facing,root,digest,json}=require("./river-nodes-v22-r2.cjs");
const fs=require("node:fs"),z=require("node:zlib"),assert=require("node:assert/strict");
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");
const M=require("./ai-simulation-metrics.cjs");
function forecast(g){
  const {valueMass:v,bluffMass:b,weakerValueMass:w,tieMass:t}=g.plan;
  const total=v+b+w+t;
  return total?{bluff:b/total,value:(v+w)/total,tie:t/total,weak:w/total}:null;
}
function settle(h,v,d,a,role,block){
  const g=d.diagnostic,x=hand(v.hole,v.board),seat=v.seat;
  const pred=forecast(g),r2=a?.diagnostic.calibration;
  const called=E.act(h,{type:"call"});
  verify(called);
  const opp=called.result.shown.find(r=>r.seat!==seat);
  assert(opp&&called.result.shown.length===2);
  const other=hand(opp.hole,v.board),win=+(x.handRank>other.handRank),tie=+(x.handRank===other.handRank);
  const bluff=+(win&&!(other.handCategory===2&&!g.texture.paired));
  const samples=v.reads?.[opp.seat]?.aggression?.samples||0;
  const size=v.legal.callAmount/Math.max(v.bb,v.pot-v.legal.callAmount);
  const call=q=>q.diagnostic.candidates.find(c=>c.type==="call").value/v.bb;
  return {block,cat:x.handCategory,group:x.group,role,samples,confidence:samples>=32?"high":samples>=8?"medium":"low",
    size:size<=.4?"small":size<=.8?"medium":"large",price:g.price,relative:g.hand.relative,raises:g.raises,
    prior:g.aggressors.turn===opp.seat,blocker:g.texture.blockers.strong,missed:g.plan.missed||0,
    paired:!!g.texture.paired,danger:!!g.texture.danger,share:g.share,base:pred,candidate:r2?.probabilities??pred,
    win,tie,bluff,value:1-bluff-tie,opponent:other.group,oppCat:other.handCategory,
    actual:(called.result.net[seat]+v.players[seat].contribution)/v.bb,
    r1:call(d),r2:a?call(a):call(d),before:d.action.type,after:(a||d).action.type};
}
function measure(rows,key,target){
  const bins=Array.from({length:10},(_,i)=>({lo:i/10,n:0,expected:0,observed:0}));
  let brier=0,loss=0,ece=0;
  for(const r of rows){
    const p=r[key][target],y=r[target],b=bins[Math.min(9,Math.floor(p*10))];
    b.n++;b.expected+=p;b.observed+=y;
    brier+=(p-y)**2;loss-=Math.log(Math.max(1e-12,y?p:1-p));
  }
  for(const b of bins)if(b.n){ece+=Math.abs(b.expected-b.observed);b.expected/=b.n;b.observed/=b.n;}
  return {brier:brier/rows.length,logLoss:loss/rows.length,ece:ece/rows.length,bins};
}
function interval(rows,fn){
  const blocks=new Map();
  let sum=0;
  for(const r of rows){
    const b=blocks.get(r.block)||{count:0,sum:0},x=fn(r);
    b.sum+=x;b.count++;sum+=x;blocks.set(r.block,b);
  }
  return {n:rows.length,mean:rows.length?sum/rows.length:null,
    ci95:M.interval([...blocks.values()],0x372ec8df)?.map(x=>x/100)??null};
}
function metrics(rows){
  const prob=rows.filter(r=>r.base),blocks=new Set(rows.map(r=>r.block)).size;
  const result={n:rows.length,blocks,uncertain:rows.length<100||blocks<20,matched:prob.length,actual:interval(rows,r=>r.actual),
    observed:{win:rows.filter(r=>r.win).length,tie:rows.filter(r=>r.tie).length,bluff:rows.filter(r=>r.bluff).length}};
  for(const [ev,key,action] of [["r1","base","before"],["r2","candidate","after"]]){
    const n=type=>rows.filter(r=>r[action]===type);
    result[ev]={fold:n("fold").length,call:n("call").length,raise:n("raise").length,
      callReturn:interval(n("call"),r=>r.actual),predicted:interval(rows,r=>r[ev]),
      bias:interval(rows,r=>r[ev]-r.actual),mae:interval(rows,r=>Math.abs(r[ev]-r.actual)),
      bluff:prob.length?measure(prob,key,"bluff"):null,value:prob.length?measure(prob,key,"value"):null};
  }
  for(const t of ["bluff","value"])result[t+"Delta"]=interval(prob,r=>(r.candidate[t]-r[t])**2-(r.base[t]-r[t])**2);
  result.maeDelta=interval(rows,r=>Math.abs(r.r2-r.actual)-Math.abs(r.r1-r.actual));
  result.actionDelta=interval(rows.filter(r=>r.before!=="raise"&&r.after!=="raise"),
    r=>r.actual*((r.after==="call")-(r.before==="call")));
  return result;
}
function summarize(rows){
  const out={all:metrics(rows),one:metrics(rows.filter(r=>r.cat===1)),two:metrics(rows.filter(r=>r.cat===2)),
    strong:metrics(rows.filter(r=>r.cat>=3)),r1Calls:metrics(rows.filter(r=>r.before==="call"))};
  for(const key of ["group","size","role","confidence","samples","prior","danger","paired","opponent"]){
    out[key]=Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r[key])).map(([k,a])=>[k,metrics(a)]));
  }
  return out;
}
const sizes={fixedExplore:6000,fixedDev:40000,fixedConfirm:60000};
function chunk(domain,start,end,compare){
  const model=compare?require("../battle/river-r2")(R):null,rows=[];
  for(let i=start;i<end;i++){
    const node=facing(domain,i);
    if(!node)continue;
    const {h,v,p,role,seed}=node,d=R.decide(v,p,seed);
    const a=model?.adjustRiver(v,p,d);
    rows.push({...settle(h,v,d,a,role,Math.floor(i/50)),i});
  }
  return rows;
}
async function run(domain,compare,workers=8){
  const n=sizes[domain];
  assert(n&&workers>=1&&workers<=16);
  if(domain==="fixedConfirm"){
    assert(compare);require("./simulate-ai-v22-r2.cjs").checkFreeze();
  }
  const rows=(await Promise.all(Array.from({length:workers},(_,j)=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:[domain,Math.floor(j*n/workers),Math.floor((j+1)*n/workers),compare]});
    w.once("message",resolve);w.once("error",reject);
  })))).flat();
  const prefix=domain+(compare?"-paired":"-baseline");
  const bytes=z.gzipSync(JSON.stringify(rows));
  fs.mkdirSync(root+"nodes",{recursive:true});
  fs.writeFileSync(root+"nodes/"+prefix+".json.gz",bytes);
  const summary={domain,n,sha256:digest(bytes),...summarize(rows)};
  json(prefix+".json",summary);
  for(const k of ["all","one","two"])console.log(k,summary[k].n,summary[k].matched,summary[k].r1.bias,summary[k].bluffDelta);
}
if(require.main===module){
  if(!isMainThread)parentPort.postMessage(chunk(...workerData));
  else run(process.argv[2],process.argv[3]==="paired",Number(process.argv[4]||8)).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={forecast,settle,interval,metrics,summarize,measure};
