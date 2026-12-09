// The same switch selects the main thread, offline Blob Worker and Node session.
const BattleValueEnabled=(()=>{
  const released=true;
  const key=typeof location==="undefined"?null:new URLSearchParams(location.search).get("aiQuality");
  if(key==="stable"||key==="v2")return false;
  return key==="v21"||released;
})();
if(typeof module!=="undefined"&&module.exports){
  const stable=require("./stable-bots");
  module.exports=BattleValueEnabled?require("./value-bots")(stable):stable;
}else if(BattleValueEnabled){
  Object.assign(BattleBots,createBattleValueBots(createBattleStableBots()));
}
