// A single flop decision may change. All other streets, including river lookup, stay with the incumbent.
function createBattleValueBots(base,variant){
  "use strict";
  variant??="combined";
  const texture=typeof module!=="undefined"&&module.exports?require("./board-texture"):BattleTexture;
  const switches=["passive","multi","pressure","reraise"];
  if(variant!=="combined"&&!switches.includes(variant))throw Error("Unknown value variant");
  const enabled=k=>variant==="combined"||k===variant;
  function made(v,g){
    return (v.hole[0]>>2)===(v.hole[1]>>2)||v.hole.some(x=>v.board.some(y=>(y>>2)===(x>>2)))||g.hand?.category>=4;
  }
  function adjust(v,profile,d){
    const g=d.diagnostic,L=v.legal;
    if(v.street!=="flop"||g.fallback||g.locked.length||g.terminal||!Number.isFinite(g.share))return d;
    const pair=made(v,g);
    if(g.raises>=2&&enabled("reraise")&&pair&&d.action.type==="call"&&L.call&&!g.hand.unbeatable){
      // Condition only on the player who actually raised back. Preserve strong draws and traps.
      const last=g.pressure.find(p=>p.seat===g.aggressor);
      if(!last||g.hand.category>=3||g.hand.relative>=.96||g.hand.draw>=.115)return d;
      const retention=Math.min(1,.54+Math.max(0,last.raiseShift)*2+(g.hand.relative>=.9?.16:0));
      const conditional=g.share*g.realized*retention;
      if(conditional>=g.price+g.standardError*.5)return d;
      const action={type:"fold"};
      return {action,rngState:d.rngState,basis:{...d.basis,type:"heuristic",strategyClass:"fold",reasonCodes:["flop-reraise"]},
        diagnostic:{...g,action,conditional,change:"reraise",callOff:false,activeJam:false,
          candidates:g.candidates.map(x=>x.type==="call"?{...x,rejected:"flop reraise range"}:x)}};
    }
    if(d.action.type!=="check"||!L.check||!L.canRaise||g.raises)return d;
    const hu=g.opponents===1,change=pair?(hu?"passive":"multi"):"pressure";
    if(!enabled(change)||!pair&&(!g.preflopRaiser||g.station||g.opponents>2))return d;
    const stack=v.players[v.seat].stack,pot=g.eligiblePot;
    const row=g.candidates.filter(x=>x.type==="raise"&&!x.jam&&Number.isFinite(x.value)&&
      x.risk<=pot*.8&&x.risk<=stack*.6&&x.raiseTo>=L.minRaiseTo&&x.raiseTo<L.maxRaiseTo)
      .sort((x,y)=>Math.abs(x.risk/pot-.6)-Math.abs(y.risk/pot-.6))[0];
    if(!row||row.error>.085)return d;
    const short=stack<=40*v.bb;
    const check=g.share*g.realized*g.projectedPot;
    // B prices one paid branch. Require a stronger paid hand as more opponents can overcall.
    const paid=row.weakerCalls/Math.max(.001,row.call);
    let strategyClass;
    if(pair){
      if(!hu&&(row.calledShare<.30||row.value<=check||
          (g.opponents>2&&g.hand.strength<.64&&row.calledShare<.46)))return d;
      strategyClass=paid>=.4?(row.calledShare>=.58?"value":"thin-value"):"protection";
    }else{
      const t=texture.analyze(v.board,v.hole,g.opponents);
      if(t.danger||row.risk>stack*.48||row.reraise>.20)return d;
      if(t.draw.effectiveOutsEstimate>=3)strategyClass="semi-bluff";
      else if(t.draw.overcards&&t.high<12&&(t.draw.backdoorFlush||t.draw.backdoorStraight||t.draw.overcards===2))
        strategyClass="pure-bluff";
      else return d;
    }
    // Shrink the observed heads-up c-bet response toward B's prior, never overriding sufficient public reads.
    const weight=g.preflopRaiser&&!g.station&&g.readConfidence==="low"?.45:0;
    const fold=Math.min(1-row.reraise,row.fold+weight*Math.max(0,.76**g.opponents-row.fold));
    const call=1-row.reraise-fold;
    const net=row.netRisk,realize=pair?1:.82;
    const value=fold*pot+call*(row.calledShare*realize*(pot+2*net)-net)-row.reraise*net;
    // A check rarely realizes a full free showdown out of position, especially at low SPR.
    const passive=check*(hu&&pair?(short?.76:.82):1);
    const edge=value-passive;
    if(!(edge>0&&value>0)||!pair&&(fold<.30||edge<.03*pot))return d;
    const style=({careful:-.14,caller:-.12,tag:.04,lag:.1,maniac:.16})[profile.role]||0;
    const frequency=Math.min(.98,(pair?.80:.54)+style+.12*profile.ability+(short&&pair?.06:0));
    if(d.rngState/4294967296>=frequency)return d;
    const line=g.preflopRaiser?"cbet":"lead",action={type:"raise",raiseTo:row.raiseTo};
    const selected={...row,fold,call,value,edge,passive,strategyClass,line,rejected:null,weakerCalls:paid*call};
    return {action,rngState:d.rngState,basis:{...d.basis,strategyClass,line,reasonCodes:[strategyClass,"flop-"+change],
        selectedSize:row.raiseTo,foldEquityEstimate:fold,callEquityEstimate:row.calledShare,uncertainty:row.error},
      diagnostic:{...g,action,change,activeJam:false,callOff:false,candidates:g.candidates.map(x=>x===row?selected:x)}};
  }
  return {...base,made,adjust,
    decide:(v,p,seed,opt)=>adjust(v,p,base.decide(v,p,seed,opt)),
    decideWorker:async(v,p,seed,opt)=>adjust(v,p,await base.decideWorker(v,p,seed,opt))};
}
if(typeof module!=="undefined"&&module.exports)module.exports=createBattleValueBots;
