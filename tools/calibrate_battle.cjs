// Paired offline matches using only the formal engine and acting seat views.
const fs = require("node:fs");
const path = require("node:path");
const engine = require("../battle/engine.js");
const bots = require("../battle/bots.js");
const {rooms} = require("../battle/config.js");
const score = require("../web/equity.js")().score;

const tableSizes = [6,9];
const anchorRoom = rooms[3];
const references = [
  {id:"value", label:"价值"},
  {id:"passive", label:"被动"},
  {id:"pressure", label:"施压"}
];
const blockSize = 36;
const stackDepths = [18,40,100,160];
const positions = {
  6:["BTN","SB","BB","UTG","HJ","CO"],
  9:["BTN","SB","BB","UTG","UTG+1","UTG+2","LJ","HJ","CO"]
};

function option(flag,fallback) {
  const at = process.argv.indexOf(flag);
  if (at < 0) return fallback;
  const value = process.argv[at+1];
  if (!value || value.startsWith("--")) throw Error("参数无效 "+flag);
  return value;
}

function seedsFrom(value) {
  return value.split(",").map(seed => {
    if (!/^\d+$/.test(seed) || Number(seed)>0xffffffff) throw Error("种子必须为 uint32。");
    return Number(seed);
  });
}

function mix(value) {
  let n = Math.imul(value ^ value>>>16,0x85ebca6b);
  n = Math.imul(n ^ n>>>13,0xc2b2ae35);
  return (n ^ n>>>16)>>>0;
}

function dealAt(seed,size,index) {
  const trial = seed ^ mix(index) ^ mix(size);
  const button = Math.floor(index/2)%size;
  const cohort = index%2 === 0 ? "100BB" : "mixed";
  const depths = Array(size).fill(100);
  if (cohort === "mixed") {
    depths[0] = stackDepths[Math.floor(index/(2*size))%stackDepths.length];
    for (let seat=1; seat<size; seat++)
      depths[seat] = stackDepths[mix(trial ^ 0x136eb ^ seat)%stackDepths.length];
    if (depths.every(depth=>depth===depths[0]))
      depths[1]=stackDepths[(stackDepths.indexOf(depths[0])+1)%stackDepths.length];
  }
  return {button,cohort,depths,position:positions[size][(size-button)%size],
    deal:mix(trial^0xb347), policy:mix(trial^0xabf513),
    roster:mix(seed ^ size ^ mix(Math.floor(index/blockSize)) ^ 0x45a3)};
}

function reference(view,kind) {
  const {hole,legal,board,bb} = view;
  const wait=legal.check?"check":"call";
  if (kind==="passive") return {type:wait};
  const [hi,lo]=hole.map(c=>c>>2).sort((a,b)=>b-a);
  const suited=hole[0]%4===hole[1]%4;
  let raise, stay;
  const press = kind === "pressure";
  if (!board.length) {
    raise=(hi===lo && hi>=8) || hi===12 && lo>=10;
    stay=(hi===lo || hi>=10 && lo>=8 || suited && hi>=9 && hi-lo<=2) && legal.callAmount<=6*bb;
    if (press) {
      const late = (view.seat===view.button || view.seat===(view.button-1+view.players.length)%view.players.length);
      const unopened = !view.history.some(action=>action.type==="raise" || action.type==="call");
      raise ||= late && unopened && (hi===lo || hi===12 || suited && hi>=7 && hi-lo<=3);
      stay ||= legal.callAmount<=3*bb && suited && hi>=8;
    }
  } else {
    const cat=Math.floor(score(hole,board)/(8192*8192));
    const publicCat=Math.floor(score([],board)/(8192*8192));
    const ranks=board.map(c=>c>>2);
    const top=Math.max(...ranks);
    const topPair=hi===top || lo===top || hi===lo && hi>top;
    raise=(cat>=2 && cat>publicCat || topPair && hi>=10) && view.history.filter(a=>a.type==="raise" && a.street===view.street).length<2;
    stay=topPair || (cat>publicCat && legal.callAmount<=Math.max(bb,view.pot*0.65));
    if (press) {
      const headsUp = view.players.filter(player=>!player.folded).length===2;
      const flushDraw = board.length<5 && hole.some(card =>
        [...hole,...board].filter(other=>other%4===card%4).length===4);
      raise ||= headsUp && legal.check && (flushDraw || view.seat===view.button && board.length===3);
      stay ||= legal.callAmount<=view.pot*0.3 && (flushDraw || hi===12 && headsUp);
    }
  }
  if (raise && legal.canRaise) {
    const target=board.length ? view.currentBet+Math.round((view.pot+legal.callAmount)*(press ? 0.9 : 0.72))
      : Math.max(3*bb,view.currentBet*3);
    return {type:"raise",raiseTo:Math.max(legal.minRaiseTo,Math.min(legal.maxRaiseTo,target))};
  }
  return {type:legal.check ? "check" : raise || stay ? "call" : "fold"};
}
function counts() {
  return {dealt:0,vpip:0,pfr:0,post:0,aggressive:0};
}

