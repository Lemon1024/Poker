/* Independent V24-C1 only. Never imported by application code. */
function createC1(base,lab){
  function eligible(v,d){
    return v.seat===0&&v.street!=="preflop"&&v.legal.check&&d.action.type==="raise"&&
      !v.players.some(x=>!x.folded&&!x.stack);
  }
  function evaluate(v,p,rng,d){
    const diag=lab.diagnose(v,p,rng,{decision:d,version:"v24-c1"});
    const bet=diag.actionCandidates.find(x=>x.raiseTo===d.action.raiseTo);
    const check=diag.actionCandidates.find(x=>x.action==="check");
    if(!bet||!check)throw Error("missing EV");
    return {bet,check,veto:bet.ev-bet.uncertainty<check.ev};
  }
  function decide(v,p,rng){
    const d=base.decide(v,p,rng);
    if(!eligible(v,d)||!evaluate(v,p,rng,d).veto)return d;
    return {action:{type:"check"},rngState:d.rngState,basis:{strategyClass:"check",reasonCodes:["v24-c1"]}};
  }
  return {decide,eligible,evaluate};
}
if(typeof module==="object")module.exports=createC1(require("../../battle/value-release"),require("./range-lab"));
