/* Original qualitative teaching bands. No solver values or sampling. */
function createNineHandedTeaching() {
  "use strict";
  const chart = typeof module !== "undefined" && module.exports ? require("./ranges.js") : PreflopRanges;
  const version = "9M-2.0.0";
  // Key = opener/3-bettor. Columns in both directions = raise, call, optional raise, optional call.
  // Early opens are narrower than six-max UTG. The later the defender, the fewer players
  // can squeeze. SB plays raise/fold; BB closes the action at a discount.
  const defense = {
    "UTG/UTG+1":["KK+","JJ QQ AKs","QQ AKs","TT AQs AKo"],
    "UTG/UTG+2":["KK+ AKs","TT JJ QQ","QQ AKo","99 AQs AKo"],
    "UTG/LJ":["KK+ AKs","TT JJ QQ AKo","QQ A5s","99 AQs"],
    "UTG/HJ":["QQ+ AKs","TT JJ AQs AKo","AKo A5s","99 KQs"],
    "UTG/CO":["QQ+ AKs AKo","99 TT JJ AQs","JJ A5s","88 AJs KQs"],
    "UTG/BTN":["QQ+ AKs AKo","88+ AQs KQs","JJ A5s","66 77 AJs QJs JTs"],
    "UTG/SB":["QQ+ AKs","","JJ AQs AKo A5s",""],
    "UTG/BB":["QQ+ AKs AKo","22+ A7s+ A5s A4s KTs+ QTs+ JTs T9s 98s AQo","JJ A5s","A2s A3s A6s K9s Q9s J9s 87s 76s KQo"],
    "UTG+1/UTG+2":["KK+ AKs","TT JJ QQ AQs","QQ AKo","99 AKo KQs"],
    "UTG+1/LJ":["QQ+ AKs","TT JJ AQs AKo","AKo A5s","99 KQs AJs"],
    "UTG+1/HJ":["QQ+ AKs AKo","99 TT JJ AQs","JJ A5s","88 AJs KQs"],
    "UTG+1/CO":["QQ+ AKs AKo","99 TT JJ AQs KQs","JJ A5s","77 88 AJs QJs JTs"],
    "UTG+1/BTN":["QQ+ AKs AKo","77+ AJs AQs KQs QJs","JJ A5s A4s","55 66 ATs KJs JTs T9s AQo"],
    "UTG+1/SB":["QQ+ AKs AKo","","JJ AQs A5s KQs",""],
    "UTG+1/BB":["QQ+ AKs AKo","22+ A2s+ KTs+ QTs+ J9s+ T9s 98s 87s 76s AQo KQo","JJ A5s","K9s Q9s T8s 97s 86s 65s AJo"],
    "UTG+2/LJ":["QQ+ AKs AKo","99 TT JJ AQs","JJ A5s","88 AJs KQs"],
    "UTG+2/HJ":["QQ+ AKs AKo","99 TT JJ AQs KQs","JJ A5s","88 AJs QJs JTs"],
    "UTG+2/CO":["QQ+ AKs AKo","88+ AJs AQs KQs","JJ A5s","77 ATs QJs JTs AQo"],
    "UTG+2/BTN":["QQ+ AKs AKo","77+ ATs+ KQs QJs JTs","JJ A5s A4s","55 66 A9s KJs QTs T9s 98s AQo"],
    "UTG+2/SB":["QQ+ AKs AKo","","TT JJ AQs A5s KQs",""],
    "UTG+2/BB":["QQ+ AKs AKo","22+ A2s+ K9s+ Q9s+ J9s+ T9s 98s 87s 76s 65s AQo AJo KQo","JJ A5s A4s","K8s Q8s J8s T8s 97s 86s 75s 54s ATo KJo"]
  };
  const response = {
    "UTG/UTG+1":["KK+","QQ AKs","AKs","JJ AQs AKo"],
    "UTG/UTG+2":["KK+","QQ AKs AKo","AKs","JJ AQs"],
    "UTG/LJ":["KK+","JJ QQ AKs AKo","AKs","TT AQs"],
    "UTG/HJ":["KK+","JJ QQ AKs AKo AQs","AKs A5s","TT"],
    "UTG/CO":["KK+","JJ QQ AKs AKo AQs","QQ AKs A5s","TT KQs"],
    "UTG/BTN":["KK+","TT JJ QQ AKs AKo AQs","QQ AKs AKo A5s","99 AJs KQs"],
    "UTG/SB":["KK+ AKs","JJ QQ AQs AKo","QQ A5s","99 TT KQs AJs"],
    "UTG/BB":["KK+ AKs","TT JJ QQ AQs AKo","QQ A5s","88 99 KQs AJs QJs"],
    "UTG+1/UTG+2":["KK+","JJ QQ AKs AKo","AKs","TT AQs KQs"],
    "UTG+1/LJ":["KK+","JJ QQ AQs AKs AKo","QQ AKs","TT KQs"],
    "UTG+1/HJ":["KK+","JJ QQ AQs AKs AKo","QQ AKs A5s","99 TT KQs"],
    "UTG+1/CO":["KK+","JJ QQ AQs AKs AKo","QQ AKs AKo A5s","99 TT KQs AJs"],
    "UTG+1/BTN":["KK+","TT JJ QQ AQs AKs AKo KQs","QQ AKs AKo A5s","88 99 AJs QJs"],
    "UTG+1/SB":["QQ+ AKs","TT JJ AQs AKo","AKo A5s","88 99 KQs AJs QJs"],
    "UTG+1/BB":["QQ+ AKs","TT JJ AQs AKo KQs","AKo A5s","77 88 99 AJs QJs JTs"],
    "UTG+2/LJ":["KK+","JJ QQ AQs AKs AKo","QQ AKs A5s","99 TT KQs"],
    "UTG+2/HJ":["KK+","JJ QQ AQs AKs AKo","QQ AKs AKo A5s","99 TT KQs AJs"],
    "UTG+2/CO":["KK+","JJ QQ AQs AKs AKo KQs","QQ AKs AKo A5s","99 TT AJs QJs"],
    "UTG+2/BTN":["KK+","TT JJ QQ AJs+ KQs AKo","QQ AKs AKo A5s","88 99 ATs QJs AQo"],
    "UTG+2/SB":["QQ+ AKs","TT JJ AJs AQs AKo KQs","AKo A5s","77 88 99 ATs QJs JTs"],
    "UTG+2/BB":["QQ+ AKs","TT JJ AJs AQs AKo KQs QJs","AKo A5s","77 88 99 ATs JTs T9s AQo"]
  };
  for (const table of [defense,response]) {
    for (const key of Object.keys(table)) table[key] = table[key].map(chart.expand);
  }
  function resolve(mode,hero,opponent,seats) {
    const [opener,raiser] = mode === "vsOpen" ? [opponent,hero] : [hero,opponent];
    const post = seats.slice(-2).concat(seats.slice(0,-2));
    const raiserIP = post.indexOf(raiser) > post.indexOf(opener);
    const openTo = opener === "SB" ? 3 : 2.5;
    const threeBetTo = openTo * (raiserIP ? 3 : 4);
    const raiseTo = mode === "vsOpen" ? threeBetTo : Math.round(threeBetTo*(raiserIP ? 250 : 220))/100;
    const key = opener + "/" + raiser;
    const source = defense[key] ? "项目原创九人早位分档 · "+key+"，按开池范围、后位人数及盲注调整"
      : "教学复用六人 1.0.0 "+(opener==="LJ"?"UTG":opener)+"/"+raiser+"，剩余位置相同，按九人开池过滤回应";
    return {mode,hero,opponent,actions:chart.modes[mode],openTo,threeBetTo,raiseTo,
      inPosition:mode === "vsOpen" ? raiserIP : !raiserIP, source};
  }

  function recommend(spot,hand,openingBands) {
    const {hero,opponent,mode,actions} = spot;
    const defending = mode === "vsOpen";
    if (!defending && !openingBands[hero].some(range => range.has(hand))) return {reachable:false};
    const key = defending ? opponent+"/"+hero : hero+"/"+opponent;
    const bands = (defending ? defense : response)[key];
    if (!bands) {
      // After three folds LJ has the same remaining seats as six-max UTG.
      const equivalent = seat => seat === "LJ" ? "UTG" : seat;
      const result = chart.recommend({...spot,hero:equivalent(hero),opponent:equivalent(opponent)},hand);
      if (result.reachable) return result;
      // LJ-only open edges A3s, Q9s and KJo are too thin to continue vs a 3-bet.
      return {reachable:true,primary:"fold",low:[],tiers:{fourBet:"avoid",call:"avoid",fold:"high"}};
    }
    const [raise,call,optionalRaise,optionalCall] = bands;
    const primary = raise.has(hand) ? actions[0] : call.has(hand) ? "call" : "fold";
    const low = [];
    if (optionalRaise.has(hand) && primary !== actions[0]) low.push(actions[0]);
    if (optionalCall.has(hand) && primary !== "call") low.push("call");
    return {reachable:true,primary,low,tiers:Object.fromEntries(actions.map(a=>
      [a,a===primary?"high":low.includes(a)?"low":"avoid"]))};
  }
  return Object.freeze({version,resolve,recommend});
}
const NineHandedTeaching = createNineHandedTeaching();
if (typeof module !== "undefined" && module.exports) module.exports = NineHandedTeaching;
