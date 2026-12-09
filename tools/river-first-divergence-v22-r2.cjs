const {E,V,R,root,digest,json,fixture,act,publicView,roll,verify,hand}=require("./river-nodes-v22-r2.cjs");
const A=require("../battle/river-r2")(R),{interval}=require("./calibrate-river-response-v22-r2.cjs");
const {Worker,isMainThread,workerData,parentPort}=require("node:worker_threads");
const fs=require("node:fs"),z=require("node:zlib"),assert=require("node:assert/strict");
const price=a=>a.type==="raise"?a.raiseTo:0;
function kind(b,a){
  if(!a||!b||a.seat!==b.seat)return "route";
  if(b.type==="raise"&&a.type==="check")return "bet-check";
  if(b.type==="check"&&a.type==="raise")return "check-bet";
  if(b.type==="raise"&&a.type==="raise")return price(a)===price(b)?"same":price(a)<price(b)?"smaller":"larger";
  return b.type===a.type?"same":b.type+"-"+a.type;
}
function point(v,d){
  const g=d.diagnostic,row=g.candidates.find(r=>r.type===d.action.type&&r.raiseTo===d.action.raiseTo);
  return {seat:v.seat,street:v.street,index:v.history.length,...d.action,raiseTo:d.action.raiseTo??null,
    pot:v.pot,effectiveBB:g.effectiveBB,opponents:g.opponents,strategyClass:d.basis.strategyClass,ev:g.selectedEV??row?.value??null,
    response:row?.response??g.calibration?.probabilities??(Number.isFinite(g.share)?{showdownShare:g.share}:null),
    reasons:d.basis.reasonCodes,allin:!!(g.activeJam||g.callOff)};
}
function divergence(b,a,hero){
  for(let i=0;i<Math.max(b.length,a.length);i++){
    const x=b[i],y=a[i],change=kind(x,y);
    if(change==="same")continue;
    return {baseline:x,candidate:y,change,opponent:x?.seat!==hero,earlier:x?.street!=="river",
      lostRiver:x?.street!=="river"&&b.some(r=>r.street==="river"&&r.seat===hero)&&!a.some(r=>r.street==="river"&&r.seat===hero)};
  }
  return null;
}
function settle(start,action,x){
  let h=E.act(start,action);
  const turns=Array(6).fill(0);turns[x.seat]=1;
  const before=h.history.length;
  while(!h.finished){
    const j=h.actor;
    const d=R.decide(publicView(h,x.reads),x.roster[j],roll(x.decision,j,++turns[j]));
    h=E.act(h,d.action);
  }
  verify(h);
  const reply=h.history[before],own=hand(h.players[x.seat].hole,h.board),opp=hand(h.players[x.other].hole,h.board);
  const payment=action.type!=="raise"?"check":reply.type!=="call"?reply.type:
    opp.handRank===own.handRank?"tie":opp.handRank>own.handRank?"stronger":"weaker";
  return {actual:(h.result.net[x.seat]+start.players[x.seat].contribution)/h.bb,payment};
}
function spot(domain,i){
  const x=fixture(domain,i+100000);
  let h=x.h;
  if(h.actor!==x.seat)h=act(h,"check");
  const v=publicView(h,x.reads),profile=x.roster[x.seat],seed=roll(x.decision,x.seat,1);
  const b=V.decide(v,profile,seed),d=R.adjust(v,profile,b),a=A.adjustRiver(v,profile,d),g=d.diagnostic;
  const options=new Map();
  for(const c of g.candidates){
    if(c.type==="fold")continue;
    options.set(price(c),{type:c.type,raiseTo:c.raiseTo,ev:c.value/v.bb,edge:c.edge/v.bb,
      class:c.strategyClass,response:c.response,weaker:c.weakerCalls,calledShare:c.calledShare,reason:c.rejected,
      spr:(v.players[x.seat].stack-price(c))/(v.pot+2*price(c)),fraction:c.fraction});
  }
  for(const m of [b,d,a])if(!options.has(price(m.action)))options.set(price(m.action),{...m.action,external:true});
  const result={};
  for(const [k,row] of options)result[k]={...row,...settle(h,{type:row.type,raiseTo:row.raiseTo},x)};
  return {i,block:Math.floor(i/50),role:x.role,ip:x.seat===0,pot:v.pot,group:a.diagnostic.riverHand.group,
    v21:price(b.action),r1:price(d.action),r2:price(a.action),kind:kind(d.action,a.action),old:kind(b.action,d.action),
    made:V.made(v,g),options:result};
}
function summarize(rows){
  const metric=a=>({n:a.length,v21ToR1:interval(a,r=>r.options[r.r1].actual-r.options[r.v21].actual),
    r1ToR2:interval(a,r=>r.options[r.r2].actual-r.options[r.r1].actual)});
  const group=fn=>Object.fromEntries(Object.entries(Object.groupBy(rows,fn)).map(([k,a])=>[k,metric(a)]));
  const selected=rows.filter(r=>r.made&&r.old==="bet-check");
  const sizes={},reasons={};
  for(const r of rows){
    for(const [k,x] of Object.entries(r.options)){
      if(!+k||x.external)continue;
      const key=x.fraction<=.4?"small":x.fraction<=.7?"middle":x.fraction<=1.01?"pot":"over";
      const s=sizes[key]??={n:0,ev:0,real:0,weaker:0,stronger:0,raise:0,fold:0,tie:0};
      s.n++;s.ev+=x.ev;s.real+=x.actual;s[x.payment]++;
    }
    if(r.old==="bet-check"){
      const x=r.options[r.v21],key=x.reason||(!x.external?"mix-or-utility":"outside-grid");
      reasons[key]=(reasons[key]||0)+1;
    }
  }
  for(const s of Object.values(sizes)){s.ev/=s.n;s.real/=s.n;}
  return {all:metric(rows),old:group(r=>r.old),changes:group(r=>r.kind),group:group(r=>r.group),role:group(r=>r.role),
    ip:group(r=>r.ip),valueBetToCheck:metric(selected),sizes,reasons};
}
async function run(domain,n,workers){
  assert(["fixedDev","fixedConfirm"].includes(domain)&&n<=100000&&workers<=16);
  if(domain==="fixedConfirm")require("./simulate-ai-v22-r2.cjs").checkFreeze();
  const rows=(await Promise.all(Array.from({length:workers},(_,j)=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:[domain,Math.floor(n*j/workers),Math.floor(n*(j+1)/workers)]});
    w.once("error",reject);w.once("message",resolve);
  })))).flat();
  const summary=summarize(rows),bytes=z.gzipSync(JSON.stringify(rows),{level:1});
  fs.mkdirSync(root+"nodes",{recursive:true});fs.writeFileSync(root+"nodes/"+domain+"-thin.json.gz",bytes);
  json(domain+"-thin.json",{sha256:digest(bytes),...summary});
  console.log(n,summary.valueBetToCheck,summary.reasons);
}
if(require.main===module){
  if(!isMainThread){const [domain,start,end]=workerData;parentPort.postMessage(Array.from({length:end-start},(_,i)=>spot(domain,start+i)));}
  else run(process.argv[2],Number(process.argv[3]),Number(process.argv[4]||10)).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={point,kind,divergence,spot,summarize};
