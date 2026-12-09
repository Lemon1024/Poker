// Descriptive tables for the already frozen metrics. No fitting or gate changes.
const fs=require("node:fs"),path=require("node:path");
const fixed=require("./fixedConfirm-paired.json"),natural=require("./natural-extended.json");
const write=(file,value)=>fs.writeFileSync(path.join(__dirname,file),value);
const f=(x,n=3)=>Number.isFinite(x)?x.toFixed(n):"—";
const ci=(x,n=2)=>f(x.mean,n)+(x.ci95?" ["+x.ci95.map(v=>f(v,n)).join(", ")+"]":"");
const p=(x,t,k)=>f(x[t]?.[k],5);
const labels={one:"一对",two:"两对",strong:"三条及以上",all:"全部",high:"高",medium:"中",low:"低",
  "top-strong":"强踢脚顶对","top-weak":"弱踢脚顶对",middle:"中对",bottom:"底对",overpair:"超对",pocket:"其他口袋对",
  "paired-two":"公对形成两对","private-two":"私牌两对","higher-two":"覆盖公两对",shared:"共享公共牌","board-kicker":"只改善踢脚",
  "trips+":"私牌三条及以上","high-card":"高牌",small:"小注",large:"大注"};
const sections=[
  "# 河牌对注校准确认",
  "R1 和 R2 在同一公开节点作选择。结算时另行执行跟注，由真实引擎给出相对决策时点的净回报。不可从一次输赢推断对手主观意图。公开画像中的亮牌代理按是否形成私人牌型计算；下表依照 R1 的范围定义，以落后于 Hero 且不属于非配对牌面两对弱价值的组合为诈唬代理，其他非平局为价值代理，平局单列。两种代理不能直接互换。",
  "概率列只对两版都有显式组合概率的交集评分。未计算组合质量的高牌、公牌和强牌等节点仍全部进入 EV 和动作统计。Brier、Log Loss 和十个等宽概率箱的加权绝对校准误差 ECE 均为越小越好。Δ 为 R2 减 R1。EV 单位为 BB/次，偏差为预测减实际。95% 区间按 50 手独立区块配对重抽。单挑范围内的组合枚举没有蒙特卡洛抽样误差，仍有范围假设误差。实际反事实回报还包含单次发牌和摊牌噪声。",
  "普通进攻率与河牌下注、再加注、弃牌、尺度、公开亮牌价值、未成牌及错失听牌频率分别记账。已摊牌选择偏差仍然存在。没有对未亮牌玩家补标签。计价使用可参与底池、追加成本、平分和奇数筹码分配。多人保持冻结的联合响应树，已全下座位不再行动。"
];
for(const [name,s] of [["独立固定起点",fixed],["自然牌局中的基线起点",natural]]){
  sections.push("## "+name,"共 "+s.all.n+" 个对注机会，其中 "+s.all.matched+" 个具备两版可比的范围概率。");
  const probs=["|牌型|标签|可比数|Brier R1 → R2|配对差 [95% CI]|Log Loss R1 → R2|ECE R1 → R2|",
    "|---|---|---:|---:|---:|---:|---:|"];
  for(const k of ["one","two","all"])for(const target of ["bluff","value"]){
    const g=s[k],pair=m=>p(g.r1,target,m)+" → "+p(g.r2,target,m);
    probs.push("|"+[labels[k],target==="bluff"?"诈唬":"价值",g.matched,pair("brier"),ci(g[target+"Delta"],5),pair("logLoss"),pair("ece")].join("|")+"|");
  }
  sections.push(probs.join("\n"));
  const ev=["|牌力|版本|机会|弃 / 跟 / 加|预测跟注 EV|实际跟注反事实|偏差 [95% CI]|MAE [95% CI]|",
    "|---|---|---:|---|---:|---:|---:|---:|"];
  for(const k of ["one","two","strong","all"])for(const a of ["r1","r2"]){
    const g=s[k],r=g[a];ev.push("|"+[labels[k],a.toUpperCase(),g.n,[r.fold,r.call,r.raise].join(" / "),f(r.predicted.mean,2),ci(g.actual),ci(r.bias),ci(r.mae)].join("|")+"|");
  }
  sections.push(ev.join("\n"));
  const selected=["|牌型|R1 实际选跟注数|R1 平均回报 [95% CI]|R2 实际选跟注数|R2 平均回报 [95% CI]|同节点弃跟选择差 [95% CI]|",
    "|---|---:|---:|---:|---:|---:|"];
  for(const k of ["one","two"]){
    const g=s[k];selected.push("|"+[labels[k],g.r1.call,ci(g.r1.callReturn),g.r2.call,ci(g.r2.callReturn),ci(g.actionDelta,4)].join("|")+"|");
  }
  sections.push(selected.join("\n"),"实际选跟注行按策略各自选择，少于 100 次的估计不确定。最后一列只看两版均未加注的相同机会。");
  const detail=["|分组|机会|可比数|诈唬 ΔBrier|ΔMAE [95% CI]|R2 弃 / 跟 / 加|","|---|---:|---:|---:|---:|---|"];
  for(const key of ["group","size","role","confidence"])for(const [k,g] of Object.entries(s[key])){
    const label=({group:"手牌",size:"尺度",role:"角色",confidence:"样本置信度"})[key]+" · "+(labels[k]||k);
    detail.push("|"+[label+(g.uncertain?" *":""),g.n,g.matched,g.matched?ci(g.bluffDelta,5):"—",ci(g.maeDelta),[g.r2.fold,g.r2.call,g.r2.raise].join(" / ")].join("|")+"|");
  }
  sections.push(detail.join("\n"),"星号表示不足 100 个机会或不足 20 个区块。概率交集若少于 100 例也只宜作描述。分组互有重叠，不可相加。每箱预测均值、真实频率、分母以及精确样本量、牌面、行动线和对方牌型细分见 JSON。");
}
sections.push("## 解释限制","Brier 和对数损失衡量概率质量。单次回报绝对误差以中位数为最优预测，未必与期望收益方向一致。不能用概率改善替代收益门槛。尤其应同时保留实际跟注样本量、模型的有符号偏差和绝对误差，不把低频跟注收益外推到全部牌局。");
write("river-catch-calibration.json",JSON.stringify({fixed,natural},null,2));
write("river-catch-calibration.md",sections.join("\n\n")+"\n");