function metrics(tally) {
  return [100*tally.vpip/tally.dealt,100*tally.pfr/tally.dealt,
    100*tally.aggressive/Math.max(1,tally.post)].map(x=>x.toFixed(1)).join(" / ");
}

function legalDecision(legal,action) {
  if (action?.type === "raise")
    return legal.canRaise && Number.isSafeInteger(action.raiseTo) &&
      action.raiseTo>=legal.minRaiseTo && action.raiseTo<=legal.maxRaiseTo;
  return ["check","call","fold"].includes(action?.type) && legal[action.type]===true;
}

// Independent lower bound for the two royal-flush families from the audit.
function guaranteedRoyalGain({board,hole,seat,legal,players}) {
  if (board.length!==5 || !legal.callAmount) return null;
  const royal = cards => {
    const suits=[0,0,0,0];
    for (const card of cards) suits[card%4] |= 1<<(card>>2);
    return suits.some(mask=>(mask&0x1f00)===0x1f00);
  };
  const split=royal(board);
  if (!split && !royal([...board,...hole])) return null;
  const before=players[seat].contribution;
  const owed=legal.callAmount;
  const after=before+owed;
  const otherContributions=players.filter(player=>player.seat!==seat).map(player=>player.contribution);
  const foldRefund=Math.max(0,before-Math.max(...otherContributions));
  const caps=[after,...otherContributions.filter(value=>value>0 && value<after)];
  const levels=[...new Set(caps)].sort((a,b)=>a-b);
  let last=0, returnBound=0;
  for (const level of levels) {
    const amount=(level-last)*(1+otherContributions.filter(value=>value>=level).length);
    const shares=split ? players.filter(player=>player.seat===seat ||
      !player.folded && player.contribution+player.stack>last).length : 1;
    returnBound+=Math.floor(amount/shares);
    last=level;
  }
  return returnBound-owed-foldRefund;
}

function countKeys(bucket,metrics) {
  for (const [name,amount] of Object.entries(metrics)) bucket[name]=(bucket[name] || 0)+amount;
}

function priceBucket(view) {
  const {callAmount}=view.legal;
  if (!callAmount) return "免费";
  const ratio=callAmount/view.pot;
  const price=ratio<=0.25 ? "≤25%" : ratio<=0.5 ? "25–50%" : ">50%";
  return callAmount===view.players[view.seat].stack ? "跟完即全下 " + price : price;
}

function chartOutcome(chart,choice,view,library) {
  const {basis,action}=choice;
  const sourced=basis?.type==="teaching_range";
  if (!chart)
    return {chart:Number(sourced),sourced:Number(sourced),sourceErrors:Number(sourced),adjusted:0,
      teachingRaises:0,offReferenceSize:0};
  const advice=library.recommend(chart.spot,chart.hand);
  const primaryLegal=advice.primary===chart.spot.actions[0] ? view.legal.canRaise : view.legal[advice.primary];
  const chosen=action?.type==="raise" ? chart.spot.actions[0] : action?.type;
  const validChoice=basis?.roleAdjusted === true
    ? chosen!==advice.primary && advice.low.includes(chosen)
    : basis?.roleAdjusted===false && chosen===advice.primary;
  const {source,version}=chart.spot.metadata;
  const matchesSource=sourced && primaryLegal && basis.key===chart.key && basis.source===source && basis.version===version && validChoice &&
    legalDecision(view.legal,action);
  const teachingRaise=matchesSource && action.type==="raise";
  return {chart:Number(primaryLegal || sourced),sourced:Number(sourced),
    sourceErrors:Number(sourced ? !matchesSource : Boolean(primaryLegal)),adjusted:Number(sourced && basis.roleAdjusted===true),
    teachingRaises:Number(teachingRaise),offReferenceSize:Number(teachingRaise && action.raiseTo!==Math.round(chart.spot.raiseTo*view.bb))};
}

