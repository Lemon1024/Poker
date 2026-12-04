const BattleAppearance = (() => {
  "use strict";

  const names = ["石榴","云杉","远帆","新月","浅川","琥珀","冬青","青竹","北辰","流萤","岩舟","星河"];
  function portrait(id,name) {
    return Object.freeze({id,name,src:"assets/avatars/"+id+".webp"});
  }
  const hero = portrait("hero","玩家");
  const avatars = Object.freeze(names.map((name,index)=>portrait("avatar-"+String(index+1).padStart(2,"0"),name)));

  function forSession(id,size) {
    let seed = 2166136261;
    for (const char of String(id)) seed = Math.imul(seed^char.codePointAt(0),16777619)>>>0;
    const order = avatars.slice();
    for (let index=order.length-1;index>0;index--) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      const pick = Math.floor(seed/4294967296*(index+1));
      [order[index],order[pick]] = [order[pick],order[index]];
    }
    return [hero,...order.slice(0,size-1)];
  }

  return {avatars,hero,forSession};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BattleAppearance;
