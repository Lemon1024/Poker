// Cluster paired hands by independent session seed. Never resample individual bets.
const ratio=(a,b)=>b?a/b:null;
function interval(blocks,seed,reps=1000){
  if(blocks.length<2)return null;
  const n=blocks.length,rep=[];
  const sum=Float64Array.from(blocks,x=>x.sum),count=Float64Array.from(blocks,x=>x.count);
  for(let r=0;r<reps;r++){
    let num=0,den=0;
    for(let i=0;i<n;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const j=Math.floor(seed/4294967296*n);
      num+=sum[j];den+=count[j];
    }
    if(den)rep.push(num*100/den);
  }
  rep.sort((a,b)=>a-b);
  return rep.length?[rep[Math.floor(rep.length*.025)],rep[Math.ceil(rep.length*.975)-1]]:null;
}
function arm(){
  return {net:0,sq:0,wins:0,decisions:0,vpip:0,pfr:0,threeOpp:0,threeBet:0,stealOpp:0,foldSteal:0,
    cbetOpp:0,foldCbet:0,checkOpp:0,checkRaise:0,post:0,aggr:0,jams:0,allin:0,invalidBluff:0,
    sawFlop:0,wtsd:0,wwsf:0,fallback:0,budget:0,tableFallback:0,tableBudget:0,tableDecisions:0,
    streets:[0,0,0,0],pots:[0,0,0],actions:{}};
}
const fields=Object.keys(arm()).filter(k=>!["net","sq","wins","streets","pots","actions"].includes(k));
function add(x,r){
  x.net+=r.net;x.sq+=r.net*r.net;x.wins+=Number(r.net>0);
  for(const k of fields)x[k]+=r[k];
  for(let i=0;i<4;i++)x.streets[i]+=r.streets[i];
  for(let i=0;i<3;i++)x.pots[i]+=r.pots[i];
  for(const [kind,street,profit,success,customers,raised,weaker,stronger,locked,line,fraction] of r.lines){
    for(const k of [kind,kind+"/"+street,...(line?["line/"+line]:[])]){
      const a=x.actions[k]??={attempts:0,success:0,customers:0,raised:0,weaker:0,stronger:0,called:0,calledNet:0,
        net:0,largeUncalled:0,size:0};
      a.attempts++;a.success+=success;a.net+=profit;a.customers+=customers;a.raised+=raised;
      if(customers){a.called++;a.calledNet+=profit;}
      a.weaker+=weaker;a.stronger+=stronger;a.size+=fraction;
      if(fraction>1&&!customers&&!raised&&!locked)a.largeUncalled++;
    }
  }
}
const sd=(sum,sq,n)=>n<2?null:Math.sqrt(Math.max(0,(sq-sum*sum/n)/(n-1)));
function report(x,n,bb){
  for(const [k,a] of Object.entries(x.actions)){
    const street=["preflop","flop","turn","river"].indexOf(k.split("/")[1]);
    Object.assign(a,{evBB:a.net/a.attempts,frequency:ratio(a.attempts,street<0?x.decisions:x.streets[street]),
      successRate:a.success/a.attempts,whenCalledBB:ratio(a.calledNet,a.called),weakerRate:ratio(a.weaker,a.customers),
      strongerRate:ratio(a.stronger,a.customers),reraiseRate:a.raised/a.attempts,meanPotFraction:a.size/a.attempts});
  }
  return {...x,bb100:100*x.net/bb/n,sdBB:sd(x.net,x.sq,n)/bb,winRate:x.wins/n,
    VPIP:x.vpip/n,PFR:x.pfr/n,threeBetRate:ratio(x.threeBet,x.threeOpp),foldToSteal:ratio(x.foldSteal,x.stealOpp),
    foldToCbet:ratio(x.foldCbet,x.cbetOpp),WTSD:ratio(x.wtsd,x.sawFlop),WWSF:ratio(x.wwsf,x.sawFlop),
    aggression:ratio(x.aggr,x.post),checkRaiseRate:ratio(x.checkRaise,x.checkOpp),allinRate:x.allin/n,jamRate:x.jams/n};
}
function aggregate(tasks,load,bb,seed){
  const groups={},times=new Uint32Array(60001);
  let samples=0,max=0,validatedHands=0,accepted=0,decisions=0;
  const actions={};
  for(const c of tasks){
    const {rows,elapsed}=load(c),part={},cluster={};
    for(const us of elapsed){times[Math.min(us,60000)]++;samples++;max=Math.max(max,us);}
    const fixed=["all","table/"+c.size,"stack/"+c.depth,"cell/"+c.size+"-"+c.depth,"role/"+c.role,
      "level/"+c.level,"mode/"+c.mode,"field/"+c.field,"seat/"+c.hero];
    if(c.mode==="C")fixed.push("fixed/"+c.field);
    for(const r of rows){
      const {b,c:a}=r,delta=(a.net-b.net)/bb;
      for(const [arm,r] of [["B",b],["candidate",a]]){
        validatedHands+=r.checked;accepted+=r.accepted;decisions+=r.tableDecisions;
        for(const [kind,,profit] of r.lines){
          const key=arm+"/"+kind;
          const row=cluster[key]??={sum:0,count:0};
          row.sum+=profit;row.count++;
        }
      }
      const keys=fixed.concat("position/"+r.position);
      // Select on control opportunities only. Include the corresponding full candidate hand even if lines diverge.
      if(b.firstIn)keys.push("target/firstIn");
      if(b.cbet)keys.push("target/flopCbet");
      if(b.blind)keys.push("target/blind");
      if(b.flopValue)keys.push("target/flopValue");
      for(const key of keys){
        const g=groups[key]??={n:0,b:arm(),a:arm(),sum:0,sq:0,blocks:[]};
        const block=part[key]??={sum:0,count:0,b:0,c:0};
        block.count++;block.sum+=delta;block.b+=b.net/bb;block.c+=a.net/bb;
        g.n++;add(g.b,b);add(g.a,a);g.sum+=delta;g.sq+=delta**2;
      }
    }
    for(const [k,v] of Object.entries(part))groups[k].blocks.push(v);
    for(const [k,v] of Object.entries(cluster))(actions[k]??=[]).push(v);
  }
  for(const [key,g] of Object.entries(groups)){
    const {n,blocks}=g;
    const ci95=interval(blocks,seed);
    const paired=(k)=>interval(blocks.map(x=>({count:x.count,sum:x[k]})),seed);
    const baseline=report(g.b,n,bb),candidate=report(g.a,n,bb);
    baseline.ci95=paired("b");candidate.ci95=paired("c");
    groups[key]={pairs:n,blocks:blocks.length,baseline,candidate,deltaBB100:100*g.sum/n,sdDeltaBB:sd(g.sum,g.sq,n),ci95,
      evidence:!ci95||ci95[0]<=0&&ci95[1]>=0?"uncertain":ci95[0]>0?"positive":"negative"};
  }
  const decisionMs={samples,max:max/1000};
  for(const p of [50,95,99]){
    let sum=0;
    for(let i=0;i<times.length;i++)if((sum+=times[i])>=samples*p/100){decisionMs["p"+p]=i/1000;break;}
  }
  const actionCI={};
  for(const [k,list] of Object.entries(actions)){
    actionCI[k]={blocks:list.length,ci95BB:interval(list,seed)?.map(x=>x/100)??null};
  }
  const invalid=2*groups.all.pairs-validatedHands;
  if(invalid!==0||accepted!==decisions)throw Error("missing validation receipts");
  return {bb,decisionMs,actionCI,bootstrap:{unit:"paired seed block",replicates:1000,seed},
    guards:{validatedHands,accepted,decisions,illegal:decisions-accepted,chipErrors:invalid,refundErrors:invalid,
      sidePotErrors:invalid,duplicateCards:invalid,unfinished:invalid,projectionErrors:decisions-accepted},groups};
}
function csv({groups}){
  const lines=["group,pairs,blocks,baselineBB100,candidateBB100,deltaBB100,sdDeltaBB,lower95,upper95,evidence,VPIP,PFR,threeBet,foldToSteal,foldToCbet,WTSD,WWSF,aggression,checkRaise,allin,jam"];
  for(const [k,g] of Object.entries(groups)){
    const a=g.candidate;
    lines.push([k,g.pairs,g.blocks,g.baseline.bb100,a.bb100,g.deltaBB100,g.sdDeltaBB,...(g.ci95||[null,null]),g.evidence,
      a.VPIP,a.PFR,a.threeBetRate,a.foldToSteal,a.foldToCbet,a.WTSD,a.WWSF,a.aggression,a.checkRaiseRate,a.allinRate,a.jamRate].join(","));
  }
  return lines.join("\n")+"\n";
}
module.exports={interval,ratio,aggregate,csv};
