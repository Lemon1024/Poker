// Matched fixed public spots. The response simulator never feeds private cards to decide().
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const E=require("../battle/engine"),B=require("../battle/bots"),O=require("../battle/opponent-model");
const score=require("../web/equity")().score;
const base=path.resolve(process.env.POKER_BASELINE||".work/humanization-base");
const output=path.resolve(process.env.POKER_REPORT_DIR||".work/humanization-results");
const streets=["preflop","flop","turn","river"];
const roles=["standard","tag","lag","careful","caller","maniac"];
const fields={
  tight:{foldSteal:.9,foldFlop:.75,foldTurn:.73,foldRiver:.79,wtsd:.15,threeBet:.03},
  balanced:{foldSteal:.56,foldFlop:.43,foldTurn:.45,foldRiver:.46,wtsd:.3,threeBet:.08},
  station:{foldSteal:.21,foldFlop:.18,foldTurn:.2,foldRiver:.19,wtsd:.62,threeBet:.06}
};
const reads=Object.fromEntries(Object.entries(fields).map(([name,r])=>[name,
  Object.fromEntries(Object.entries(r).map(([k,p])=>[k,{samples:64,mean:(Math.round(64*p)+12*O.prior[k])/76}]))]));
const ids=s=>s.split(" ").map(x=>"23456789TJQKA".indexOf(x[0])*4+"cdhs".indexOf(x[1]));
const act=(h,type,raiseTo)=>E.act(h,{type,raiseTo});
function fixture(size,depth,n,street,value,seed) {
  const pre=street==="preflop",draw=street==="turn"||street==="flop";
  const hole=value?(pre?(seed%2?"Ac Ad":"Kc Kd"):"Ks Kd"):pre?"Kc 6c":draw?"8h 9h":"Qc 9d";
  const board=ids(draw?"6h 7h Kc As 2d":"Kh 7h 2c 3s Ad");
  const button=pre?(n===2?size-1:n===3?0:1):0;
  let h=E.startHand({stacks:Array(size).fill(depth*2),button,bb:2,sb:1,handId:"fixed",seed,heroHole:ids(hole)});
  if(!pre){
    // Reserve only the visible board. Remaining cards keep their seeded permutation.
    const visible=board.slice(0,streets.indexOf(street)+2);
    const rest=h.deck.concat(h.players.slice(1).flatMap(p=>p.hole)).filter(c=>!visible.includes(c));
    for(const p of h.players.slice(1))p.hole=rest.splice(0,2);
    const deal=[rest.pop(),...visible.slice(0,3)];
    for(const c of visible.slice(3))deal.push(rest.pop(),c);
    h.deck=rest.concat(deal.reverse());
  }
  while(h.actor!==0) h=act(h,!pre&&n===4&&h.actor===size-1?"call":"fold");
  if(!pre) {
    h=act(h,"raise",5);
    while(h.street==="preflop") h=act(h,n===2&&h.actor===1?"fold":"call");
    while(h.street!==street || h.actor!==0) {
      const L=E.legalActions(h);
      h=h.actor===0?act(h,"raise",4):act(h,L.call?"call":"check");
    }
  }
  assert.equal(h.players.filter(p=>!p.folded).length,n);
  assert.ok(E.validate(h));return h;
}
function rollout(h,action,field,seed){
  const start=h.players[0].stack,street=h.street;
  let p=E.act(h,action),answered=false;
  // Opponents defend made hands more often. Unraised later streets check through.
  while(!p.finished) {
    const l=E.legalActions(p),seat=p.actor;
    if(l.check){p=act(p,"check");continue;}
    const cards=p.players[seat].hole;
    const strength=p.board.length?Math.floor(score(cards,p.board)/67108864):0;
    const bonus=p.board.length?(strength>=2?.48:strength===1?.16:-.08):
      ((cards[0]>>2)===(cards[1]>>2)?.36:Math.max(...cards)>=44?.12:-.04);
    const key=Math.imul(seed+seat*137,2654435761);
    const r=(Math.imul(key^(key>>>16),2246822519)>>>0)/4294967296;
    if(seat===0){p=act(p,action.type==="raise"&&bonus<.3?"fold":"call");continue;}
    const fold=fields[field][["foldSteal","foldFlop","foldTurn","foldRiver"][streets.indexOf(street)]]-bonus;
    if(r<fold){p=act(p,"fold");continue;}
    if(!answered && r>1-fields[field].threeBet && l.canRaise) p=act(p,"raise",l.minRaiseTo);
    else p=act(p,"call");
    answered=true;
  }
  return {net:(p.players[0].stack-start)/2,success:action.type==="raise"&&!answered&&!p.result.showdown};
}
function* cases() {
  let id=0;
  for(const size of [6,9])for(const depth of [18,40,100,160])for(const n of [2,3,4])
  for(const street of streets)for(const field of Object.keys(fields))for(const [level,ability] of [.1,.28,.46,.64,.82,1].entries())
  for(const [i,role] of roles.entries()) {
    const seed=Math.imul(++id,2246822519)>>>0,value=(i+level+depth+size+n+streets.indexOf(street))%4===0;
    const h=fixture(size,depth,n,street,value,seed);
    const view={...E.view(h,0),reads:Array(size).fill(reads[field])};
    yield {size,depth,n,street,field,level:level+1,role,profile:{role,ability,appetite:0,sizing:0},value,seed,h,view};
  }
}
function quantiles(elapsed) {
  const sorted=elapsed.slice().sort((a,b)=>a-b);
  return Object.fromEntries([50,95,99,100].map(p=>["p"+p,sorted[Math.ceil(sorted.length*p/100)-1]]));
}
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
function summary(rows) {
  const raises=rows.filter(r=>r.raise),strong=rows.filter(r=>r.strong);
  const result={N:rows.length,actions:{},meanBB:avg(rows.map(x=>x.net)),
    strongMeanBB:avg(strong.map(x=>x.net)),strongRaises:strong.filter(x=>x.raise).length,strong:strong.length,raises:raises.length,
    value:raises.filter(r=>r.kind==="value"||r.kind==="thin-value").length,
    fallback:rows.filter(x=>x.fallback).length,budget:rows.filter(x=>x.fallback==="budget").length,
    decisionMs:quantiles(rows.map(r=>r.ms))};
  for(const row of rows)result.actions[row.type]=(result.actions[row.type]||0)+1;
  for(const kind of ["pure-bluff","semi-bluff","steal","cbet","turn-barrel","triple-barrel"]) {
    const opportunities=rows.filter(r=>r.opportunity===kind||r.lineOpportunity===kind);
    const tries=raises.filter(r=>r.kind===kind||r.line===kind),wins=tries.filter(x=>x.success);
    const ev=avg(tries.map(x=>x.net)),se=tries.length<2?null:
      Math.sqrt(tries.reduce((s,x)=>s+(x.net-ev)**2,0)/(tries.length*(tries.length-1)));
    result[kind]={opportunities:opportunities.length,attempts:tries.length,success:wins.length,
      successRate:tries.length?wins.length/tries.length:null,evBB:ev,ci95:se===null?null:[ev-1.96*se,ev+1.96*se],
      defendedBB:avg(tries.filter(x=>!x.success).map(x=>x.net))};
  }
  return result;
}
function run(){
  const previous=require(path.join(base,"battle/bots.js"));
  const rows={baseline:[],current:[]};
  for(const {size,depth,n,street,field,level,role,profile,value,seed,h,view} of cases()){
    for(const [key,bot] of [["baseline",previous],["current",B]]){
      const at=performance.now(),d=bot.decide(view,profile,seed),ms=performance.now()-at;
      const {action,basis,diagnostic:g}=d,raise=action.type==="raise",result=rollout(h,action,field,seed);
      const candidate=raise&&g.candidates.find(x=>x.raiseTo===action.raiseTo);
      if(raise)assert.ok(candidate&&!candidate.rejected);
      if(key==="current"&&(["pure-bluff","semi-bluff"].includes(basis.strategyClass)||g.plan?.strategyClass==="steal"&&raise))assert.ok(candidate.value>0&&candidate.edge>0);
      const plan=g.plan,kind=basis.strategyClass;
      rows[key].push({size,depth,n,street,level,role,field,position:g.positionName??B.context(view).positionName,
        strong:value,ms,raise,type:action.type,kind,line:basis.line,source:basis.modelSource,
        opportunity:g.stealOpportunity?"steal":plan?.strategyClass,lineOpportunity:({flop:"cbet",turn:"turn-barrel",river:"triple-barrel"})[street],
        fallback:g.fallback,...result});
    }
  }
  const report={reads,method:"Matched seeded engine fixtures; net BB from decision, scripted response and check-down",
    illegal:0,cache:B.cacheStats(),baseline:summary(rows.baseline),current:summary(rows.current)};
  report.byFieldAndAbility={};
  for(const field of Object.keys(fields))for(let i=1;i<=6;i++)
    report.byFieldAndAbility[field+"-"+i]=summary(rows.current.filter(r=>r.field===field&&r.level===i));
  for(const dim of ["role","level","size","depth","n","street","field","position","source"]) {
    report[dim]={};
    for(const val of new Set(rows.current.map(r=>r[dim])))report[dim][val]=summary(rows.current.filter(r=>r[dim]===val));
  }
  report.baselineByStreet=Object.fromEntries(streets.map(street=>[street,summary(rows.baseline.filter(r=>r.street===street))]));
  fs.mkdirSync(output,{recursive:true});
  fs.writeFileSync(path.join(output,"calibration.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify([report.baseline,report.current,report.cache],null,2));
}
if(require.main===module)run();
module.exports={cases,fixture,quantiles,base,output,rollout,summary};
