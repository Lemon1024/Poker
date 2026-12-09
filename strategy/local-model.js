/* Versioned inputs and study queries for the exact, heads-up river model. */
function createPokerLocalRiver() {
  const schemaVersion = 1;
  const algorithm = "simultaneous-dcfr-v1";
  const solverVersion = "river-study-1/" + algorithm;
  const defaultTargetBB = .02;
  const defaults = {targetBB:defaultTargetBB,maxIterations:20000,maxTimeMs:10000};
  const finishes = ["converged","iteration_limit","time_limit"];
  const seats = ["oop","ip"];
  const ranks = "23456789TJQKA", suits = "cdhs";
  const deck = [...ranks].flatMap(rank=>[...suits].map(suit=>rank+suit));
  const cardOrder = (a,b) => deck.indexOf(a)-deck.indexOf(b);
  const validCard = card => deck.includes(card);
  const conflicts = (a,b) => a.some(card=>b.includes(card));
  const complete = n => Number.isFinite(n) && n>=0;

  function fail(code,message) {
    throw Object.assign(new Error(message), {code});
  }
  function requireInput(valid,message) {
    if (!valid) fail("INVALID_MODEL",message);
  }
  function fields(value, allowed, label) {
    requireInput(value && typeof value==="object" && !Array.isArray(value),label+"须为对象。");
    for (const key of Object.keys(value)) {
      requireInput(allowed.includes(key),label+"有不支持的字段 "+key+"。");
    }
  }
  function bounded(value, low, high) {
    return Number.isSafeInteger(value) && value>=low && value<=high;
  }
  function validCards(cards,length) {
    return Array.isArray(cards) && cards.length===length && cards.every(validCard) && new Set(cards).size===length;
  }
  function historyAfter(history, action) {
    return history==="root" ? action : history+"/"+action;
  }
  function describeTree(betting) {
    const tree = {};
    for (const [history,actor] of [["root","oop"],["check","ip"]]) {
      tree[history] = {actor,actions:["check",...betting.open_bets.map(n=>"bet:"+n)]};
      const opponent = actor==="oop" ? "ip" : "oop";
      for (const size of betting.open_bets) {
        const path = historyAfter(history,"bet:"+size);
        const raises = (betting.raise_to_after_open[size] ?? []).map(n=>"raise:"+n);
        tree[path] = {actor:opponent,actions:["fold","call",...raises]};
        for (const raise of raises) tree[historyAfter(path,raise)] = {actor,actions:["fold","call"]};
      }
    }
    return tree;
  }
  function normalize(input) {
    fields(input,["kind","board","root_pot","remaining_stacks","oop_range","ip_range","betting_model","chipsPerBB","config"],"模型");
    requireInput(input.kind===undefined || input.kind==="river","模型街道须为河牌。");
    requireInput(validCards(input.board,5),"公共牌须为 5 张不同的牌（如 As、Th）。");
    const board = [...input.board.slice(0,3).sort(cardOrder),...input.board.slice(3)];
    const rootPot = input.root_pot;
    fields(input.remaining_stacks,seats,"剩余筹码");
    const stack = input.remaining_stacks.oop;
    requireInput(bounded(rootPot,1,1000000) && bounded(stack,1,1000000) && stack===input.remaining_stacks.ip,
      "底池和双方相同的有效筹码须为 1 至 1000000 的整数筹码数。");
    const chipsPerBB = input.chipsPerBB ?? 1;
    requireInput(bounded(chipsPerBB,1,1000000),"每 BB 的筹码数须为 1 至 1000000 的整数。");

    const ranges = {};
    const active = {};
    for (const seat of seats) {
      const source = input[seat+"_range"];
      requireInput(Array.isArray(source) && source.length<=1326,"每方范围最多输入 1326 个物理组合。");
      const seen = new Set();
      ranges[seat] = source.map(row=>{
        fields(row,["cards","weight"],"范围组合");
        requireInput(validCards(row.cards,2),"范围组合须为两张不同的牌。");
        const cards = row.cards.slice().sort(cardOrder), key = cards.join(" ");
        requireInput(!seen.has(key),"范围内有重复组合 "+key+"。");
        seen.add(key);
        requireInput(Number.isFinite(row.weight) && row.weight>=0 && row.weight<=1,"范围权重须在 0 至 1 之间。");
        return {cards,weight:row.weight===0 ? 0 : row.weight};
      }).sort((a,b)=>cardOrder(a.cards[0],b.cards[0]) || cardOrder(a.cards[1],b.cards[1]));
      active[seat] = ranges[seat].filter(row=>row.weight>0 && !conflicts(row.cards,board));
      if (!active[seat].length) fail("EMPTY_EFFECTIVE_RANGE","至少一方没有未受公共牌阻断的正权重组合。");
      requireInput(active[seat].length<=64,"每方最多支持 64 个未受公共牌阻断的正权重组合。");
    }
    if (!active.oop.some(a=>active.ip.some(b=>!conflicts(a.cards,b.cards)))) {
      fail("EMPTY_JOINT_RANGE","双方范围没有互不冲突的正权重组合。");
    }
    const bySeat = Object.fromEntries(seats.map((seat,index)=>[seat,ranges[seat].map(row=>{
      let state = "modeled";
      if (conflicts(row.cards,board)) state="board_blocked";
      else if (row.weight===0) state="zero_weight";
      else if (!active[seats[1-index]].some(other=>!conflicts(row.cards,other.cards))) state="no_compatible_opponent";
      return {combo:row.cards.join(" "),weight:row.weight,state};
    })]));

    const source = input.betting_model;
    const rules = {first_player:"oop",check_check:"showdown",uncalled_amounts:"returned",rake:0};
    fields(source,[...Object.keys(rules),"open_bets","raise_to_after_open","raise_to_after_bet_50","max_raises_per_path","facing_all_in"],"下注树");
    for (const [key,value] of Object.entries(rules)) {
      requireInput(source[key]===undefined || source[key]===value,"下注树不支持 "+key+" 的设置。");
    }
    requireInput(source.facing_all_in===undefined || (Array.isArray(source.facing_all_in) &&
      source.facing_all_in.length===2 && source.facing_all_in.includes("fold") && source.facing_all_in.includes("call")),
    "面对全下时只能弃牌或跟注。");
    const opens = source.open_bets;
    requireInput(Array.isArray(opens) && opens.length>=1 && opens.length<=2 && new Set(opens).size===opens.length &&
      opens.every(n=>bounded(n,1,stack)),"首注须为一个或两个不同的合法金额。");
    const maxRaises = source.max_raises_per_path ?? 1;
    requireInput(maxRaises===0 || maxRaises===1,"每条路径最多加注一次。");
    const legacy = source.raise_to_after_bet_50!==undefined;
    requireInput(!legacy || source.raise_to_after_open===undefined,"请使用一种加注配置格式。");
    const raises = legacy ? {50:source.raise_to_after_bet_50} : source.raise_to_after_open ?? {};
    fields(raises,opens.map(String),"加注配置");
    const raise_to_after_open = {};
    for (const [open, targets] of Object.entries(raises)) {
      const size = Number(open);
      requireInput(Array.isArray(targets) && targets.length<=maxRaises && targets.every(to=>
        bounded(to,size+1,stack) && (to===stack || to>=2*size)),"加到金额须达到最小加注额或为全下，每种首注最多一个加注金额。");
      if (targets.length) raise_to_after_open[open]=targets.slice();
    }
    const betting_model = {...rules,facing_all_in:["fold","call"],open_bets:opens.slice().sort((a,b)=>a-b),
      raise_to_after_open,max_raises_per_path:maxRaises};
    const model = {kind:"river",board,root_pot:rootPot,remaining_stacks:{oop:stack,ip:stack},
      oop_range:ranges.oop,ip_range:ranges.ip,betting_model};
    const supplied = input.config===undefined ? {} : input.config;
    fields(supplied,Object.keys(defaults),"运行配置");
    const config = {...defaults,...supplied};
    requireInput(Number.isFinite(config.targetBB) && config.targetBB>=1e-8 && config.targetBB<=1 &&
      bounded(config.maxIterations,1,200000) && bounded(config.maxTimeMs,1,30000),
    "可利用度目标须为 0.00000001 至 1 BB，迭代为 1 至 200000 次，时间预算为 1 至 30000 毫秒。");
    const tree = describeTree(betting_model);
    const context = {game:"no_limit_holdem",street:"river",sourceTableSize:null,playerCount:2,
      positions:{oop:"OOP",ip:"IP"},actionOrder:seats,priorActionLine:null,blindsAnteStraddle:null,rake:0,
      assumedRanges:true,board,chipsPerBB,rootPotBB:rootPot/chipsPerBB,rootPaidBB:{oop:0,ip:0},rootToCallBB:0,
      stacksBB:{oop:stack/chipsPerBB,ip:stack/chipsPerBB},tree,evReference:"incremental_from_decision"};
    const treeEntries = Object.entries(tree);
    const coverageDetail = {deckCombos:1326,boardLegalCombos:1081,boardBlockedCombos:245,bySeat,
      decisionNodes:treeEntries.length,terminalNodes:treeEntries.reduce((total,[history,node])=>
        total+node.actions.filter(action=>!tree[historyAfter(history,action)]).length,0)};
    return {model,context,config,input:{...model,chipsPerBB,config},coverageDetail};
  }

  async function prepare(input) {
    const value = normalize(input);
    const crypto = globalThis.crypto?.subtle ?? (typeof require==="function" ? require("node:crypto").webcrypto.subtle : null);
    if (!crypto) fail("HASH_UNAVAILABLE","此页面不能计算模型指纹。");
    const bytes = new TextEncoder().encode(JSON.stringify([schemaVersion,solverVersion,value.input,value.context]));
    const digest = new Uint8Array(await crypto.digest("SHA-256",bytes));
    return {...value,modelHash:Array.from(digest,n=>n.toString(16).padStart(2,"0")).join(""),solverVersion};
  }

  function measureQuality(prepared, outcome) {
    const {context,config} = prepared;
    const {evaluation,status,iterations,elapsedMs} = outcome;
    const target = config.targetBB, bb = context.chipsPerBB;
    const met = evaluation.exploitability <= target*bb;
    if (!complete(evaluation.exploitability) || !complete(evaluation.nash_conv) || !complete(elapsedMs) ||
        !bounded(iterations,0,config.maxIterations) || !finishes.includes(status) || (status==="converged")!==met ||
        status==="iteration_limit" && iterations!==config.maxIterations) {
      fail("INVALID_RESULT","计算结果缺少一致的独立质量指标或停止状态。");
    }
    const unitPair = values => values.map(n=>n/bb);
    return {status:met ? "passed" : "budget_exhausted",trainingReady:met && evaluation.exploitability<=defaultTargetBB*bb,
      metricName:"exploitability",metricValue:evaluation.exploitability/bb,target,unit:"BB/hand",
      nashConvBB:evaluation.nash_conv/bb,rootEvBB:unitPair(evaluation.root_ev),bestResponseBB:unitPair(evaluation.best_response_ev),
      gainsBB:unitPair(evaluation.gains),iterations,stopReason:status,elapsedMs};
  }
  function record(prepared, outcome) {
    const {modelHash,input,model,context,config,coverageDetail} = prepared;
    const {policy,evaluation,status,algorithm:usedAlgorithm} = outcome;
    if (usedAlgorithm!==algorithm || !same(outcome.model,model)) fail("INVALID_RESULT","计算结果与请求模型或算法不一致。");
    const quality = measureQuality(prepared,outcome);
    return {schemaVersion,modelHash,solverVersion,modelId:modelHash,sourceType:"local_solver",status,input,model,context,config,
      coverage:"explicit_legal_combos",coverageDetail,quality,policy,evaluation,
      provenance:{algorithm,averaging:"own_reach_weighted_discounted_average",method:"exact_enumeration",seed:null,
        generatedAt:new Date().toISOString()}};
  }
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  function validRecord(prepared, saved) {
    try {
      if (!saved || saved.schemaVersion!==schemaVersion || saved.modelHash!==prepared.modelHash ||
          saved.modelId!==saved.modelHash || saved.solverVersion!==solverVersion || saved.sourceType!=="local_solver" ||
          saved.coverage!=="explicit_legal_combos" || saved.provenance?.algorithm!==algorithm ||
          saved.provenance.method!=="exact_enumeration" || !Number.isFinite(Date.parse(saved.provenance.generatedAt)) ||
          !["input","model","context","config","coverageDetail"].every(key=>same(prepared[key],saved[key]))) return false;
      const {status, evaluation, policy, quality} = saved;
      const {gains,root_ev,best_response_ev,nash_conv,exploitability,compatible_pairs} = evaluation;
      const legalPairs = saved.model.oop_range.reduce((sum,row)=>!row.weight || conflicts(row.cards,saved.model.board) ? sum :
        sum+saved.model.ip_range.filter(h=>h.weight && !conflicts(h.cards,saved.model.board) && !conflicts(h.cards,row.cards)).length,0);
      if (compatible_pairs!==legalPairs || ![gains,root_ev,best_response_ev].every(pair=>
        Array.isArray(pair) && pair.length===2 && pair.every(Number.isFinite)) ||
        !gains.every(complete) || Math.abs(root_ev.reduce((a,b)=>a+b)-prepared.model.root_pot)>1e-8 ||
        !gains.every((gain,i)=>Math.abs(Math.max(0,best_response_ev[i]-root_ev[i])-gain)<=1e-8) ||
        nash_conv!==gains[0]+gains[1] || exploitability!==nash_conv/2 ||
        !same(quality,measureQuality(prepared,{status,evaluation,iterations:quality.iterations,elapsedMs:quality.elapsedMs}))) return false;
      const nodes = Object.entries(prepared.context.tree);
      if (Object.keys(policy).length!==nodes.length || Object.keys(evaluation.infos).length!==nodes.length) return false;
      return nodes.every(([history,{actor,actions}])=>{
        const combos = prepared.coverageDetail.bySeat[actor].filter(({state})=>state!=="zero_weight" && state!=="board_blocked");
        if (Object.keys(policy[history]).length!==combos.length || Object.keys(evaluation.infos[history]).length!==combos.length) return false;
        return combos.every(({combo})=>{
          const frequencies = policy[history][combo], info = evaluation.infos[history][combo];
          const reachable = Number.isFinite(info.log_reach);
          return complete(info.reach) && info.reach<=1 && (info.log_reach===null || reachable) &&
            (reachable || info.reach===0) && Object.keys(frequencies).length===actions.length &&
            Object.keys(info.action_ev).length===actions.length && actions.every(action=>
              complete(frequencies[action]) && frequencies[action]<=1 &&
              (reachable ? Number.isFinite(info.action_ev[action]) : info.action_ev[action]===null)) &&
            Math.abs(actions.reduce((sum,action)=>sum+frequencies[action],0)-1)<=1e-8;
        });
      });
    } catch { return false; }
  }

  function decisions(result) {
    return Object.entries(result.context.tree).map(([history,{actor,actions}])=>({history,actor,
      isFacingBet:actions.includes("fold"),combos:result.coverageDetail.bySeat[actor].map(row=>{
        const info = result.evaluation.infos[history][row.combo];
        const reached = Number.isFinite(info?.log_reach);
        return {...row,status:reached?"available":"unreachable",reachWeight:reached?info.reach:0};
      })}));
  }
  function query(result,history,combo) {
    const base = {sourceType:result.sourceType,modelId:result.modelId,modelHash:result.modelHash,solverVersion,
      sourceVersion:schemaVersion,context:result.context,coverage:result.coverage,quality:result.quality,provenance:result.provenance};
    const node = Object.hasOwn(result.context.tree,history) ? result.context.tree[history] : null;
    if (!node) return {...base,status:"unsupported",reason:"unknown_history",actions:[],choices:[]};
    const ownCards = typeof combo==="string" ? combo.trim().split(/\s+/u) : combo;
    const hasCards = validCards(ownCards,2);
    const key = hasCards ? ownCards.slice().sort(cardOrder).join(" ") : null;
    const {actor} = node, bb = base.context.chipsPerBB;
    const publicHistory = history==="root" ? [] : history.split("/");
    const paid = {oop:0,ip:0};
    for (const [i, action] of publicHistory.entries()) {
      if (action.includes(":")) paid[seats[i%2]] = Number(action.split(":")[1]);
    }
    const own = paid[actor], other = paid[actor==="oop"?"ip":"oop"];
    const toCallBB = (other-own)/bb;
    const context = {...base.context,history,publicHistory,actor,potBB:(result.model.root_pot+own+other)/bb,
      toCallBB,ownPaidBB:own/bb,otherPaidBB:other/bb,remainingStackBB:(result.model.remaining_stacks[actor]-own)/bb};
    const scope = result.coverageDetail.bySeat[actor].find(row=>row.combo===key);
    const info = result.evaluation.infos[history][key];
    const reached = Number.isFinite(info?.log_reach);
    const unavailable = scope || (hasCards && conflicts(ownCards,context.board));
    const status = reached ? "available" : unavailable ? "unreachable" : "missing";
    let reason = null;
    if (!hasCards) reason="invalid_combo";
    else if (status!=="available") reason=conflicts(ownCards,context.board) ? "board_blocked" :
      !scope ? "out_of_model_range" : scope.state==="modeled" ? "zero_node_reach" : scope.state;
    const choices = node.actions.map(action=>{
      const [kind,rawTarget] = action.split(":");
      const value = reached ? info.action_ev[action] : null;
      const evBB = value===null ? null : kind==="fold" ? 0 : (value+own)/bb;
      return {kind,action,available:true,frequency:reached ? result.policy[history][key][action] : null,
        evBB,evSemantics:"forced_action_average_continuation",sourcePrecision:"float64",
        amountBB:rawTarget ? (Number(rawTarget)-own)/bb : kind==="call" ? toCallBB : 0,
        targetBB:rawTarget ? Number(rawTarget)/bb : null};
    });
    const kinds = node.actions.includes("fold") ? ["fold","call","raise"] : ["check","bet"];
    const actions = kinds.map(kind=>{
      const sizes = choices.filter(choice=>choice.kind===kind);
      const frequency = reached && sizes.length ? sizes.reduce((sum,s)=>sum+s.frequency,0) : null;
      const positive = sizes.filter(s=>s.frequency>0);
      const mixedEv = positive.length && positive.every(s=>s.evBB!==null) ?
        positive.reduce((value,s)=>value+s.frequency/frequency*s.evBB,0) : null;
      return {kind,action:kind,available:sizes.length>0,frequency,
        evBB:sizes.length===1 ? sizes[0].evBB : mixedEv,
        evSemantics:sizes.length===1 ? "forced_action_average_continuation" : "conditional_on_action_group",sourcePrecision:"float64"};
    });
    return {...base,context,status,reason,combo:key,reachWeight:reached ? info.reach : 0,actions,choices};
  }

  const range = (...entries) => entries.map(entry=>{
    const [a,b,weight] = entry.split(" ");
    return {cards:[a,b],weight:weight===undefined ? 1 : Number(weight)};
  });
  const presets = [
    {id:"value",label:"价值下注",description:"配对牌面上的葫芦、较弱成牌与跟注范围。",input:{
      board:["Kc","8d","4h","2s","2c"],root_pot:12,remaining_stacks:{oop:9,ip:9},
      oop_range:range("Ks Kh","Kd Jd","Qc 6c 0.5"),ip_range:range("As Kd","8c 8s","Qs Jh"),
      betting_model:{open_bets:[6],max_raises_per_path:0}}},
    {id:"bluff",label:"诈唬与抓诈唬",description:"干燥河牌，强牌与落空手牌面对能抓诈唬的口袋对子。",input:{
      board:["2c","3d","7h","9s","Jc"],root_pot:10,remaining_stacks:{oop:8,ip:8},
      oop_range:range("Jd Js","4d 5h","Td Th 0.75"),ip_range:range("Qd Qh","Ad As"),
      betting_model:{open_bets:[5],max_raises_per_path:0}}},
    {id:"blocker",label:"阻断与范围",description:"三张黑桃牌面，比较有无 A♠ 时对手可持有的同花范围。",input:{
      board:["Qs","8s","2d","7s","3c"],root_pot:20,remaining_stacks:{oop:30,ip:30},chipsPerBB:2,
      oop_range:range("As Ks","As 4d 0.75","Ah 4d 0.75","Qs Jd","Td Tc 0"),
      ip_range:range("As Js","Ks 9s","Qd Jc 0.5","8c 8d"),
      betting_model:{open_bets:[10,20],raise_to_after_open:{10:[30]},max_raises_per_path:1}}}
  ];
  return {algorithm,solverVersion,defaultTargetBB,presets,normalize,prepare,record,validRecord,decisions,query};
}
const PokerLocalRiver=createPokerLocalRiver();
if (typeof module!=="undefined" && module.exports) module.exports=PokerLocalRiver;
