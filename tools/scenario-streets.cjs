// Full-deck heads-up subgame. At each street either player may check or
// commit the remaining stack. A called commitment runs out all remaining cards.
"use strict";
const fs=require("node:fs");
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");
const {serialize,deserialize}=require("node:v8");
const {hash,atomic,validateModel}=require("./scenario-pack.cjs");
const {ranges,sample}=require("./scenario-river.cjs");
const {families,topics}=require("../training/scenarios.js");
const engine=require("../web/equity.js")();
const ids=cards=>cards.map(c=>engine.cards.indexOf(c));
const boards=[
  ["As 7d 2c","9h"],["Ks 8d 3c","Ah"],["9s 6d 2c","6h"],["Qs Jd Tc","9h"],
  ["9s 8d 7c","Ts"],["Js 8s 3d","Ks"],["Ks 9s 4s","9c"],["Qs Qd 5c","As"]
];
function models(){
  return families.slice(1).flatMap(f=>boards.map(([flop,turn],i)=>{
    const board=flop.split(" "),texture="F0"+(i+1),three=f.id.startsWith("3BP");
    const paid=three?8:2.5, deadBB=([f.IP,f.OOP].includes("SB")?0:.5)+([f.IP,f.OOP].includes("BB")?0:1);
    const [oop_range,ip_range]=ranges[f.id].map(classes=>sample(classes,board).filter((_,j)=>[0,2,4,6].includes(j)));
    const stackBB=20-paid,potBB=paid*2+deadBB;
    return {familyId:f.id,texture,board,turn,potBB,stackBB,deadBB,initialStackBB:20,bigBlindInModelUnits:2,
      originTableSize:null,playersEligibleForPot:2,preflopLine:f.line.replace("开池","开池至 2.5 BB").replace("3Bet","3Bet 至 8 BB")+"，其余位置弃牌",
      game:{oop_range,ip_range,tree:"each street OOP check/jam, IP check/jam after check, fold/call vs jam",
        runout:"full ordered deck without replacement",root_pot:potBB*2,remaining_stacks:{ip:stackBB*2,oop:stackBB*2}},
      rangeMethod:"角色样本第 1、3、5、7 类，各按 shdc 取首个未阻断组合。翻牌起点等权，后街由策略更新。"};
  }));
}
function create(m,checkpoint) {
  validateModel(m);
  const sig=hash(m),oop=m.game.oop_range,ip=m.game.ip_range,n=oop.length,k=ip.length,width=2*(n+k);
  const slots=width*(53+52*52),half=m.potBB/2,stake=half+m.stackBB;
  if(checkpoint && checkpoint.sig!==sig) throw Error("model mismatch");
  let iterations=checkpoint?.iterations??0;
  const array=()=>new Float64Array(slots);
  const lo=checkpoint?.lo??array(),hi=checkpoint?.hi??array(),mass=checkpoint?.mass??array(),total=checkpoint?.total??array(),p=array();
  const pairs=[],board=ids(m.board);
  for(let a=0;a<n;a++) for(let b=0;b<k;b++){
    const x=ids(oop[a].cards),y=ids(ip[b].cards);
    if(x.some(c=>y.includes(c))) continue;
    const deck=engine.cards.map((_,i)=>i).filter(c=>![...x,...y,...board].includes(c));
    // Contiguous layout for one deal: flop, then 45 groups of turn + 44 rivers.
    const base=new Int32Array(1+45*45),outcome=new Float64Array(base.length);
    let j=1;
    for(const t of deck) {
      const start=j++;
      base[start]=(1+t)*width;
      for(const r of deck) if(t!==r) {
        const full=[...board,t,r];
        base[j]=(53+t*52+r)*width;
        outcome[j]=Math.sign(engine.score(x,full)-engine.score(y,full));
        outcome[start]+=outcome[j++];
      }
      outcome[start]/=44;
      outcome[0]+=outcome[start]/45;
    }
    pairs.push({a,b:n+b,c:n+k+b,d:n+2*k+a,base,outcome,weight:oop[a].weight*ip[b].weight});
  }
  function update(i,diff,other,own) {
    lo[i]-=other*p[i]*diff;
    hi[i]+=other*(1-p[i])*diff;
    mass[i]+=own*p[i];
    total[i]+=own;
  }
  // Opponent reach updates regrets. Own reach weights the average. Chance
  // is constant across compatible deals at a fixed board, so its common
  // factor cancels in both regret matching and the normalized strategy.
  function visit(pair,j,end,steps,u,v) {
    const off=pair.base[j],a=off+pair.a,b=off+pair.b,c=off+pair.c,d=off+pair.d;
    const sign=pair.outcome[j],called=stake*sign;
    const afterOOP=half+p[b]*(called-half),afterIP=-half+p[d]*(called+half);
    const nextU=u*(1-p[a]),nextV=v*(1-p[c]);
    let both=half*sign;
    if(steps) {
      both=0;
      for(let t=j+1;t<end;t+=steps) both+=visit(pair,t,t+steps,steps===45?1:0,nextU,nextV);
      both/=steps===45?45:44;
    }
    const checked=both+p[c]*(afterIP-both);
    update(a,afterOOP-checked,v,u);
    update(b,half-called,u*p[a],v);
    update(c,both-afterIP,nextU,v);
    update(d,called+half,v*p[c],nextU);
    return checked+p[a]*(afterOOP-checked);
  }
  function iterate(count) {
    for(let t=0;t<count;t++){
      for(let i=0;i<slots;i++) {
        const l=Math.max(0,lo[i]),h=Math.max(0,hi[i]);
        p[i]=l+h>0?h/(l+h):.5;
      }
      for(const pair of pairs) visit(pair,0,pair.base.length,45,pair.weight,pair.weight);
      iterations++;
      const power=iterations**1.5,pos=power/(power+1),avg=(iterations/(iterations+1))**2;
      for(let i=0;i<slots;i++){
        lo[i]*=lo[i]>=0?pos:.5;
        hi[i]*=hi[i]>=0?pos:.5;
        total[i]*=avg; mass[i]*=avg;
      }
    }
  }
  return {iterate,deals:pairs.length,runouts:pairs.length*45*44,get iterations(){return iterations;},
    policy:()=>mass.map((v,i)=>total[i]?v/total[i]:.5),
    checkpoint:()=>({sig,iterations,lo,hi,total,mass})};
}
module.exports={create,models};
const root=".work/scenario-streets-cache/";
const build=hash([create.toString(),fs.readFileSync("web/equity.js","utf8").replaceAll("\r\n","\n")]);
function snapshot(m,budget=512) {
  const file=root+hash([m,build])+".bin";
  const saved=fs.existsSync(file)?deserialize(fs.readFileSync(file)):null;
  const game=create(m,saved?.state);
  let elapsed=saved?.elapsed??0,previous=saved?.previous;
  while(game.iterations<budget) {
    const start=performance.now();
    previous=game.policy();
    game.iterate(Math.min(budget-game.iterations,game.iterations||128));
    elapsed+=performance.now()-start;
    atomic(file,serialize({state:game.checkpoint(),previous,elapsed}));
  }
  return {game,previous,elapsed};
}
async function batch(warm) {
  const inputs=models(),results=[];
  fs.mkdirSync(root,{recursive:true});
  let next=0;
  async function worker() {
    while(next<inputs.length) {
      const i=next++;
      results[i]=await new Promise((resolve,reject)=>{
        const w=new Worker(__filename,{workerData:{model:inputs[i],warm}});
        w.once("message",resolve);
        w.once("error",reject);
        w.once("exit",code=>{if(code) reject(Error("worker "+code));});
      });
    }
  }
  await Promise.all(Array.from({length:6},worker));
  if(!warm) atomic(".work/scenario-streets.json",JSON.stringify(results));
}
if(require.main===module) {
  if(isMainThread) batch(process.argv.includes("--warm")).catch(e=>{console.error(e);process.exitCode=1;});
  else parentPort.postMessage(workerData.warm?snapshot(workerData.model).elapsed:solve(workerData.model));
}
function solve(m,limit=4096) {
  const evaluate=require("./scenario-evaluate.cjs");
  let budget=512,measured,old,cp,policy;
  const checkpoints=[];
  const start=performance.now();
  do {
    cp=snapshot(m,budget);
    policy=cp.game.policy();
    measured=evaluate(m,policy);
    checkpoints.push({iterations:cp.game.iterations,exploitabilityBB:measured.exploitabilityBB,rootEvBB:measured.rootEvBB});
    budget=cp.game.iterations*2;
  } while(measured.exploitabilityBB>.02 && budget<=limit);
  old=evaluate(m,cp.previous);
  const {infos,...stats}=measured;
  const quality={...stats,iterations:cp.game.iterations,maxIterations:limit,engineBuild:build,
    algorithm:"simultaneous DCFR(1.5,0,2)",averaging:"own reach discounted average",seed:null,
    checkpoints,priorCheckpoint:{iterations:cp.game.iterations/2,exploitabilityBB:old.exploitabilityBB,rootEvBB:old.rootEvBB},
    brMethod:"exact public-board backward induction, opponent reach by infoset",brCoverage:"all compatible hands, all ordered turns and rivers",
    brSearchErrorBB:0,upperBoundBB:stats.exploitabilityBB,targetBB:.02,
    termination:stats.exploitabilityBB<=.02?"converged":"budget_exhausted",runouts:cp.game.runouts,
    iterationMs:cp.elapsed,invocationMs:performance.now()-start,peakProcessRSSKiB:process.resourceUsage().maxRSS,
    evPrecision:"full enumeration vs fixed continuation, float64"};
  console.log(m.familyId,m.texture,quality.iterations,quality.exploitabilityBB,quality.termination);
  if(quality.termination!=="converged") throw Error("budget_exhausted "+m.familyId+" "+m.texture);
  // The selected turn only filters exports; the solver saw every legal card.
  const questions=[];
  const n=m.game.oop_range.length,k=m.game.ip_range.length,width=2*(n+k);
  const turnTopic={F01:"T01",F02:"T02",F03:"T05",F04:"T04",F05:"T06",F06:"T03",F07:"T05",F08:"T02"};
  const f=families.find(f=>f.id===m.familyId);
  for(const street of ["flop","turn"]) {
    const turn=street==="turn",board=turn?[...m.board,m.turn]:m.board;
    const base=turn?(engine.cards.indexOf(m.turn)+1)*width:0;
    const topics=turn?[turnTopic[m.texture],"T07"]:[m.texture];
    for(const [offset,heroView,path,facing] of [[0,"OOP","",false],[n,"IP","bet",true],
        [n+k,"IP","check",false],[n+2*k,"OOP","check/bet",true]]) {
      const prior=turn?"翻牌双方过牌；转牌":"翻牌";
      const history=prior+({"":"尚无人行动",check:f.OOP+" 过牌",bet:f.OOP+" 全下 "+m.stackBB+" BB",
        "check/bet":f.OOP+" 过牌，"+f.IP+" 全下 "+m.stackBB+" BB"})[path];
      for(const [i,hand] of m.game[heroView.toLowerCase()+"_range"].entries()) {
        const index=base+offset+i,info=infos[index];
        if(!info || info.reach<1e-5) continue;
        const heroCards=hand.cards;
        const category=["高牌","一对","两对","三条","顺子","同花","葫芦","四条","同花顺"][
          Math.floor(engine.score(ids(heroCards),ids(board))/(8192*8192))];
        const actions=(facing?["fold","call"]:["check","bet"]).map((action,a)=>({
          action,frequency:a?policy[index]:1-policy[index],evBB:info.ev[a],deltaBB:1e-9,
          drift:Math.abs(cp.previous[index]-policy[index]),evDriftBB:Math.abs(old.infos[index].ev[a]-info.ev[a]),
          rawActionIds:[action==="bet"?"bet:"+m.stackBB*2:action]}));
        questions.push({street,board,heroView,heroCards,category,history,topics,actions,
          nodeId:(turn?"xx/"+m.turn+"/":"")+(path||"root"),actualInfosetReach:info.reach,
          ownBB:m.stackBB,otherBB:facing?0:m.stackBB,callBB:facing?m.stackBB:0,potBB:m.potBB+(facing?m.stackBB:0)});
      }
    }
  }
  // Preserve the full unrounded policy on disk. Ship only the decision rows.
  const bytes=Buffer.from(policy.buffer);
  const digest=require("node:crypto").createHash("sha256").update(bytes).digest("hex");
  atomic(root+digest+".f64",bytes);
  return {model:m,quality,questions,policy:{sha256:digest,encoding:"float64le",length:policy.length}};
}
module.exports.solve=solve;