function recordDecision(strata,view,choice,{context,library}) {
  const opponents=view.players.filter(player=>!player.folded).length-1;
  const key=[view.street,opponents,priceBucket(view)].join("|");
  if (!strata.has(key)) strata.set(key,{});
  const bucket=strata.get(key);
  const legal=legalDecision(view.legal,choice.action);
  const gain=guaranteedRoyalGain(view);
  const contextMatch=view.street==="preflop" ? context(view) : null;
  const chart=chartOutcome(contextMatch,choice,view,library);
  if (contextMatch && chart.chart) {
    const mode=contextMatch.spot.mode;
    countKeys(bucket,{[mode]:1,[mode+"Errors"]:chart.sourceErrors});
  }
  countKeys(bucket,{decisions:1,illegal:Number(!legal),royal:Number(gain>0),
    missedRoyal:Number(gain>0 && (!legal || choice.action.type==="fold")),
    estimated:Number(choice.basis?.type==="estimated_showdown"),
    ...chart});
  return legal;
}

function experimentConfigs() {
  const configs=rooms.map(room=>({room, lineup:room.id, ability:room.id, kind:"实际场次",label:room.name}));
  for (const room of rooms.filter(room=>room.id!==anchorRoom.id)) {
    configs.push({room:anchorRoom, lineup:anchorRoom.id, ability:room.id,kind:"固定角色",label:"能力参数 "+room.id});
  }
  for (const room of rooms.filter(room=>room.id!==anchorRoom.id)) {
    configs.push({room:anchorRoom, lineup:room.id, ability:anchorRoom.id,kind:"固定能力",label:"角色组合 "+room.id});
  }
  return configs;
}

function measure({room,lineup,ability},size,kind,trials,strata,chart) {
  const all=counts();
  const samples=new Float64Array(trials.length);
  for (const [index,trial] of trials.entries()) {
    const stacks=trial.depths.map(depth=>depth*room.bb);
    const {button,deal}=trial;
    let policy=trial.policy;
    let hand=engine.startHand({stacks,button,sb:room.sb,bb:room.bb,seed:deal,handId:"bench-"+index});
    const profiles=trial.profiles[lineup];
    const level=trial.profiles[ability][1].ability;
    const active=new Set(), raised=new Set();
    while (!hand.finished) {
      const seat=hand.actor;
      const view=engine.view(hand,seat);
      let action;
      if (seat===0) action=reference(view,kind);
      else {
        const profile=profiles[seat];
        const step=bots.decide(view,profile.ability===level ? profile : {...profile,ability:level},policy);
        policy=step.rngState;
        action=recordDecision(strata,view,step,chart) ? step.action : {type:view.legal.check ? "check" : "fold"};
        if (hand.street==="preflop") {
          if (action.type==="call" || action.type==="raise") active.add(seat);
          if (action.type==="raise") raised.add(seat);
        } else {
          all.post++;
          if (action.type==="raise") all.aggressive++;
        }
      }
      hand=engine.act(hand,action);
    }
    all.dealt+=size-1;
    all.vpip+=active.size;
    all.pfr+=raised.size;
    samples[index]=(hand.players[0].stack-stacks[0])/room.bb;
  }
  return {samples, all};
}

