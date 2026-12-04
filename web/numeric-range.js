/* Numeric ranges use the chart's hand labels and + grammar, independently of its teaching tiers. */
const NumericRange = (() => {
  const chart = typeof module !== "undefined" && module.exports ? require("../preflop/ranges.js") : PreflopRanges;
  const classes = chart.hands;
  const key = cards => cards.slice().sort().join(" ");
  const combos = new Map(classes.map(hand => {
    const rows = [];
    for (const a of "cdhs") for (const b of "cdhs") {
      if (hand.length === 2 ? a >= b : (hand[2] === "s") !== (a === b)) continue;
      rows.push([hand[0]+a,hand[1]+b]);
    }
    return [hand,rows];
  }));

  function weight(value) {
    const n = Number(value);
    if (!String(value).trim() || !Number.isFinite(n) || n < 0 || n > 1)
      throw Error("相对权重须在 0 与 1 之间。");
    return n;
  }

  function fromRows(rows) {
    const map = new Map();
    for (const row of rows) {
      if (row.cards.length !== 2 || row.cards.some(card => !/^[2-9TJQKA][cdhs]$/.test(card)) ||
          row.cards[0] === row.cards[1]) throw Error("具体组合需要两张不同的牌。");
      const id = key(row.cards);
      if (map.has(id)) throw Error("组合重复："+id);
      map.set(id,weight(row.weight));
    }
    return map;
  }

  function parse(text) {
    const groups = new Map(), specific = new Map();
    for (const token of text.trim().split(/[\s,，]+/).filter(Boolean)) {
      const parts = token.split("@");
      if (parts.length > 2) throw Error("表达式格式有误："+token);
      const [term, value = "1"] = parts, w = weight(value);
      if (/^(?:[2-9TJQKA][cdhs]){2}$/.test(term)) {
        const cards = [term.slice(0,2),term.slice(2)];
        const id = key(cards);
        if (cards[0] === cards[1] || specific.has(id)) throw Error("具体组合重复："+term);
        specific.set(id,w);
      } else {
        if (!classes.includes(term.replace(/\+$/,""))) throw Error("无法识别牌类："+term);
        for (const hand of chart.expand(term)) {
          if (groups.has(hand)) throw Error("牌类表达式重叠："+hand);
          groups.set(hand,w);
        }
      }
    }
    const map = new Map();
    for (const [hand,w] of groups) for (const cards of combos.get(hand)) map.set(key(cards),w);
    for (const [id,w] of specific) map.set(id,w);
    return map;
  }

  function entries(map) {
    return Array.from(map, ([id,weight]) => ({cards:id.split(" "),weight}));
  }
  function counts(map, known) {
    const blocked = new Set(known);
    let conflicts = 0, active = 0;
    for (const [id,w] of map) {
      if (id.split(" ").some(card => blocked.has(card))) conflicts++;
      else if (w > 0) active++;
    }
    return {input:map.size,blocked:conflicts,active};
  }
  return {classes,combos,key,weight,parse,entries,fromRows,counts};
})();
if (typeof module !== "undefined" && module.exports) module.exports = NumericRange;
