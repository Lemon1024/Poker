/* Read-only strategy library. Training continues to use the six-handed chart directly. */
function createPreflopLibrary() {
  "use strict";
  const chart = typeof module !== "undefined" && module.exports ? require("./ranges.js") : PreflopRanges;
  const {hands, modes} = chart;
  const nine = typeof module !== "undefined" && module.exports ? require("./nine-handed-teaching.js") : NineHandedTeaching;
  const positions = Object.freeze({
    6: chart.positions,
    9: Object.freeze(["UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO", "BTN", "SB", "BB"])
  });
  const nineVersion = "9M-1.0.0";

  // Original position-specific teaching bands: [raise first, raise as an alternative].
  const nineOpenings = Object.freeze({
    UTG: ["77+ AJs+ A5s KQs AQo+", "66 ATs KJs QJs JTs AJo"],
    "UTG+1": ["66+ ATs+ A5s KJs+ QJs AQo+", "55 A9s A4s KTs QTs JTs AJo KQo"],
    "UTG+2": ["55+ A9s+ A5s KTs+ QTs+ JTs AJo+ KQo", "44 A8s A4s K9s J9s T9s 98s ATo"],
    LJ: ["55+ A8s+ A5s A4s KTs+ QTs+ JTs T9s 98s AJo+ KQo", "44 A7s A3s K9s Q9s J9s 87s ATo KJo"],
    HJ: ["44+ A7s+ A5s A4s K9s+ Q9s+ J9s+ T9s 98s 87s ATo+ KJo+", "33 A6s A3s K8s Q8s T8s 76s KTo QJo"],
    CO: ["22+ A2s+ K8s+ Q8s+ J8s+ T8s+ 98s 97s 87s 76s 65s 54s A9o+ KTo+ QTo+ JTo",
      "K7s Q7s J7s T7s 86s 75s 64s A8o K9o Q9o J9o T9o"],
    BTN: ["22+ A2s+ K3s+ Q5s+ J7s+ T7s+ 97s+ 86s+ 75s+ 65s 64s 54s A2o+ K8o+ Q9o+ J9o+ T9o 98o",
      "K2s Q4s J6s T6s 96s 85s 74s 63s 53s 43s K7o Q8o J8o T8o 87o"],
    SB: ["22+ A2s+ K4s+ Q6s+ J7s+ T7s+ 97s+ 86s+ 75s+ 65s 64s 54s A2o+ K9o+ Q9o+ J9o+ T9o",
      "K2s K3s Q5s J6s T6s 96s 85s 74s 63s 53s 43s K7o K8o Q8o J8o T8o 98o 87o"]
  });
  const openingBands = Object.fromEntries(Object.entries(nineOpenings)
    .map(([position, bands]) => [position, bands.map(chart.expand)]));

  function heroOptions(size, mode) {
    if (!positions[size] || !Object.hasOwn(modes, mode)) return [];
    return mode === "vsOpen" ? positions[size].slice(1) : positions[size].slice(0, -1);
  }

  function opponentOptions(size, mode, hero) {
    if (mode === "open" || !heroOptions(size, mode).includes(hero)) return [];
    const index = positions[size].indexOf(hero);
    return mode === "vsOpen" ? positions[size].slice(0, index) : positions[size].slice(index + 1);
  }

  function getSpot(size, mode, hero, opponent) {
    if (!heroOptions(size, mode).includes(hero)) return null;
    if (mode !== "open" && !opponentOptions(size, mode, hero).includes(opponent)) return null;

    size = Number(size);
    const sixHanded = size === 6;
    const reuse = size === 9 && mode === "vsOpen" && hero === "BB" && opponent === "SB";
    let spot;
    if (sixHanded || reuse) {
      spot = chart.getSpot(mode, hero, opponent);
    } else if (mode === "open") {
      const openTo = hero === "SB" ? 3 : 2.5;
      spot = {mode, hero, actions: modes.open, openTo, raiseTo: openTo};
    } else {
      spot = nine.resolve(mode,hero,opponent,positions[9]);
    }

    const metadata = Object.freeze({
      type: "teaching",
      version: sixHanded ? chart.version : spot.source ? nine.version : nineVersion,
      source: sixHanded ? "项目原创六人翻前教学表" : reuse
        ? "教学复用：六人 1.0.0 的 BB 对 SB" : spot.source || "项目原创九人位置开池教学表",
      license: "项目自有教学内容，随本应用分发",
      effectiveStack: "100 BB",
      forcedBets: "0.5 / 1 BB · 无前注 · 无 straddle",
      rake: "抽水未建模",
      limitations: sixHanded ? "固定尺度；小盲无人入池时仅考虑加注或弃牌。"
        : spot.source ? "单一对手、无跟注者；此前弃牌的条件牌张分布未建模。原创教学，未经专业 solver 验证。"
        : reuse ? "九人此前弃牌的条件牌张分布未建模。"
          : "固定尺度；小盲无人入池时仅考虑加注或弃牌。此前弃牌的条件牌张分布未建模。"
    });
    return Object.freeze({...spot, size, training: sixHanded, metadata});
  }

  function recommend(spot, hand) {
    if (spot.size === 6 || (spot.mode === "vsOpen" && spot.hero === "BB" && spot.opponent === "SB"))
      return chart.recommend(spot, hand);
    if (!hands.includes(hand)) throw Error("请选择有效的起手牌。");
    if (spot.mode !== "open") return nine.recommend(spot,hand,openingBands);
    const [first, alternative] = openingBands[spot.hero];
    if (first.has(hand)) return {reachable: true, primary: "raise", low: [], tiers: {raise: "high", fold: "avoid"}};
    const low = alternative.has(hand);
    return {reachable: true, primary: "fold", low: low ? ["raise"] : [],
      tiers: {raise: low ? "low" : "avoid", fold: "high"}};
  }

  function combinations(hand) {
    return hand.length === 2 ? 6 : hand.endsWith("s") ? 4 : 12;
  }

  function coverage(spot, recommendations = hands.map(hand => recommend(spot, hand))) {
    const counts = Object.fromEntries(spot.actions.map(action => [action, 0]));
    let total = 0;
    for (const [index, result] of recommendations.entries()) {
      if (!result.reachable) continue;
      const weight = combinations(hands[index]);
      counts[result.primary] += weight;
      total += weight;
    }
    return {counts, total};
  }

  return Object.freeze({positions, heroOptions, opponentOptions, getSpot, recommend, combinations, coverage});
}
const PreflopLibrary = createPreflopLibrary();
if (typeof module !== "undefined" && module.exports) module.exports = PreflopLibrary;
