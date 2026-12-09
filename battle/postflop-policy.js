// Strategy eligibility and mixing only. Every price comes from the evaluator.
function createPostflopPolicy(){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const T=node?require("./board-texture"):BattleTexture;
  const B=node?require("./bluff-policy"):BattleBluff;
  const score=(node?require("../web/equity"):createPokerEngine)().score;
  const texture=(v,g)=>T.analyze(v.board,v.hole,g.opponents);
  function riverPlan(v,c,lineName,made,stack){
    const t=c.texture,shared=score([],v.board)===score(v.hole,v.board);
    const bluffCatch=!!c.legal.call&&c.opponents===1&&made&&!shared&&c.hand.category<=2;
    const aggressive=c.reads?.[c.aggressor]?.aggression;
    // Public aggression is a proxy, not a revealed bluff percentage.
    const evidence=aggressive?.samples>=8&&Number.isFinite(aggressive.mean)?
      Math.min(1,aggressive.samples/32)*c.roomAbility*(aggressive.mean-.33):0;
    // A river raise over a bet is much more selective than a first bet.
    // Aggression is a noisy proxy. Only sustained evidence should move the prior far.
    const bluffWeight=Math.max(.008,.075+evidence*.95+.055*t.blockers.strong-.08*t.blockers.folds-
      (c.aggressors.turn===c.aggressor?.025:0)-.11*c.price)*(c.raises>=2?.24:1);
    const credible=lineName.includes("barrel")||lineName==="delayed-cbet";
    const blocker=t.blockers.strong>=.45&&t.blockers.folds<.5;
    const polar=!!(c.opponents===1&&!c.raises&&!c.locked.length&&c.spr>1.5&&credible&&
      (c.hand.uniqueBest||blocker&&c.nutAdvantage>0));
    const canPressure=polar&&blocker&&!c.station&&!made&&!shared&&c.share<.4&&
      c.pressure.every(p=>p.foldShift>-.1&&p.intensity<2.7);
    return {made:made&&!shared,lineName,semi:false,canPressure,preferred:.5,stack,polar,shared,
      catch:bluffCatch,plan:{line:lineName,blocker,bluffWeight,canPressure,shared,
        missedHeroDraw:T.analyze(v.board.slice(0,4),v.hole).draw.outs>0&&!made}};
  }
  function bettingRange(v,c,range,own){
    const board=v.board.slice(0,4);
    let missed=0,valueMass=0,bluffMass=0,weakerValueMass=0,tieMass=0;
    const rows=range.map(r=>{
      const value=r.value??score(r.hand,v.board);
      if(value>own){valueMass+=r.weight;return r;}
      const category=Math.floor(value/67108864);
      const twoPair=category===2&&!c.texture.paired;
      const thinLikelihood=(twoPair?.25:.06)*(c.raises>=2?.2:1);
      if(value===own){
        const weight=r.weight*thinLikelihood;
        tieMass+=weight;
        return {...r,weight};
      }
      const busted=category<=1&&T.analyze(board,r.hand).draw.outs>0;
      if(busted)missed++;
      // A shared board pair does not make a weak private pair a value bet.
      // Missed draws with showdown value bluff less often than missed air.
      const likelihood=twoPair?thinLikelihood:c.plan.bluffWeight*(busted?(category===0?3:1.2):.55);
      const weight=r.weight*likelihood;
      if(twoPair)weakerValueMass+=weight;else bluffMass+=weight;
      return {...r,weight};
    });
    return {rows,missed,valueMass,bluffMass,weakerValueMass,tieMass};
  }
  function plan(v,c){
    const t=c.texture,hand=c.hand,lineName=B.line(c);
    const made=(v.hole[0]>>2)===(v.hole[1]>>2)||v.hole.some(x=>v.board.some(y=>(x>>2)===(y>>2)))||hand.category>=4;
    const semi=t.draw.effectiveOutsEstimate>=3&&hand.category<=1;
    const stack=v.players[v.seat].stack;
    if(c.street==="river")return riverPlan(v,c,lineName,made,stack);
    if(c.street==="turn"){
      const favorable=t.scare&&!t.completion&&(c.rangeAdvantage>.12||t.blockers.strong>.4||semi);
      const resistant=c.station||c.pressure.some(p=>p.foldShift<-.12||p.intensity>2.45)||
        v.history.filter(a=>a.street==="flop"&&a.type==="raise").length>1;
      const credible=lineName==="turn-barrel"||lineName==="delayed-cbet"||
        lineName==="probe"&&c.postPosition<.5&&c.checks.flop.includes(c.aggressors.preflop);
      const strongDraw=semi&&t.draw.effectiveOutsEstimate>=7;
      const canPressure=credible&&!resistant&&!c.raises&&!c.locked.length&&c.opponents<=2&&
        !t.danger&&!t.paired&&(!t.completion||t.blockers.nutFlush)&&c.spr>=1.5&&
        (favorable||strongDraw&&c.postPosition>.5||t.blockers.strong>.55)&&
        (semi||!made&&c.opponents===1&&c.share<.32&&c.nutAdvantage>-.15);
      // Equal turn/river fractions would exhaust the effective stack.
      const preferred=Math.max(.33,Math.min(.75,(Math.sqrt(1+2*c.spr)-1)/2));
      return {made,lineName,semi,canPressure,preferred,stack,polar:false,
        plan:{line:lineName,canPressure,strongDraw,favorable,resistant,preferred}};
    }
    const prior=B.plan(c,hand,c.share);
    const backdoor=t.draw.overcards&&(t.draw.backdoorFlush||t.draw.backdoorStraight||t.draw.overcards===2);
    const pressure=!c.locked.length&&!c.station&&!t.danger&&c.opponents<=2&&!c.raises&&c.preflopRaiser;
    return {made,lineName,semi,canPressure:!!prior||pressure&&(semi||backdoor),preferred:.6,polar:false,
      plan:{line:lineName,semi,backdoor:!!backdoor},stack};
  }
  function classify(c,r){
    if(c.street==="river"&&c.made){
      if(c.postPosition===0&&!c.raises&&r.risk<=c.pot*.36&&r.weaker>.50&&r.weaker<.65)return "block-bet";
      return r.weaker>.66?"value":"thin-value";
    }
    if(c.made&&r.weaker>=.40&&r.equity>=.48)return r.equity>=.58?"value":"thin-value";
    if(c.semi)return "semi-bluff";
    return c.made?"protection":"pure-bluff";
  }
  function callRealization(c,prior,d){
    if(!c.legal.call||c.street==="river"||c.terminal||c.raises!==1||c.price>.30||
      c.spr<1||c.locked.length||d.action.type!=="call")return prior;
    // Preserve viable draw defenses near the price boundary, without
    // crediting speculative future chips or increasing equity above showdown.
    const draw=c.hand.draw>=.10||c.texture.draw.effectiveOutsEstimate>=5;
    const live=c.texture.draw.overcards>0||c.made&&c.opponents===1;
    return Math.min(1,prior+(draw?.12:live?.06:0));
  }
  function continueCall(c,row,d){
    if(c.hand.unbeatable)return true;
    if(c.catch)return row.value>row.ev.uncertainty*.5;
    if(c.raises>=2&&c.made&&c.hand.category<3&&c.hand.draw<.115&&d.action.type==="fold")return false;
    return row.value>=0;
  }
  function reject(c,row,d){
    const {edge,ev,fraction,jam,risk,response:r,calledShare:q,strategyClass:k}=row;
    if(jam&&(k!=="value"||q<.65||fraction>1.2))return "jam-risk";
    if(fraction>1.01&&!c.polar)return "unsupported-size";
    if(c.street==="river"){
      if(c.shared)return "shared-board";
      if(k==="pure-bluff"&&r.fold<=row.breakEven+.03)return "fold-price";
      if(k!=="pure-bluff"&&(row.weakerCalls<=.5||edge<=ev.uncertainty*.3))return "no-weaker-payment";
      if(k!=="value"&&k!=="pure-bluff"&&fraction>.67)return "thin-risk";
    }
    if(k.endsWith("bluff")){
      if(!c.canPressure||jam||risk>c.stack*.52||r.fold<.25||r.raise>.2)return "pressure-risk";
      if(c.street==="turn"&&(r.fold<.34||ev.uncertainty>.12*c.eligiblePot||
        k==="pure-bluff"&&r.fold<row.breakEven))return "stop-barrel";
      if(edge<=Math.max(.02*c.eligiblePot,ev.uncertainty*.65)||row.value<=0)return "uncertain-edge";
    }else{
      const proven=c.street==="flop"&&d.action.raiseTo===row.raiseTo&&c.made&&!jam&&!c.raises;
      if(k==="protection"&&(c.raises||fraction>.8||q<.30||c.opponents>2&&q<.46&&!proven))return "no-protection";
      const tolerance=proven?Math.min(.06*c.eligiblePot,ev.uncertainty):0;
      if(!r.call||edge< -tolerance||row.value<=0)return "insufficient-payment";
      if(c.raises&&q<.62)return "raise-range";
    }
    return null;
  }
  function frequency(c,row,p,d){
    if(row.strategyClass.endsWith("bluff"))return B.frequency(p,c,row.edge);
    if(d.action.type==="raise"||c.hand.unbeatable||row.calledShare>.8)return 1;
    const style=({careful:-.14,caller:-.12,tag:.04,lag:.10,maniac:.16})[p.role]||0;
    return Math.min(.98,.6+style+.12*p.ability+row.edge/c.eligiblePot-(row.confidence==="low"?.08:0));
  }
  return {texture,plan,classify,callRealization,continueCall,reject,frequency,bettingRange};
}
if(typeof module!=="undefined"&&module.exports)module.exports=createPostflopPolicy;
