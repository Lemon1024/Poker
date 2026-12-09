/* Map a completed hand's decision snapshot to the public root of a two-player river study. */
const BattleRiver = (() => {
  "use strict";
  const ranks = "23456789TJQKA", suits = "cdhs";
  const chip = n => Number.isSafeInteger(n) && n >= 0;
  const card = id => ranks[id >> 2] + suits[id % 4];

  function link(v) {
    if (v?.street !== "river" || v.finished || v.actor !== v.seat || v.board.length !== 5 ||
        !v.board.every(id => Number.isInteger(id) && id>=0 && id<52) || new Set(v.board).size!==5) return null;
    const pair=v.players.filter(p=>!p.folded);
    if (pair.length!==2 || !pair.some(p=>p.seat===v.seat)) return null;
    const active=new Set(pair.map(p=>p.seat));
    const actions=v.history.filter(a=>a.street==="river");
    if (actions.some(a=>!active.has(a.seat))) return null;

    const before=p=>p.contribution-p.streetBet;
    const matched=before(pair[0]);
    if (matched!==before(pair[1]) || v.players.some(p=>!chip(before(p)) || before(p)>matched)) return null;
    const pot=v.players.reduce((total,p)=>total+before(p),0);
    const stack=Math.min(...pair.map(p=>p.stack+p.streetBet));
    // The solver divides a tied pot exactly. An odd chip would have positional value at the real table.
    if (!chip(pot) || !pot || pot%2 || !chip(stack) || !stack || !chip(pot+2*stack) || !chip(v.bb) || !v.bb) return null;
    // The study tree has one opening bet and at most one raise. Unmatched overbets lie outside its effective stack.
    const bets=actions.filter(a=>a.type==="raise");
    if (bets.length>2 || bets.some(a=>!chip(a.raiseTo) || a.raiseTo>stack)) return null;
    const n=v.players.length;
    const [oop,ip]=pair.slice().sort((a,b)=>(a.seat-v.button-1+n)%n-(b.seat-v.button-1+n)%n);
    if (!Array.isArray(v.hole) || v.hole.length!==2 || new Set([...v.board,...v.hole]).size!==7 ||
        !v.hole.every(id=>Number.isInteger(id) && id>=0 && id<52)) return null;
    const query=new URLSearchParams({study:"battle-river-v1",board:v.board.map(card).join(","),
      pot:String(pot),stack:String(stack),bb:String(v.bb),oop:String(oop.seat+1),ip:String(ip.seat+1),
      actor:v.seat===oop.seat?"oop":"ip",hand:v.hole.map(card).join(",")});
    return "../strategy/index.html#"+query;
  }

  function parse(hash) {
    const query=new URLSearchParams(hash.replace(/^#/,""));
    if (query.get("study")!=="battle-river-v1") return null;
    const board=(query.get("board")||"").split(",");
    const numbers={};
    for (const key of ["pot","stack","bb","oop","ip"]) {
      const input=query.get(key);
      const value=Number(input);
      if (!/^[1-9]\d*$/.test(input) || !Number.isSafeInteger(value)) throw Error("研究链接中的金额或座位无效。");
      numbers[key]=value;
    }
    if (board.length!==5 || !board.every(c=>/^[2-9TJQKA][cdhs]$/.test(c)) || new Set(board).size!==5 ||
        numbers.oop===numbers.ip || Math.max(numbers.oop,numbers.ip)>9 || numbers.pot%2 || !chip(numbers.pot+2*numbers.stack))
      throw Error("研究链接中的河牌局面无效。");
    if (!query.has("actor") && !query.has("hand")) return {board,...numbers};
    const actor=query.get("actor"),hand=(query.get("hand")||"").split(",");
    if (query.getAll("actor").length!==1 || query.getAll("hand").length!==1 ||
        !["oop","ip"].includes(actor) || hand.length!==2 || !hand.every(c=>/^[2-9TJQKA][cdhs]$/.test(c)) ||
        new Set([...board,...hand]).size!==7) throw Error("研究链接中的行动方或底牌无效。");
    return {board,...numbers,actor,hand};
  }
  return {link,parse};
})();
if (typeof module !== "undefined" && module.exports) module.exports=BattleRiver;