function interval(groups,baseline) {
  const clusters=[];
  let total=0,n=0;
  for (const [seedIndex,values] of groups.entries()) {
    for (let start=0; start<values.length; start+=blockSize) {
      const stop=Math.min(start+blockSize,values.length);
      let sum=0;
      for (let i=start; i<stop; i++) sum+=values[i]-(baseline ? baseline[seedIndex][i] : 0);
      total+=sum;
      n+=stop-start;
      clusters.push({sum,count:stop-start});
    }
  }
  const mean=total/n;
  if (clusters.length<2) return {n,mean:100*mean,low:null,high:null};
  const variance=clusters.reduce((total,{sum,count})=>total+(sum-count*mean)**2,0);
  const se=Math.sqrt(variance*clusters.length/(clusters.length-1))/n;
  return {n,mean:100*mean,low:100*(mean-1.96*se),high:100*(mean+1.96*se)};
}

function summarizeInterval({mean,low,high}) {
  return mean.toFixed(1)+(low===null ? " [—]" : " ["+low.toFixed(1)+", "+high.toFixed(1)+"]");
}

function summarizeDepths(lines, trials, results) {
  const summary=new Map();
  for (const [seedIndex,seedTrials] of trials.entries()) {
    const samples=results[seedIndex].samples;
    for (const [i,{position,cohort,depths}] of seedTrials.entries()) {
      const key=position+"|"+(cohort==="100BB" ? "100BB 同深" : "混合 · "+depths[0]+"BB");
      if (!summary.has(key)) summary.set(key,{n:0,total:0});
      countKeys(summary.get(key),{n:1,total:samples[i]});
    }
  }
  for (const [group,{n,total}] of [...summary].sort(([a],[b])=>a.localeCompare(b)))
    lines.push("| "+group.replace("|"," | ")+" | "+n+" | "+(100*total/n).toFixed(1)+" |");
}

function addStrata(lines,strata) {
  const table=["|街|在局对手|跟注价格|不合法 / 决策|教学来源不一致 / 覆盖|采用教学 / 覆盖|角色改选|权益比较|漏续皇家 / 可证机会|",
    "|---|---:|---|---:|---:|---:|---:|---:|---:|"];
  const total={};
  const row=({decisions,illegal,sourceErrors,sourced,chart,adjusted,estimated,missedRoyal,royal})=>
    [illegal+" / "+decisions, sourceErrors+" / "+chart, sourced+" / "+chart, adjusted, estimated, missedRoyal+" / "+royal].join(" | ");
  const sorted=[...strata].sort(([a],[b])=>a.localeCompare(b));
  for (const [key,counts] of sorted) {
    table.push("| "+key.replaceAll("|"," | ")+" | "+row(counts)+" |");
    countKeys(total,counts);
  }
  lines.push("| 合计 | — | — | "+row(total)+" |", "");
  const modes=[["开池","open"],["面对开池","vsOpen"],["面对 3-bet","vsThreeBet"]];
  lines.push("教学来源不一致 / 覆盖。"+modes.map(([label,key])=>
    label+" "+(total[key+"Errors"] || 0)+" / "+(total[key] || 0)).join("，")+"。", "");
  lines.push("教学加注 "+(total.teachingRaises || 0)+" 次，其中 "+(total.offReferenceSize || 0)+" 次使用与教学参考不同的合法尺度。", "");
  lines.push("<details>", "<summary>展开分街、在局人数与下注压力明细</summary>", "", ...table, "", "</details>", "");
  return total;
}

