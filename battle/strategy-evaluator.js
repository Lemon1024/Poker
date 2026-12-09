// Experimental postflop ranking. The incumbent supplies public features and a
// style/size prior only. Its estimated chip values never enter the ranking.
function createBattleEvaluator(base,distribution) {
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const E=node?require("./engine"):BattleEngine;
  const R=node?require("./response-model"):BattleResponse;
  const score=(node?require("../web/equity"):createPokerEngine)().score;
  const analysis=node?require("./review").createBattleAnalysis:createBattleAnalysis;
  const policy=(node?require("./postflop-policy"):createPostflopPolicy)();
  distribution??=node?require("./bots").distribution:BattleBots.distribution;
  const count=(stats,k,n=1)=>{if(stats)stats[k]=(stats[k]||0)+n;};
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

  // Common joint samples across every size. The review sampler rejects whole
  // colliding tuples. Record current ranks before scoring the simulated runout,
  // so conditioning on a response never uses a future card.
  function field(v,c,opt) {
    const hero=v.seat,own=score(v.hole,v.board),ranges={},values=new Map();
    const seats=c.pressure.map(p=>p.seat),rows=[],memo=new Map();
    let possibleTies=0;
    let catchInfo;
    for(const p of c.pressure){
      const facing=c.catch&&p.seat===c.aggressor;
      // The river bet is evidence in bettingRange, not a second prior filter.
      const last=facing?v.history.findLast(a=>a.type==="raise"):null;
      const signal=last?.amount||0;
      const extra=facing?-Math.min(p.intensity,.52+Math.min(1.6,signal/Math.max(v.bb,v.pot-signal))):0;
      let range=opt.ranges?.[p.seat]??distribution(v,p,extra);
      if(facing){
        const {rows,...info}=policy.bettingRange(v,c,range,own);
        range=rows;catchInfo=info;
      }
      ranges[p.seat]=range;
      for(const r of range)values.set(r.hand,r.value??score(r.hand,v.board));
    }
    const order=[...seats,hero].sort((a,b)=>a-b);
    let current=[];
    // Sparse seats require an explicit cursor, independent of the array length.
    let cursor=0;
    const joint=analysis((hand,board)=>{
      current[order[cursor++]]=hand===v.hole?own:values.get(hand);
      return score(hand,board);
    });
    const exact=v.street==="river"&&seats.length===1;
    // Couple pre-river draws to the incumbent's public-range estimator.
    // An unchanged call price should not flip just because the sample changed.
    const sampleSeed=v.street==="river"?0x88f1ab31:0xa3c59ac3;
    if(exact){
      const s=seats[0];
      for(const {hand,weight} of ranges[s]){
        if(!Number.isFinite(weight)||weight<=0||hand.some(x=>v.hole.includes(x)||v.board.includes(x)))continue;
        const value=values.get(hand),bit=1<<s;
        if(value===own)possibleTies|=bit;
        rows.push({beats:value>own?bit:0,ties:value===own?bit:0,behind:value<own?bit:0,
          current:{[s]:value},weight});
      }
      if(!rows.length)throw Error("empty range");
    }else joint.estimate(v,c.samples,sampleSeed,ranges,{pots:[{amount:1,eligible:[hero]}],onSample(scores){
      let beats=0,ties=0,behind=0;
      for(const s of seats){
        if(scores[s]>scores[hero])beats|=1<<s;
        if(scores[s]===scores[hero])ties|=1<<s;
        if(current[s]<own)behind|=1<<s;
      }
      possibleTies|=ties;
      rows.push({beats,ties,behind,current});
      cursor=0;current=[];
    }});
    const N=rows.length;
    // Within-seat midranks keep tied hands equally likely. A raiser has a
    // narrower likelihood than a caller. Locked seats receive neither tilt.
    for(const s of seats){
      const sorted=rows.slice().sort((a,b)=>a.current[s]-b.current[s]);
      for(let i=0,j;i<N;i=j){
        j=i+1;
        while(j<N&&sorted[j].current[s]===sorted[i].current[s])j++;
        const rank=(i+j)/(2*N)-.5;
        for(let k=i;k<j;k++)sorted[k].current[s]=rank;
      }
    }
    function project(pots,raisers,fraction) {
      let mask=0,raised=0,total=0;
      for(const p of pots){
        total+=p.amount;
        for(const s of p.eligible)if(s!==hero)mask|=1<<s;
      }
      for(const s of raisers)raised|=1<<s;
      if(!total)throw Error("empty contest");
      // Pre-river callers have draws. On the river each exact price selects
      // a different continuing range, even within one earlier-street band.
      const band=fraction===0?0:fraction<.45?1:fraction<=.8?2:3;
      const priceKey=c.street==="river"?fraction:band;
      const key=mask+"/"+(raised&mask)+"/"+priceKey+(pots.length===1&&!(mask&possibleTies)?"":"/"+
        pots.map(p=>p.amount+"-"+p.eligible.join(".")).join(","));
      if(memo.has(key)){count(opt.stats,"cacheHits");return memo.get(key);}
      const weights=[];
      for(const s of seats)if(mask&(1<<s)&&v.players[s].stack){
        // Earlier streets have more draw calls. Do not impose a river
        // made-hand filter on top of the public action prior on the flop.
        const paid=c.street==="river"&&fraction>0?.35+4*Math.min(fraction,1.25)**2:
          [0,.55,.80,1.15][band]*(c.street==="turn"?1.25:1);
        const tilt=raised&(1<<s)?Math.max(3.8,paid+1):paid;
        if(tilt)weights.push([s,tilt]);
      }
      const layers=pots.map(p=>({...p,mask:p.eligible.reduce((m,s)=>m|1<<s,0),splits:new Map()}));
      let sum=0,sq=0,mass=0,w2=0,weaker=0;
      for(const row of rows){
        let log=0,won=0;
        for(const [s,tilt] of weights)log+=tilt*row.current[s];
        const w=Math.exp(log)*(row.weight??1);
        for(const p of layers){
          if(row.beats&p.mask)continue;
          const tie=row.ties&p.mask;
          if(!tie){won+=p.amount;continue;}
          if(!p.splits.has(tie)){
            const winners=p.eligible.filter(s=>s===hero||tie&(1<<s));
            p.splits.set(tie,E.splitAwards(p.amount,winners,v.button,v.players.length).find(x=>x.seat===hero).amount);
          }
          won+=p.splits.get(tie);
        }
        const share=won/total;
        mass+=w;w2+=w*w;sum+=w*share;sq+=w*share*share;
        if((row.behind&mask)===mask)weaker+=w;
      }
      const share=sum/mass,ess=mass*mass/w2;
      const result={share:clamp(share,0,1),weaker:weaker/mass,error:exact?0:Math.sqrt(Math.max(0,sq/mass-share*share)/Math.max(1,ess-1))};
      memo.set(key,result);
      return result;
    }
    return {equity:project,catchInfo,exact,N};
  }

  function sizes(v,c,prior) {
    const L=v.legal;
    if(!L.canRaise||c.shared||!c.made&&!c.semi&&!c.canPressure)return [];
    const pot=Math.max(v.bb,c.eligiblePot);
    const fractions=[1/3,.5,2/3,.75,1];
    if(c.polar)fractions.push(1.25);
    const targets=fractions.map(f=>v.currentBet+Math.round(pot*f));
    if(prior.type==="raise")targets.push(prior.raiseTo);
    targets.push(L.maxRaiseTo);
    const cap=Math.min(L.maxRaiseTo,Math.max(L.minRaiseTo,...c.pressure.map(p=>p.behind+p.streetBet)));
    return [...new Set(targets.map(t=>clamp(t,L.minRaiseTo,cap)))];
  }
  function adjust(v,p,d,opt={}) {
    const g=d.diagnostic,L=v.legal,stats=opt.stats;
    const bump=(key,x)=>{if(stats)count(stats[key]??={},x);};
    if(g.fallback){count(stats,"fallback");if(d.basis.budgetFallback)count(stats,"budget");return d;}
    if(v.street==="preflop")return d;
    const river=v.street==="river";
    if(river&&v.riverStudy){
      let choices;
      try{
        choices=(node?require("./river-policy"):BattleRiverPolicy).bundled(v,
          node?require("../strategy/local-model"):PokerLocalRiver,
          node?require("../strategy/local-results"):PokerLocalRiverResults);
      }catch{choices=null;}
      if(choices){
        count(stats,"solverHits");
        let roll=d.rngState/4294967296*choices.reduce((s,x)=>s+x.frequency,0);
        const {action}=choices.find(x=>(roll-=x.frequency)<0)??choices.at(-1);
        const basis={type:"solver",version:2,strategyClass:"river-model",modelSource:"solver",
          street:"river",reasonCodes:["verified-preset"],selectedSize:action.raiseTo};
        return {action,rngState:d.rngState,basis,diagnostic:{action,version:"v22",method:"restricted river",candidates:choices}};
      }
    }
    if(river){count(stats,"solverMisses");count(stats,"heuristicFallbacks");}
    try {
      const texture=policy.texture(v,g);
      const context={...g,button:v.button,reads:v.reads??null,history:v.history,modelSource:"heuristic",
        texture,nutAdvantage:texture.blockers.strong-(texture.danger?.8:texture.wetness*.35),
        support:"bounded-response",responseSamples:opt.responseSamples??32};
      const c=Object.freeze({...context,...policy.plan(v,context,p)});
      const {equity,catchInfo,exact,N}=field(v,c,opt);
      count(stats,exact?"enumeratedCombos":"equitySamples",N);
      const me=v.players[v.seat],risk=L.callAmount;
      const realization=v.street==="river"||c.terminal?1:c.realized;
      const after=v.players.map(x=>x===me?{...x,stack:x.stack-risk,contribution:x.contribution+risk,streetBet:x.streetBet+risk}:x);
      const callRealization=policy.callRealization(c,realization,d);
      const passive=R.settle(v,after,risk,(pots)=>equity(pots,[],0),[],callRealization);
      const candidates=[];
      function add(type,strategyClass,total,uncertainty,risk,extra={}) {
        const row={type,strategyClass,street:v.street,source:"heuristic",risk,value:total,
          ev:{total,uncertainty},confidence:uncertainty>.08*c.eligiblePot?"low":c.readConfidence,
          reasonCodes:[strategyClass,c.lineName],...extra};
        candidates.push(row);bump("classes",strategyClass);
        return row;
      }
      const check=L.check?add("check","control",passive.ev,passive.uncertainty,0):null;
      const fold=L.fold?add("fold","fold",0,0,0):null;
      const call=L.call?add("call",c.catch?"bluff-catch":"defend",passive.ev,passive.uncertainty,risk):null;
      const defend=call&&policy.continueCall(c,call,d);
      let selected=check||(defend?call:fold),best=null;
      const floor=Math.max(0,passive.ev);
      for(const raiseTo of sizes(v,c,d.action)){
        const fraction=(raiseTo-v.currentBet)/Math.max(v.bb,c.eligiblePot);
        count(stats,"evaluate");bump("streets",v.street);
        const r=R.evaluate(v,raiseTo,{extended:true,sampled:c.active>=3,samples:c.responseSamples,realization,
          probability:R.probabilities(c,fraction,p.ability),equity:(pots,raisers)=>equity(pots,raisers,fraction)});
        count(stats,"responseSamples",r.samples);
        const jam=raiseTo===L.maxRaiseTo;
        const kind=policy.classify(c,r);
        const row=add("raise",kind,r.raiseEV,r.uncertainty,r.risk,{raiseTo,jam,fraction,
          response:{fold:r.fold,call:r.call,raise:r.reraise},responses:r.responses,calledShare:r.equity,
          weakerCalls:r.weaker,edge:r.raiseEV-floor,standardError:r.standardError,equityError:r.equityError,
          line:c.lineName,breakEven:r.netRisk/(c.eligiblePot+r.netRisk||1)});
        Object.assign(row.ev,{foldBranch:r.fold*r.allFoldEV,callBranch:r.call*r.callEV,raiseBranch:r.reraise*r.reraiseEV});
        row.rejected=policy.reject(c,row,d);
        if(row.rejected)continue;
        const incumbent=d.action.raiseTo===raiseTo;
        const priorWeight=c.street==="flop"?.18:.045;
        row.utility=row.edge-row.ev.uncertainty*(.4+.3*p.ability)+
          c.eligiblePot*((incumbent?priorWeight:0)-(jam?.14:0)-.025*Math.abs(fraction-c.preferred));
        if(!best||row.utility>best.utility)best=row;
      }
      if(best&&d.rngState/4294967296<policy.frequency(c,best,p,d))selected=best;
      const action=selected.type==="raise"?{type:"raise",raiseTo:selected.raiseTo}:{type:selected.type};
      if(action.type==="raise"?!(L.canRaise&&Number.isSafeInteger(action.raiseTo)&&action.raiseTo>=L.minRaiseTo&&
        action.raiseTo<=L.maxRaiseTo):!L[action.type])throw Error("illegal");
      const basis={type:"heuristic",version:2,modelSource:c.readSamples?"opponent-adjusted":"heuristic",
        strategyClass:selected.strategyClass,reasonCodes:selected.reasonCodes,street:c.street,position:c.positionName,
        boardTexture:d.basis.boardTexture,opponentReadConfidence:c.readConfidence,budgetFallback:false,
        uncertainty:selected.ev.uncertainty,...(action.raiseTo?{selectedSize:action.raiseTo,line:selected.line,
          foldEquityEstimate:selected.response.fold,callEquityEstimate:selected.calledShare}:{})};
      if(river&&v.riverStudy)basis.reasonCodes=[...basis.reasonCodes,"solver-miss"];
      return {action,rngState:d.rngState,basis,diagnostic:{...g,version:"v22",action,candidates,
        texture:c.texture,plan:{...c.plan,...catchInfo},passive:floor,selectedEV:selected.value,method:"joint response",
        share:passive.result.share,standardError:passive.result.error,realized:callRealization,
        activeJam:!!selected.jam,callOff:selected===call&&risk===me.stack}};
    }catch(error){
      count(stats,"fallback");
      const budget=/budget/.test(error.message);
      if(budget)count(stats,"budget");
      const action={type:L.check?"check":"fold"};
      return {action,rngState:d.rngState,basis:{type:"heuristic",street:v.street,modelSource:"fallback",
        strategyClass:"fallback",reasonCodes:["unsafe-model"],budgetFallback:budget},
        diagnostic:{...g,action,candidates:[],fallback:error.message,callOff:false,activeJam:false}};
    }
  }
  function decide(v,p,seed,opt){return adjust(v,p,base.decide(v,p,seed,opt),opt);}
  return {...base,decide,adjust,decideWorker:async(...args)=>decide(...args)};
}
const BattleV22Enabled=typeof location!=="undefined"&&new URLSearchParams(location.search).get("aiQuality")==="v22";
if(typeof module!=="undefined"&&module.exports)module.exports=createBattleEvaluator;
else if(BattleV22Enabled)Object.assign(BattleBots,createBattleEvaluator({...BattleBots}));
