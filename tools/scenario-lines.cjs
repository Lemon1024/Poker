// Additional limited tree for check-raises and barrel defence.
// OOP checks first on every street. IP checks or bets; no fixed frequencies.
"use strict";
const fs=require("node:fs");
const {serialize,deserialize}=require("node:v8");
const {models}=require("./scenario-streets.cjs");
const {hash,atomic,validateModel}=require("./scenario-pack.cjs");
const {families}=require("../training/scenarios.js");
const engine=require("../web/equity.js")();
const ids=cs=>cs.map(c=>engine.cards.indexOf(c));
const values=["高牌","一对","两对","三条","顺子","同花","葫芦","四条","同花顺"];
const version="delayed-lines-1";
function input(familyId) {
  const src=models().find(m=>m.familyId===familyId && m.texture==="F06");
  const {turn,...m}=src;
  m.game.tree="OOP checks each street; IP check/bet 2,3,remaining BB. OOP fold/call or flop raise to 5 BB. IP fold/call vs raise.";
  return m;
}
function build(m=input("SRP-BTN-BB")) {
  validateModel(m);
  const hands=[m.game.oop_range,m.game.ip_range].map(rows=>rows.map(r=>ids(r.cards)));
  const deals=[];
  for(const [o,x] of hands[0].entries()) for(const [i,y] of hands[1].entries()) {
    if(!x.some(c=>y.includes(c))) deals.push({o,i,both:[...x,...y],x,y});
  }
  let slots=0;
  const nodes=[],half=m.potBB/2;
  function street(board,paid,line,live) {
    const flop=board.length===3,river=board.length===5,bet=flop?2:river?m.stackBB-paid:3;
    const outcome=river?deals.map(d=>Math.sign(engine.score(d.x,board)-engine.score(d.y,board))):null;
    function advance(amount,action) {
      if(river) return {showdown:outcome,stake:half+paid+amount};
      const next=[];
      for(let c=0;c<52;c++) if(!board.includes(c)) {
        const active=live.filter(d=>!d.both.includes(c));
        if(active.length) next.push(street([...board,c],paid+amount,line+action,active));
      }
      return {next,count:52-board.length-4};
    }
    function decision(actor,names,children,part) {
      const node={actor,names,children,part,paid,line,board,bet,offset:slots,live,values:new Float64Array(names.length)};
      nodes.push(node);
      slots+=hands[actor].length*names.length;
      return node;
    }
    const replies=[{fixed:-half-paid},advance(bet,"b")];
    if(flop) replies.push(decision(1,["fold","call"],[{fixed:half+paid+bet},advance(5,"r")],"raise"));
    return decision(1,["check","bet"],[advance(0,"x"),decision(0,flop?["fold","call","raise"]:["fold","call"],replies,"defence")],"open");
  }
  const root=street(ids(m.board),0,"",deals);
  return Object.assign(root,{nodes,slots,deals,m,hands});
}
function train(root,cp) {
  const array=()=>new Float64Array(root.slots);
  const regrets=cp?.regrets??array(),mass=cp?.mass??array(),p=array();
  let iterations=cp?.iterations??0;
  function profile(src) {
    for(const {actor,offset,names} of root.nodes) {
      for(let h=0;h<root.hands[actor].length;h++) {
        const start=offset+h*names.length;
        let sum=0;
        for(let a=0;a<names.length;a++) sum+=Math.max(0,src[start+a]);
        for(let a=0;a<names.length;a++) p[start+a]=sum?Math.max(0,src[start+a])/sum:1/names.length;
      }
    }
  }
  function walk(node,d,j,u,v) {
    if(node.fixed!==undefined) return node.fixed;
    if(node.showdown) return node.stake*node.showdown[j];
    if(node.next) {
      let sum=0;
      for(const child of node.next) if(!d.both.includes(child.board.at(-1))) sum+=walk(child,d,j,u,v);
      return sum/node.count;
    }
    const n=node.names.length,ip=node.actor===1,i=node.offset+(ip?d.i:d.o)*n;
    let mean=0;
    for(let a=0;a<n;a++) {
      const prob=p[i+a];
      const value=walk(node.children[a],d,j,ip?u:u*prob,ip?v*prob:v);
      node.values[a]=value;
      mean+=prob*value;
    }
    for(let a=0;a<n;a++) {
      regrets[i+a]+=(ip?-u:v)*(node.values[a]-mean);
      mass[i+a]+=(ip?v:u)*p[i+a];
    }
    return mean;
  }
  function iterate(n) {
    for(let t=0;t<n;t++) {
      profile(regrets);
      root.deals.forEach((d,j)=>walk(root,d,j,1,1));
      const power=(++iterations)**1.5,w=power/(power+1),avg=(iterations/(iterations+1))**2;
      for(let i=0;i<root.slots;i++){
        regrets[i]*=regrets[i]>0?w:.5;
        mass[i]*=avg;
      }
    }
  }
  return {iterate,get iterations(){return iterations;},policy(){profile(mass);return p.slice();},
    save:()=>({regrets,mass,iterations})};
}
// Independent bottom-up evaluator. A BR chooses one action per observed
// private hand and public history after summing over the opponent's hands.
function measure(root,p) {
  const {m,deals,hands}=root,half=m.potBB/2,questions=[];
  const f=families.find(f=>f.id===m.familyId);
  const vec=()=>new Float64Array(deals.length);
  function walk(node,reach,br) {
    if(node.fixed!==undefined) return vec().fill(node.fixed);
    if(node.showdown) return node.showdown.map(x=>x*node.stake);
    if(node.next) {
      const ans=vec();
      for(const child of node.next) {
        const out=walk(child,reach.map((v,j)=>deals[j].both.includes(child.board.at(-1))?0:v/node.count),br);
        for(let j=0;j<ans.length;j++) if(!deals[j].both.includes(child.board.at(-1))) ans[j]+=out[j]/node.count;
      }
      return ans;
    }
    const {actor,names,offset,part,line,bet,paid}=node,sign=actor?-1:1;
    const count=names.length,h=deals.map(d=>actor?d.i:d.o);
    const children=node.children.map((child,a)=>walk(child,br===actor?reach:reach.map((w,j)=>w*p[offset+h[j]*count+a]),br));
    const sum=hands[actor].map(()=>new Float64Array(count)),weight=hands[actor].map(()=>0);
    for(const [j,w] of reach.entries()) {
      weight[h[j]]+=w;
      for(let a=0;a<count;a++) sum[h[j]][a]+=sign*w*children[a][j];
    }
    const pick=sum.map(row=>row.indexOf(Math.max(...row)));
    const isTurn=line==="r",isRiver=line==="bb" && part==="defence";
    if(br===-1 && (isTurn || isRiver)) {
      const board=node.board.map(i=>engine.cards[i]),facing=part==="defence";
      for(const [i,w] of weight.entries()) if(w>1e-7) {
        const own=hands[actor][i],heroCards=own.map(i=>engine.cards[i]);
        const actions=names.map((action,a)=>({action,frequency:p[offset+i*count+a],evBB:action==="fold"?0:sum[i][a]/w+half+paid,
          deltaBB:1e-8,rawActionIds:[action==="bet"?"bet:"+bet*2:action]}));
        const history=f.OOP+" 过牌，"+f.IP+" 下注 2 BB，"+f.OOP+(isTurn?" 加注至 5 BB，"+f.IP+" 跟注":
          " 跟注；转牌 "+f.OOP+" 过牌，"+f.IP+" 下注 3 BB，"+f.OOP+" 跟注")+"；"+(isTurn?"转牌":"河牌")+" "+f.OOP+" 过牌"+
          (facing?"，"+f.IP+" 下注 "+bet+" BB":"");
        questions.push({board,heroView:actor?"IP":"OOP",street:isTurn?"turn":"river",topics:[isTurn?"T08":"R07"],
          category:values[Math.floor(engine.score(own,node.board)/(8192*8192))],heroCards,history:"翻牌 "+history,
          potBB:m.potBB+2*paid+(facing?bet:0),ownBB:m.stackBB-paid,otherBB:m.stackBB-paid-(facing?bet:0),
          callBB:facing?bet:0,nodeId:[line,...board.slice(3),part].join("/"),actualInfosetReach:w,actions});
      }
    }
    return vec().map((_,j)=>br===actor?children[pick[h[j]]][j]:
      children.reduce((v,child,a)=>v+p[offset+h[j]*count+a]*child[j],0));
  }
  const value=br=>walk(root,vec().fill(1/deals.length),br).reduce((x,y)=>x+y,0)/deals.length;
  const v=value(-1),left=value(0),right=value(1);
  return {rootEvBB:[half+v,half-v],bestResponseBB:[half+left,half-right],nashConvBB:left-right,
    exploitabilityBB:(left-right)/2,questions};
}
module.exports={input,build,train,measure};
const dir=".work/scenario-lines/";
function run(id){
  const model=input(id),root=build(model),engineBuild=hash([version,build.toString(),train.toString(),measure.toString(),engine.score.toString()]);
  const file=dir+hash([model,engineBuild])+".bin";
  const saved=fs.existsSync(file)?deserialize(fs.readFileSync(file)):null;
  const solver=train(root,saved?.state),checkpoints=saved?.checkpoints||[];
  let previous=saved?.previous,elapsedMs=saved?.elapsedMs||0,now,policy;
  do {
    if(!now && saved) {
      policy=solver.policy();
      now=measure(root,policy);
      if(solver.iterations>=256 && now.exploitabilityBB<=.02) break;
    }
    if(solver.iterations>=4096) throw Error("budget_exhausted");
    const t=performance.now();
    previous=policy||solver.policy();
    solver.iterate(solver.iterations||64);
    policy=solver.policy();
    now=measure(root,policy);
    elapsedMs+=performance.now()-t;
    checkpoints.push({iterations:solver.iterations,exploitabilityBB:now.exploitabilityBB,rootEvBB:now.rootEvBB});
    atomic(file,serialize({state:solver.save(),checkpoints,previous,elapsedMs}));
    console.log(id,solver.iterations,now.exploitabilityBB,now.questions.length);
  } while(solver.iterations<256 || now.exploitabilityBB>.02);
  const {questions,...stats}=now;
  const key=q=>q.nodeId+q.heroCards.join("");
  const old=new Map(measure(root,previous).questions.map(q=>[key(q),q]));
  // Balanced, reachable samples only; include several distinct runouts per hand.
  const groups=new Map();
  for(const q of questions.sort((a,b)=>b.actualInfosetReach-a.actualInfosetReach)){
    const tag=[q.topics,q.heroView,q.heroCards].join("-");
    const prior=old.get(key(q));
    if(!prior || (groups.get(tag)?.length||0)>=4) continue;
    q.actions.forEach((a,i)=>{
      a.drift=Math.abs(prior.actions[i].frequency-a.frequency);
      a.evDriftBB=Math.abs(prior.actions[i].evBB-a.evBB);
    });
    if(!groups.has(tag)) groups.set(tag,[]);
    groups.get(tag).push(q);
  }
  const bytes=Buffer.from(policy.buffer),sha256=require("node:crypto").createHash("sha256").update(bytes).digest("hex");
  atomic(dir+sha256+".f64",bytes);
  return {model,questions:[...groups.values()].flat(),policy:{sha256,encoding:"float64le",length:policy.length},
    quality:{...stats,algorithm:version,engineBuild,iterations:solver.iterations,maxIterations:4096,averaging:"own reach DCFR(1.5,0,2)",
      brMethod:"exhaustive infoset backward induction",brCoverage:"all legal ordered runouts and hand pairs",seed:null,
      brSearchErrorBB:0,upperBoundBB:stats.exploitabilityBB,targetBB:.02,termination:"converged",elapsedMs,
      checkpoints,peakProcessRSSKiB:process.resourceUsage().maxRSS,evPrecision:"float64 exhaustive fixed continuation"}};
}
module.exports.run=run;
if(require.main===module){
  fs.mkdirSync(dir,{recursive:true});
  atomic(".work/scenario-lines.json",JSON.stringify(["SRP-BTN-BB","SRP-BTN-UTG"].map(run)));
}