function collectMatches(lines,options,configs,chart,sampleFile) {
  const strata={main:new Map(),holdout:new Map()};
  const totals=[];
  for (const size of tableSizes) {
    const trials=Object.fromEntries(Object.entries(options.seeds).map(([phase,seeds])=>[
      phase,seeds.map(seed=>{
        const groups=new Map();
        return Array.from({length:options.hands},(_,index)=>{
          const trial=dealAt(seed,size,index);
          const block=Math.floor(index/blockSize);
          if (!groups.has(block))
            groups.set(block,Object.fromEntries(rooms.map(room=>[room.id,bots.roster(room.id,size,trial.roster)])));
          return {...trial, profiles:groups.get(block)};
        });
      })
    ]));
    for (const {id:kind,label} of references) {
      const results=Object.fromEntries(Object.entries(trials).map(([phase,seedTrials])=>[
        phase,configs.map(config=>seedTrials.map(hands=>measure(config,size,kind,hands,strata[phase],chart)))
      ]));
      const anchor=configs.findIndex(config=>config.kind==="实际场次" && config.room.id===anchorRoom.id);
      const baseline={main:results.main[anchor].map(run=>run.samples),holdout:results.holdout[anchor].map(run=>run.samples)};
      for (const [index,config] of configs.entries()) {
        const cells=[size,label,config.kind,config.label];
        for (const phase of ["main","holdout"]) {
          const runs=results[phase][index].map(run=>run.samples);
          cells.push(summarizeInterval(interval(runs)), index===anchor ? "基准" : summarizeInterval(interval(runs,baseline[phase])));
          if (sampleFile!==null) for (const [seedIndex,values] of runs.entries()) {
            fs.writeSync(sampleFile,JSON.stringify({
              phase, seed:options.seeds[phase][seedIndex], size, reference:kind, config:config.kind,label:config.label,
              room:config.room.id,lineup:config.lineup,ability:config.ability,rosterBlock:blockSize,
              netBb:Array.from(values),
              pairedDeltaBb:Array.from(values,(value,i)=>value-baseline[phase][seedIndex][i])
            })+"\n");
          }
        }
        lines.push("| "+cells.join(" | ")+" |");
      }
      if (kind==="value") totals.push({size,trials,results,anchor});
    }
  }
  lines.push("", "## 场次行为", "",
    "价值参考对局，数值依次为 VPIP、PFR、翻后主动加注率（%）。VPIP 包括自愿跟注和加注，PFR 仅统计翻前加注。",
    "", "|桌型|场次|主样本|留出样本|","|---:|---|---|---|");
  for (const {size,results} of totals) {
    for (const [index,{label}] of configs.filter(config=>config.kind==="实际场次").entries()) {
      const cells=[size,label];
      for (const phase of ["main","holdout"]) {
        const all=counts();
        for (const run of results[phase][index]) countKeys(all,run.all);
        cells.push(metrics(all));
      }
      lines.push("| "+cells.join(" | ")+" |");
    }
  }
  lines.push("", "## 参考席位置与深度", "",
    "场次 4 对价值参考的分层均值及样本数。混合桌按参考席实际深度分层。",
    "", "<details>", "<summary>展开位置与深度明细</summary>", "");
  for (const {size,trials,results,anchor} of totals) for (const phase of ["main","holdout"]) {
    lines.push("### "+size+" 人 · "+(phase==="main" ? "主样本" : "留出样本"), "",
      "|参考席位置|深度|手数|bb/100|", "|---|---|---:|---:|");
    summarizeDepths(lines,trials[phase],results[phase][anchor]);
    lines.push("");
  }
  lines.push("</details>", "", "## 行动校验", "",
    "跟注价格为跟注额相对当前底池的比例。教学覆盖以公开局面匹配及首选动作的合法性为准，匹配仍校验此前的加注尺度。教学来源核对教学表的动作、版本、来源与引擎合法性，角色改选另外计数。本次加注目标动态计算，按引擎合法区间校验。权益比较记录采样结果直接决定行动的次数。独立皇家同花顺检测覆盖审计 A/B 两类，按可争夺层和可能分池人数保守计算。分母为 0 的比率无定义。 [定向回归](../tests/battle-bots.test.cjs)",
    "");
  let issues=0;
  for (const [phase,groups] of Object.entries(strata)) {
    lines.push("### "+(phase==="main" ? "主样本" : "留出样本"), "",
      "|街|在局对手|跟注价格|不合法 / 决策|教学来源不一致 / 覆盖|采用教学 / 覆盖|角色改选|权益比较|漏续皇家 / 可证机会|",
      "|---|---:|---|---:|---:|---:|---:|---:|---:|");
    const total=addStrata(lines,groups);
    issues+=total.illegal+total.sourceErrors+total.missedRoyal;
  }
  return issues;
}

