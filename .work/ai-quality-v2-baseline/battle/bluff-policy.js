/* Conditional pressure, using public action order and a separate paid branch. */
function createBattleBluff() {
  "use strict";
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const mix={standard:.34,tag:.29,lag:.56,careful:.14,caller:.07,maniac:.66};
  function line(c) {
    const {street,aggressors:a,checks,seat}=c;
    if (c.raises) return checks[street]?.includes(seat)&&c.aggressor!==seat?"check-raise":"raise";
    if (street==="flop") return c.preflopRaiser?"cbet":"lead";
    if (street==="turn" && a.flop===seat) return "turn-barrel";
    if (street==="river" && a.turn===seat) return a.flop===seat?"triple-barrel":"river-barrel";
    const prev=street==="river"?"turn":"flop";
    if (a[prev]==null && checks[prev]?.includes(seat) && checks[prev].length>=2) {
      if (c.preflopRaiser) return "delayed-cbet";
      if (checks[prev].includes(a.preflop)) return "probe";
    }
    return "lead";
  }
  function plan(c,hand,e) {
    const t=c.texture,story=line(c),river=c.street==="river";
    if(!hand || c.locked.length || c.spr<.8 || c.opponents>2 || c.raises>1 ||
      c.pressure.some(p=>p.intensity>2.6) || t.danger || t.blockers.folds>.5 || c.station) return null;
    const draw=!river && t.draw.cleanOuts>=3 && hand.category<=1;
    if (!draw && (hand.strength>.36 || e>.34 || c.opponents>1)) return null;
    if (draw && c.opponents>1 && t.draw.cleanOuts<8) return null;
    const advantage=c.rangeAdvantage>.2 || t.blockers.strong>.4;
    if (c.raises && (story!=="check-raise" || c.price>.3 || !advantage ||
      (!draw && t.blockers.strong<.5) || c.opponents!==1)) return null;
    if (!draw && (story==="lead" || (!advantage && !t.scare && story!=="probe"))) return null;
    if (story.includes("barrel") && !draw && !t.scare && t.blockers.strong<.5) return null;
    if (t.completion && !t.blockers.strong && !draw) return null;
    if (t.paired && !draw && !advantage) return null;
    return {strategyClass:draw?"semi-bluff":"pure-bluff",line:story,
      continueOn:river?[]:["clean-out","favorable-overcard","nut-blocker"],
      stopOn:["strong-response","bad-runout","low-fold-equity"]};
  }
  function frequency(profile,c,edge) {
    return clamp(mix[profile.role]*(.72+.28*profile.ability)*(.8+.3*c.postPosition)*
      (1+Math.min(.4,edge/c.eligiblePot)+.15*(c.texture.draw?.backdoorFlush||c.texture.draw?.backdoorStraight?1:0)),.025,.85);
  }
  function response(c,fraction,canWin,ability) {
    const t=c.texture,pre=c.street==="preflop";
    const base=pre?.32:{flop:.34,turn:.37,river:.4}[c.street];
    const board=pre?0:ability*(.08*c.rangeAdvantage+.06*c.nutAdvantage+(t.scare?.13:0)-.1*t.blockers.folds);
    let fold=1,noRaise=1;
    const branches=[];
    for(const p of c.pressure) {
      const locked=p.behind<=Math.max(0,c.currentBet-p.streetBet);
      const f=locked?0:clamp(base+board+.17*Math.min(1.3,fraction)+.05*c.postPosition-
        .055*p.intensity-.09*c.raises+(p.foldShift||0),.03,pre?.9:.84);
      const r=locked?0:clamp(.045+.024*p.intensity+(p.raiseShift||0)-.018*fraction,.01,(1-f)*.65);
      branches.push({seat:p.seat,fold:f,call:1-f-r,raise:r});
      fold*=f;noRaise*=1-r;
    }
    // A shared board and a better price for overcallers reduce the chance everyone folds.
    fold=canWin?fold/(1+.14*(branches.length-1)):0;
    const reraise=Math.min(1-fold,1-noRaise);
    return {fold,call:1-fold-reraise,reraise,branches};
  }
  function steal(v,c,match,strength) {
    if (!["BTN","CO","SB"].includes(c.positionName) || c.effectiveBB<18 || !v.legal.canRaise ||
        c.raises || c.callers || c.locked.length || v.history.some(a=>!["sb","bb","fold"].includes(a.type)) ||
        !v.history.some(a=>a.type==="bb") || !v.history.some(a=>a.type==="sb")) return false;
    if (match && match.advice.tiers.raise==="avoid") return false;
    return strength>=.36 && strength<.67;
  }
  return {plan,line,frequency,response,steal};
}
const BattleBluff=createBattleBluff();
if(typeof module!=="undefined" && module.exports) module.exports=BattleBluff;
