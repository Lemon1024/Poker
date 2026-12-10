const {seed}=require("./table.cjs");
const sum=x=>x.reduce((a,b)=>a+b,0),mean=x=>x.length?sum(x)/x.length:null;
function ci(d,s){
  if(!d.length)return null;
  const boot=[];
  for(let i=0;i<4000;i++){
    let total=0;
    for(let j=0;j<d.length;j++){
      s=(Math.imul(1664525,s)+1013904223)>>>0;
      total+=d[Math.floor(s/4294967296*d.length)];
    }
    boot.push(100*total/d.length);
  }
  boot.sort((a,b)=>a-b);
  return [boot[99],boot[3899]];
}
function calibrate(obs){
  const bins=Array.from({length:10},(_,i)=>({from:i/10,n:0,hits:0,confidence:0,interval:null}));
  let brier=0,loss=0,ece=0;
  for(const {prob,truth} of obs){
    const top=Math.max(...prob),b=bins[Math.min(9,Math.floor(top*10))];
    b.n++;b.hits+=Number(prob.indexOf(top)===truth);b.confidence+=top;
    brier+=sum(prob.map((x,i)=>(x-Number(i===truth))**2));
    loss-=Math.log(Math.max(1e-12,prob[truth]));
  }
  for(const b of bins)if(b.n){
    const n=b.n,p=b.hits/n,z=1.96,z2=z*z;
    ece+=Math.abs(b.hits-b.confidence);b.confidence/=n;
    const mid=(p+z2/(2*n))/(1+z2/n),radius=z*Math.sqrt((p*(1-p)+z2/(4*n))/n)/(1+z2/n);
    b.interval=[Math.max(0,mid-radius),Math.min(1,mid+radius)];
  }
  function action(key){
    const rows=obs.map(x=>x[key]);
    return {predictedBB:mean(rows.map(x=>x[0])),realizedBB:mean(rows.map(x=>x[1])),
      bias:mean(rows.map(([p,r])=>p-r)),mae:mean(rows.map(([p,r])=>Math.abs(p-r))),
      coverage:mean(rows.map(([p,r,e])=>Number(Math.abs(p-r)<=1.96*e)))};
  }
  const regret=c=>mean(obs.map(x=>Math.max(x.bet[1],x.check[1])-(c&&x.veto?x.check:x.bet)[1]));
  const n=obs.length;
  return {n,brier:n?brier/n:null,logLoss:n?loss/n:null,ece:n?ece/n:null,bins,
    bet:action("bet"),check:action("check"),regretBB:{baseline:regret(false),candidate:regret(true)}};
}
function summary(rows,domain){
  const diff=rows.map(r=>r.b.bb-r.a.bb),groups={};
  const keys=[...new Set(rows.flatMap(x=>x.groups).concat(["flop","turn","river","pair","two-pair","strong","bluff",
    "bluff-catch","thin-open","second-barrel","multiway"]))].sort();
  // Solve the one-sided normal tail by integration, conservative to 0.001.
  let z=0,tail=.5;
  while(tail>.05/keys.length){z+=.001;tail-=.001*Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);}
  for(const k of keys){
    const d=diff.filter((_,i)=>rows[i].groups.includes(k)),n=d.length,m=mean(d);
    const upper=n>1?100*(m+z*Math.sqrt(sum(d.map(x=>(x-m)**2))/(n*(n-1)))):null;
    groups[k]={n,changed:d.filter(Boolean).length,bb100:n?100*m:null,upper,significant:upper!==null&&upper<0,severe:n>0&&100*m< -5};
  }
  function arm(which){
    const col=k=>sum(rows.map(x=>x[which][k])),den=col("actions");
    return {bb100:100*col("bb")/rows.length,actions:den,allIn:col("allIn")/den,call:col("call")/den,fold:col("fold")/den,
      sidePots:col("sidePots"),refunds:col("refunds"),completed:rows.length};
  }
  return {domain,n:rows.length,baseline:arm("a"),candidate:arm("b"),bb100:100*mean(diff),ci95:ci(diff,seed(domain+"/bootstrap")),
    changed:diff.filter(Boolean).length,diverged:rows.filter(r=>r.first).length,calibrated:rows.filter(r=>r.node).length,
    groups,z,illegal:0,unfinished:0,unbalanced:0,hiddenInputs:0};
}
function gate(s,p,checks,commit=null){
  const failed=[],insufficient=[];
  if(!s.n||s.changed<200||s.calibrated<100||!s.ci95||s.ci95[1]-s.ci95[0]>2)insufficient.push("precision or sample size");
  if(!(s.bb100>=0))failed.push("negative or missing point estimate");
  if(!s.ci95||s.ci95[0]<-.25)failed.push("lower bound below -0.25 BB/100 or missing");
  for(const [k,g] of Object.entries(s.groups||{})){
    if(g.n<100||g.changed<20)insufficient.push(k);
    if(g.significant||g.severe)failed.push(k);
  }
  if(!p||!(p.p99<=25)||p.timeouts!==0)failed.push("worker");
  if(!checks||[s.illegal,s.unfinished,s.unbalanced,s.hiddenInputs].some(x=>x!==0))failed.push("integrity");
  if(!commit)failed.push("missing candidate commit");
  const status=insufficient.length?"INSUFFICIENT":failed.length?"FAIL":"CONDITIONAL";
  return {status,failed,insufficient,promote:false,default:"v21",r1:"experimental",r2:"FAIL",requiresSeparateDecision:true};
}
module.exports={ci,calibrate,summary,gate};
