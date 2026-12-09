/* Resolve the public betting line against the project's teaching ranges. */
function createBattlePreflopPolicy() {
  "use strict";
  const charts = typeof module !== "undefined" && module.exports ? require("../preflop/library.js") : PreflopLibrary;
  const ranks = "23456789TJQKA";

  function context(view, library = charts) {
    const {street,seat,players,history,bb,sb,bigBlindSeat,hole} = view;
    const size = players.length;
    const positions = library.positions[size];
    if (street !== "preflop" || !positions || !Number.isInteger(bigBlindSeat) || sb * 2 !== bb ||
        hole.length !== 2 || players.some(p => !(p.startStack > 0))) return null;
    if (!history.some(a => a.type === "sb" && a.amount === sb) ||
        !history.some(a => a.type === "bb" && a.amount === bb)) return null;
    if (players.some((p,i) => i !== seat && !p.folded && Math.min(p.startStack,players[seat].startStack) !== 100 * bb)) return null;

    const previous = history.filter(a => a.street === "preflop" && !["sb","bb","fold"].includes(a.type));
    if (previous.length > 2 || previous.some(a => a.type !== "raise") ||
        (previous.length === 2 && previous[0].seat !== seat)) return null;
    const position = index => positions[(index + size - (bigBlindSeat + 1)) % size];
    const mode = ["open","vsOpen","vsThreeBet"][previous.length];
    const hero = position(seat);
    const opponent = previous.length ? position(previous.at(-1).seat) : undefined;
    // Keep the v10 battle policy: new nine-handed confrontations are study-only.
    if (size === 9 && mode !== "open" && !(mode === "vsOpen" && hero === "BB" && opponent === "SB")) return null;
    const spot = library.getSpot(size,mode,hero,opponent);
    if (!spot || (previous.length && previous[0].streetBet !== Math.round(spot.openTo * bb)) ||
        (previous.length === 2 && previous[1].streetBet !== Math.round(spot.threeBetTo * bb))) return null;

    const [high,low] = hole.slice().sort((a,b) => b-a);
    const a = ranks[high >> 2], b = ranks[low >> 2];
    const hand = a + b + (a === b ? "" : high % 4 === low % 4 ? "s" : "o");
    const advice = library.recommend(spot,hand);
    if (!advice.reachable) return null;
    const fourBetTo = mode === "vsThreeBet" ? spot.raiseTo : undefined;
    const key = [size,"100BB",hero,mode,opponent,spot.openTo,spot.threeBetTo,fourBetTo]
      .filter(x => x !== undefined).join("/");
    return {key,spot,hand,advice,raiseTo:Math.round(spot.raiseTo * bb)};
  }

  function choose(view, {loose=0,aggressive=0} = {}, match=context(view)) {
    if (!match) return null;
    const {spot,advice,key} = match;
    const {legal} = view;
    const actionType = move => move === spot.actions[0] ? "raise" : move;
    const isLegal = type => type === "raise" ? legal.canRaise : legal[type];
    const baseline = actionType(advice.primary);
    if (!isLegal(baseline)) return null;
    const preferences = {raise:loose + aggressive,call:loose,fold:0};
    let type = baseline;
    for (const move of advice.low) {
      const option = actionType(move);
      // A clear role preference can select a listed alternative. The chart only supplies action tiers.
      if (isLegal(option) && preferences[option] > preferences[type] + 0.04) type = option;
    }
    const {version,source} = spot.metadata;
    return {type,basis:{type:"teaching_range",key,version,source,roleAdjusted:type !== baseline}};
  }

  return {context,choose};
}
const BattlePreflopPolicy = createBattlePreflopPolicy();
if (typeof module !== "undefined" && module.exports) module.exports = BattlePreflopPolicy;
