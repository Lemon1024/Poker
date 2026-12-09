// R2 changes the river posterior only. R1 owns candidate generation, the
// response tree, continuing ranges, action randomness and pre-river play.
function createRiverR2(r1){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const E=node?require("./engine"):BattleEngine,R=node?require("./response-model"):BattleResponse;
  const classify=(node?require("./river-hand-r2"):createRiverHandR2)();
  const clamp=(x,l,h)=>Math.max(l,Math.min(x,h));
  // Development frequencies rounded to 1pp. Low-count strata are pooled
  // with the anatomically closest group, not extrapolated from a single call.
  const rates={"top-strong":.22,"top-weak":.21,overpair:.22,pocket:.18,bottom:.16,middle:.15,
    "paired-two":.20,"higher-two":.20,"private-two":.32};
  function estimate(v,g,x){
    const prior=rates[x.group],plan=g.plan;
    if(!prior||!x.privateMadeHand||!Number.isFinite(plan?.bluffMass)||!plan.bluffWeight)return;
    const reads=v.reads?.[g.aggressor]?.riverR2,t=g.texture;
    // Remove the legacy aggression term from the bluff likelihood. A single
    // public showdown has a small, bounded effect even on a high-ability bot.
    const confidence=Math.min(1,(reads?.shownBluff?.samples||0)/32);
    const shown=confidence*clamp((reads?.shownBluff?.mean??.12)-.12,-.12,.22);
    const busted=confidence*clamp((reads?.missedDraw?.mean??.1)-.1,-.1,.2);
    const turn=g.aggressors.turn===g.aggressor;
    const neutral=Math.max(.008,.075+.055*t.blockers.strong-.08*t.blockers.folds-
      (turn?.025:0)-.11*g.price)*(g.raises>=2?.24:1);
    const bluffMass=plan.bluffMass*neutral/plan.bluffWeight;
    const total=plan.valueMass+plan.weakerValueMass+plan.tieMass+bluffMass;
    if(!total)return;
    const raw=bluffMass/total,strong=x.group==="private-two";
    // Fixed prices deliberately over-represent bluffs at expensive nodes.
    // Discount transfer to naturally selected bets and especially re-raises.
    const capped=v.legal.callAmount===v.players[v.seat].stack||!v.players[g.aggressor].stack;
    const weight=strong?.42:x.handCategory===2||x.group.startsWith("top-")?.32:.14;
    const mix=(capped?0:weight)*(g.raises>=2?.08:1)*clamp(1.25-g.price*1.5,.55,1);
    const effect=clamp(1+.14*t.blockers.strong-.15*t.blockers.folds-(turn?.12:0)-
      (t.danger?.08:0)+.08*Math.min(1,plan.missed/24)+shown+busted*.5,.55,1.35);
    const target=prior*effect*(g.raises>=2?.25:1);
    const tie=plan.tieMass/total;
    const weak=plan.weakerValueMass/total*(1-mix)+(strong&&plan.weakerValueMass>0?.117*mix:0);
    const bluff=bluffMass?clamp((1-mix)*raw+mix*target,0,Math.max(0,1-tie-weak)):0;
    const win=Math.min(1-tie,bluff+weak);
    const me=v.players[v.seat],cost=v.legal.callAmount;
    const after=v.players.map(p=>p===me?{...p,stack:p.stack-cost,streetBet:p.streetBet+cost,contribution:p.contribution+cost}:p);
    const price=R.settle(v,after,cost,pots=>{
      let payout=0,amount=0;
      for(const pot of pots){
        const split=E.splitAwards(pot.amount,pot.eligible,v.button,v.players.length).find(a=>a.seat===v.seat);
        amount+=pot.amount;
        payout+=pot.eligible.length===1?pot.amount:win*pot.amount+tie*split.amount;
      }
      return {share:clamp(payout/amount,0,1),error:0};
    },[],1);
    return {probabilities:{bluff,value:1-tie-bluff,tie,weak:win-bluff},win,share:price.result.share,
      potOdds:(cost-price.refund)/price.total,callEV:price.ev,foldEV:0,modelMargin:price.total*mix*Math.abs(target-raw)*.25,
      confidence,exactRange:true,transfer:mix,capped};
  }
  function refine(v,p,d){
    if(v.street!=="river"||d.basis.type==="solver"||d.diagnostic.fallback)return d;
    const g=d.diagnostic;
    const x=classify(v.hole,v.board,{equity:g.share,source:"heuristic-range",confidence:g.readConfidence});
    const diagnostic={...g,version:"v22r2",riverHand:x};
    const change=(row,reason)=>{
      const action={type:row.type};
      const basis={...d.basis,strategyClass:row.strategyClass,reasonCodes:[...row.reasonCodes,reason],uncertainty:row.ev.uncertainty};
      for(const k of ["selectedSize","line","foldEquityEstimate","callEquityEstimate"])delete basis[k];
      return {action,rngState:d.rngState,basis,diagnostic:{...diagnostic,action,selectedEV:row.value,
        callOff:row.type==="call"&&v.legal.callAmount===v.players[v.seat].stack,activeJam:false}};
    };
    if(x.privateContribution.kickerImproved&&(x.boardCategory>=3||g.hand.relative>=.5)){
      diagnostic.plan={...g.plan,missedHeroDraw:false,canPressure:false};
      if(d.basis.strategyClass==="pure-bluff"&&v.legal.check){
        const check=g.candidates.find(r=>r.type==="check");
        if(check)return change(check,"board-kicker");
      }
    }
    const c=v.legal.call&&g.opponents===1&&estimate(v,g,x);
    if(!c)return {...d,diagnostic};
    const call=g.candidates.find(r=>r.type==="call"),fold=g.candidates.find(r=>r.type==="fold");
    if(!call||!fold)return {...d,diagnostic};
    x.showdownValue={equity:c.share,source:"calibrated-heuristic",confidence:c.confidence>=.5?"medium":"low"};
    const updated={...call,value:c.callEV,ev:{...call.ev,total:c.callEV},reasonCodes:[...call.reasonCodes,x.group]};
    const floor=Math.max(0,c.callEV);
    diagnostic.candidates=g.candidates.map(r=>r===call?updated:r.type==="raise"?{...r,edge:r.value-floor}:r);
    Object.assign(diagnostic,{calibration:c,share:c.share,passive:floor});
    // Do not open new raise branches. Keep an accepted raise only while its
    // separately priced EV dominates the recalibrated passive alternative.
    if(d.action.type==="raise"&&g.selectedEV>floor)return {...d,diagnostic};
    const supported=!c.capped||call.value>0;
    const selected=supported&&c.callEV>c.modelMargin||g.hand.unbeatable?updated:fold;
    return change(selected,"calibrated-range");
  }
  // Edge and Node differ by a few ulps in Math.exp. Quantize only the
  // serialized explanation, after ranking and random selection are complete.
  function explain(d){
    const basis={...d.basis};
    for(const k of Object.keys(basis))if(Number.isFinite(basis[k])&&!Number.isInteger(basis[k]))
      basis[k]=Math.round(basis[k]*1e9)/1e9;
    return {...d,basis};
  }
  function adjustRiver(v,p,d){return explain(refine(v,p,d));}
  function record(stats,requested,hit,error){
    if(!stats)return;
    for(const k of ["solverNotRequested","solverAttempted","solverHit","solverRejected","heuristicDefault","heuristicFallback"])stats[k]??=0;
    if(requested)stats.solverAttempted++;else stats.solverNotRequested++;
    if(hit)stats.solverHit++;
    else if(error)stats.heuristicFallback++;
    else {if(requested)stats.solverRejected++;stats.heuristicDefault++;}
  }
  function decide(v,p,seed,opt={}){
    if(v.street!=="river")return explain(r1.decide(v,p,seed,opt));
    let error=false,view=v;
    if(v.riverStudy){
      // R1 catches a matcher exception and returns the same result as a
      // rejected preset. Probe only explicit requests to retain the distinction.
      try{
        (node?require("./river-policy"):BattleRiverPolicy).bundled(v,
          node?require("../strategy/local-model"):PokerLocalRiver,
          node?require("../strategy/local-results"):PokerLocalRiverResults);
      }catch{error=true;view={...v,riverStudy:null};}
    }
    const stats=opt.stats,local=stats?{}:undefined;
    const d=r1.decide(view,p,seed,{...opt,stats:local});
    if(stats)for(const [key,x] of Object.entries(local)){
      if(["solverMisses","heuristicFallbacks","solverHits"].includes(key))continue;
      if(typeof x==="number")stats[key]=(stats[key]||0)+x;
      else for(const [name,n] of Object.entries(x)){stats[key]??={};stats[key][name]=(stats[key][name]||0)+n;}
    }
    record(stats,!!v.riverStudy,d.basis.type==="solver",error||!!d.diagnostic.fallback);
    const a=adjustRiver(view,p,d);
    if(error)return {...a,basis:{...a.basis,reasonCodes:[...a.basis.reasonCodes,"solver-error"]}};
    return a;
  }
  return {...r1,decide,adjustRiver,record,decideWorker:async(...args)=>decide(...args)};
}
if(typeof module!=="undefined"&&module.exports)module.exports=createRiverR2;
