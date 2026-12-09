/* Run from project root with node tools/preflop-coverage.cjs. */
const fs = require("node:fs");
const lib = require("../preflop/library.js");
const {hands,modes} = require("../preflop/ranges.js");
const labels = {raise:"开池",threeBet:"3-bet",fourBet:"4-bet",call:"跟注",fold:"弃牌"};
const output = [
  "# v11 翻前教学覆盖审查", "",
  "原创教学，未经专业 solver 验证。以下为规则及程序核对，未作外部专家复核。表中数字均为物理组合计数，不代表行动频率、权益或 EV。",
  "",
  "六人保留 1.0.0 的 5 + 15 + 15 个节点。九人有 8 + 36 + 36 个节点，原 9 个为 9M-1.0.0，新增 71 个为 9M-2.0.0。每节点 169 类，合计 19,435 条。旧 44 个节点的元数据、尺度与逐牌结果按顺序串行化后与 [T0 摘要](../v11/preflop-v10.json) 逐个比对，见 [测试记录](../v11/teaching-tests.txt)。",
  "",
  "## 分档依据", "",
  "- 100 BB 有效筹码，盲注 0.5/1 BB，无前注和 straddle，不计抽水与此前弃牌的条件分布。只含无人入池、面对一次开池、自己开池后面对一次 3-bet，均无其他跟注者。模型开池 2.5 BB（SB 为 3 BB），3-bet 按加注者翻后有位置取 3 倍、无位置取 4 倍，4-bet 按开池者有位置取 2.2 倍、无位置取 2.5 倍。",
  "- 原表保留各位置开池区间，小盲简化为加注或弃牌。早位开池依次放宽，面对较紧的起始范围时压缩价值再加注与边缘跟注。对子与同花高张优先保留，A5s 等以阻挡强 A 和成顺潜力作为部分备选。两种视角分别列于 [nine-handed-teaching.js](../../preflop/nine-handed-teaching.js)。相近位置采用相同保守边界时属于同档。",
  "- 面对开池时，非盲位身后玩家越多，越要防范再加注。SB 未封口且翻后通常先行动，简化为再加注或弃牌。BB 已投入一个盲注且封口，可放宽跟注。面对 3-bet 时另按对方位置调整，盲位对手通常使自己翻后有位置，SB 对 BB 例外。IP / OOP 均从我方看。",
  "- LJ 起身后座位与六人 UTG 起相同，沿用对应六人位置对抗。回应先按九人开池首选与可选的并集限制可达性，LJ 相比六人 UTG 额外可开池的 A3s、Q9s、KJo 面对再加注保守弃牌。BB 对 SB 防守保留旧表。",
  "- 首选优先级为加注、跟注、弃牌，备选仅取明确列出的牌。每一行合法动作列同时给出首选组合数。可达组合加未开池组合恒为 1,326（对子 6、同花 4、不同花 12）。边界列列举有备选的实际牌类，斜线前为首选。",
  "", "使用 node tools/preflop-coverage.cjs 重新生成本表。"
];
for (const mode of Object.keys(modes)) {
  output.push("", "## "+({open:"无人入池",vsOpen:"面对开池",vsThreeBet:"开池后面对 3-bet"})[mode],"",
    "|我方|对手|翻后|来源及依据|合法动作与首选组合|可达组合|未开池类 / 组合|边界牌|",
    "|---|---|---|---|---|---:|---:|---|");
  for (const hero of lib.heroOptions(9,mode)) {
    for (const opp of mode==="open" ? [undefined] : lib.opponentOptions(9,mode,hero)) {
      const spot = lib.getSpot(9,mode,hero,opp);
      const results = hands.map(hand=>lib.recommend(spot,hand));
      const {counts,total} = lib.coverage(spot,results);
      const edge = results.flatMap((r,i)=>r.low?.length ? [hands[i]+" "+[r.primary,...r.low].map(a=>labels[a]).join("/")] : []);
      const raiser = mode==="vsOpen" ? hero : opp;
      const basis = !opp ? "身后 "+(8-lib.positions[9].indexOf(hero))+" 人" :
        raiser==="BB" ? "大盲封口" : raiser==="SB" ? "小盲无位置" :
        "再加注位后余 "+(8-lib.positions[9].indexOf(raiser))+" 人";
      const example = [...new Set([edge[0],edge.at(-1)])].join("、");
      output.push("|"+[hero,opp||"—",opp?(spot.inPosition?"IP":"OOP"):"—",spot.metadata.source+" · "+basis,
        spot.actions.map(a=>labels[a]+" "+counts[a]).join("、"),total,
        results.filter(r=>!r.reachable).length+" / "+(1326-total),example].join("|")+"|");
    }
  }
}
fs.mkdirSync("reports/preflop-v11",{recursive:true});
fs.writeFileSync("reports/preflop-v11/TEACHING_COVERAGE.md",output.join("\n")+"\n");