function main() {
  const defaultSeeds="20261202,20261203";
  const mainSeeds=seedsFrom(option("--seeds",option("--seed",defaultSeeds)));
  const holdout=seedsFrom(option("--holdout-seeds","742789021,2958471037"));
  if (new Set([...mainSeeds,...holdout]).size!==mainSeeds.length+holdout.length)
    throw Error("主种子和留出种子必须互异。");
  const hands=Number(option("--hands","432"));
  if (!Number.isSafeInteger(hands) || hands<18) throw Error("每个种子至少需要 18 手。");
  const samplePath=option("--samples",null);
  const configs=experimentConfigs();
  const total=hands*(mainSeeds.length+holdout.length)*configs.length*references.length*tableSizes.length;
  const lines=[
    "# 对战机器人离线校准", "",
    "复现命令为 `node tools/calibrate_battle.cjs --hands "+hands+" --seeds "+mainSeeds.join(",")+
      " --holdout-seeds "+holdout.join(",")+" --write`。加 `--samples <文件>` 可输出 JSONL，保存逐手参考席收益及相对场次 4 的配对差。移除 `--write` 将本轮报告打印到终端。", "",
    "本轮使用动态翻前加注尺度，教学表继续提供匹配场景的动作。 [上一轮固定教学尺度校准](BATTLE_CALIBRATION_FIXED_SIZING.md)", "",
    "使用 Node "+process.version+"。每个种子对每组运行 "+hands+" 手，共 "+total.toLocaleString("en-US")+" 手。相同桌型在各配置和参考对手之间复用发牌、位置和起始筹码，同时为发牌、机器人随机流和阵容使用分流种子。每个按钮位置交替运行统一 100BB 和混合深度，混合桌参考席轮换 18、40、100、160BB。机器人阵容每 "+blockSize+" 手重抽一次。", "",
    "房间实验使用各自盲注和阵容。固定角色实验只改变能力参数，固定能力实验只改变角色构成。两项控制实验均使用场次 4 的盲注，保留匹配座位的个体偏差。", "",
    "参考席均使用独立的公开视图策略。价值参考按起手牌和翻后成牌价值行动。被动参考有过牌权就过牌，否则跟注。施压参考扩张后位开池并在部分单挑听牌和后位翻牌局面下注。", "",
    "## 收益与配对差", "",
    "单位为 bb/100，取参考席视角，正值表示参考席赢取筹码。配对差为该配置减场次 4 在相同发牌上的参考席收益。括号报告按阵容分组计算的近似 95% 区间。主样本和留出样本单列，重复发牌不累计为独立证据。有限样本及参考策略仅覆盖所列实验环境。", "",
    "|桌型|参考席|实验|配置|主样本收益|主样本配对差|留出样本收益|留出样本配对差|",
    "|---:|---|---|---|---:|---:|---:|---:|"
  ];
  const chart={context:require("../battle/preflop-policy.js").context,library:require("../preflop/library.js")};
  const sampleFile=samplePath===null ? null : fs.openSync(samplePath,"w");
  let issues;
  try {
    issues=collectMatches(lines,{hands,seeds:{main:mainSeeds,holdout}},configs,chart,sampleFile);
  } finally {
    if (sampleFile!==null) fs.closeSync(sampleFile);
  }
  if (process.argv.includes("--write")) {
    const reportPath=path.resolve(__dirname,"../reports/BATTLE_CALIBRATION.md");
    const marker="<!-- 历史校准起点 -->";
    const old=fs.readFileSync(reportPath,"utf8").trimEnd();
    const markerAt=old.indexOf(marker);
    if (markerAt>=0) lines.push(old.slice(markerAt),"");
    else lines.push(marker,"","## 历史基线","","以下记录来自策略修订前的校准，保留原结果及当时的实验口径。","",
      old.replace(/^#+(?= )/gm,heading=>heading.length===1 ? "###" : "####"),"");
    fs.writeFileSync(reportPath,lines.join("\n"));
  } else process.stdout.write(lines.join("\n"));
  if (issues) process.exitCode=1;
}

if (require.main===module) main();
module.exports={reference,dealAt,interval,guaranteedRoyalGain,legalDecision,chartOutcome};
