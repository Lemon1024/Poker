// Also loaded in the staged browser build after the frozen R1 scripts.
function selectRiverVersion(key){
  const node=typeof module!=="undefined"&&module.exports;
  const version=["stable","v2","v21","v22","v22r2"].includes(key)?key:"v21";
  const reason=key&&key!==version?"unknown-quality":null;
  const r2=version==="v22r2";
  if(!node){
    if(r2){
      const evaluator=createBattleEvaluator({...BattleBots},createBattleBots().distribution);
      Object.assign(BattleBots,createRiverR2(evaluator));
      Object.assign(BattleOpponents,createRiverObserverR2({...BattleOpponents}));
    }
    return {version,reason,r2};
  }
  const value=require("./value-release"),observer=require("./opponent-model");
  const bots=version==="stable"?require("./stable-bots"):version==="v2"?require("./bots"):
    version==="v21"?value:require("./strategy-evaluator")(value);
  return {version,reason,r2,bots:r2?require("./river-r2")(bots):bots,
    model:r2?require("./river-observer-r2")(observer):observer};
}
if(typeof module!=="undefined"&&module.exports)module.exports=selectRiverVersion;
else globalThis.BattleQuality=selectRiverVersion(new URLSearchParams(location.search).get("aiQuality"));
