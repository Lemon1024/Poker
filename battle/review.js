/* This factory also runs in a blob Worker on a file:// desktop page. */
function createBattleAnalysis(score) {
  "use strict";
  // Freeze the pot after hero matches the current price. Future betting is outside this estimate.
  function contestedPots(view) {
    const amounts = view.players.map((p, seat) => p.contribution + (seat === view.seat ? view.legal.callAmount || 0 : 0));
    const levels = [...new Set(amounts.filter(x => x > 0))].sort((a,b) => a-b);
    const pots = [];
    let lower = 0;
    for (const upper of levels) {
      const paid = amounts.map((n,i) => n >= upper ? i : -1).filter(i => i !== -1);
      const eligible = paid.filter(i => !view.players[i].folded);
      if (paid.length > 1 && eligible.includes(view.seat)) pots.push({amount:(upper-lower)*paid.length, eligible});
      lower = upper;
    }
    return pots;
  }

  function estimate(view, samples, seed, ranges = {}, {pots = contestedPots(view), splitAwards, onSample} = {}) {
    if (!Number.isSafeInteger(samples) || samples < 1 || samples > 100000) throw Error("样本数无效");
    let state = seed >>> 0;
    function random() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    }
    const known = new Set([...view.hole, ...view.board]);
    const remaining = Array.from({length:52}, (_,i) => i).filter(i => !known.has(i));
    const opponents = view.players.map((p,i) => i !== view.seat && !p.folded ? i : -1).filter(i => i >= 0);
    const amount = pots.reduce((total,p) => total+p.amount,0);
    if (!amount) return {samples:0,eligiblePot:0,share:null};
    // Draw each weighted range independently and reject the entire colliding tuple.
    // Sequential renormalization would bias the marginal ranges of earlier seats.
    const weighted = opponents.filter(i => ranges[i]).map(seat => {
      let total = 0;
      const entries = ranges[seat].filter(({hand,weight}) => Number.isFinite(weight) && weight > 0 &&
        hand.length === 2 && hand[0] !== hand[1] && hand.every(c => remaining.includes(c)))
        .map(({hand,weight}) => ({hand,until:(total += weight)}));
      if (!total || !Number.isFinite(total)) throw Error("对手范围没有可用组合");
      return {seat,total,entries};
    });
    const uniform = opponents.filter(i => !ranges[i]);
    const hands = [];
    hands[view.seat] = view.hole;
    let sum = 0, squared = 0, count = 0;
    for (let tries = 0; count < samples; tries++) {
      if (tries > 10000 + samples * 150)
        throw Object.assign(Error("范围兼容样本不足"),{code:"RANGE_SAMPLES_INSUFFICIENT"});
      const used = new Set();
      let overlap = false;
      for (const {seat,total,entries} of weighted) {
        const pick = random()*total;
        let low = 0, high = entries.length-1;
        while (low < high) {
          const mid = (low+high) >>> 1;
          if (pick < entries[mid].until) high = mid;
          else low = mid+1;
        }
        const {hand} = entries[low];
        if (hand.some(c => used.has(c))) { overlap = true; break; }
        hand.forEach(c => used.add(c));
        hands[seat] = hand;
      }
      if (overlap) continue;
      const deck = weighted.length ? remaining.filter(c => !used.has(c)) : remaining.slice();
      let end = deck.length;
      function draw() {
        const index = Math.floor(random() * end);
        const card = deck[index];
        deck[index] = deck[--end];
        return card;
      }
      uniform.forEach(seat => { hands[seat] = [draw(),draw()]; });
      const board = view.board.slice();
      while (board.length < 5) board.push(draw());
      const strength = hands.map(hand => score(hand,board));
      if(onSample)onSample(strength);
      let won = 0;
      for (const pot of pots) {
        const best = Math.max(...pot.eligible.map(i => strength[i]));
        if (strength[view.seat] === best) {
          const winners = pot.eligible.filter(i => strength[i] === best);
          won += splitAwards ? splitAwards(pot.amount,winners,view.button,view.players.length)
            .find(award => award.seat === view.seat).amount : pot.amount/winners.length;
        }
      }
      const share = won/amount;
      sum += share;
      squared += share*share;
      count++;
    }
    const average = sum/count;
    return {samples:count,eligiblePot:amount,share:average,
      standardError:count > 1 ? Math.sqrt(Math.max(0,squared/count-average*average)/(count-1)) : null};
  }
  return {estimate,contestedPots};
}

const BattleReview = (() => {
  "use strict";
  const preflop = typeof module !== "undefined" && module.exports ? require("./preflop-policy.js") :
    typeof BattlePreflopPolicy === "undefined" ? null : BattlePreflopPolicy;
  function keyDecision(record) {
    if (Number.isInteger(record.autoReviewIndex) && record.decisions[record.autoReviewIndex]) return record.autoReviewIndex;
    let best = 0, largest = -1;
    record.decisions.forEach(({view,action},i) => {
      const cost = action.type==="raise" ? action.raiseTo-view.players[view.seat].streetBet : view.legal.callAmount || 0;
      if (cost > largest) {best=i;largest=cost;}
    });
    return best;
  }
  function explain({view,action}) {
    const cost = view.legal.callAmount || 0;
    const active = view.players.filter(p => !p.folded).length;
    let facts = "当时有 " + active + " 人仍在争池，底池 " + view.pot +
      (cost ? "，跟注需 " + cost + "。" : "，可以免费过牌。");
    const seat = view.players[view.seat];
    if (cost) {
      const eligible = createBattleAnalysis(null).contestedPots(view).reduce((n,p)=>n+p.amount,0);
      if (eligible) facts += "若跟注后直接摊牌，需要分得可争底池的 "+(100*cost/eligible).toFixed(1)+"% 才能抵回这次投入。";
    }
    let advice;
    if (action.type === "fold") advice = cost ? "弃牌放弃当前底池。复练时可先比较跟注价格与仍待行动的人数。" :
      "可以过牌时，过牌能免费保留争池资格。";
    else if (action.type === "raise") {
      const amount=action.raiseTo-seat.streetBet;
      advice = "加到 "+action.raiseTo+" 时实际又投入 "+amount+"，行动后余 "+(seat.stack-amount)+"。"+
        (active>2?"多人底池中，要一并考虑其余仍能跟注或再加注的对手。":"考虑对手愿意跟注的较弱牌，以及可能弃掉的较强牌。");
    }
    else if (action.type === "check") advice = "过牌保留筹码；身后还有人行动时，仍可能需要面对下注。";
    else advice = "跟注保留争池资格。后续下注和多人竞争都会影响这次投入的回报。";
    return {facts,advice};
  }
  function settlement(record, seatName = seat => seat === 0 ? "你" : `${seat+1} 号位`) {
    const pots = record.pots || [];
    const winners = [...new Set(pots.flatMap(pot => pot.awards.map(award => award.seat)))];
    let outcome = "本手已经结算";
    if (winners.length === 1) {
      outcome = seatName(winners[0]) + "获池" + (record.showdown === false ? " · 其余玩家弃牌" : " · 摊牌结果");
    } else if (winners.length > 1) {
      outcome = winners.map(seatName).join("、") + (pots.length === 1 ? "平分底池" : "多人获池");
    }
    return {net:record.net,outcome,pots,refunds:record.refunds || [],stack:record.stack,wallet:record.wallet,
      cashout:record.cashout,shown:record.shown || []};
  }
  function decisionAmounts({view,action}) {
    const facedCallAmount = view.legal.callAmount || 0;
    const actualInvested = action.type === "raise" ? action.raiseTo - view.players[view.seat].streetBet :
      action.type === "call" ? facedCallAmount : 0;
    return {actualInvested,facedCallAmount};
  }
  function teachingNote({view,action},ranges) {
    if (!preflop || ranges === null) return null;
    const sixHandedChart = Array.isArray(ranges?.positions);
    const match = preflop.context(view,sixHandedChart ? undefined : ranges);
    if (!match || (sixHandedChart && match.spot.size !== 6)) return null;
    const {spot,hand} = match;
    const {hero,opponent,mode,metadata} = spot;
    const move = action.type === "raise" ? spot.actions[0] : action.type;
    const advice = sixHandedChart ? ranges.recommend(spot,hand) : match.advice;
    const tier = advice.tiers?.[move];
    if (!tier) return null;
    const scenario = [hero,opponent && "对 "+opponent,{open:"主动开池",vsOpen:"面对开池",vsThreeBet:"面对 3-bet"}[mode]].filter(Boolean).join(" · ");
    const label = {high:"首选",low:"备选",avoid:"不建议"}[tier];
    const actionName = {raise:"加注",call:"跟注",fold:"弃牌"}[action.type];
    const sizing = action.type === "raise" ? `教学参考加到 ${match.raiseTo} 筹码（表中 ${spot.raiseTo} BB 按整筹码换算），你实际加到 ${action.raiseTo} 筹码。` : "";
    return {priority:tier === "avoid" ? 1 : 0,focus:`${actionName}动作落在教学范围的「${label}」档。`,
      reason:`当时的桌型、起始有效筹码和前序下注尺度与 ${scenario} 的教学条件一致。依据为${metadata.source}（${metadata.version}）。${sizing}`,
      next:`用同一局面查询 ${hand} 的首选与备选动作。`,basis:"教学范围",scenario};
  }
  function focus(record, ranges) {
    const decisions = record.decisions.map((decision,index) => {
      const {view,action} = decision;
      const amounts = decisionAmounts(decision);
      const impact = Math.max(amounts.actualInvested,amounts.facedCallAmount);
      const base = {id:record.id,index,street:view.street,action,impact,...amounts};
      if (view.legal.check && action.type === "fold") {
        return {...base,priority:2,basis:"规则事实",focus:"当时可以免费过牌。",
          reason:"过牌能保留争池资格，本次无需再投入筹码。",next:"行动前确认跟注价格是否为 0。"};
      }
      const note = teachingNote(decision,ranges);
      if (note) return {...base,...note};
      const faced = amounts.facedCallAmount > amounts.actualInvested;
      return {...base,priority:0,basis:"启发式回看",
        focus:faced ? "当时面对需要投入筹码才能跟注的下注。" :
          amounts.actualInvested ? "这是本手投入筹码的一次决定。" : "回看当时的公共牌与行动顺序。",
        reason:view.street === "preflop" ? "这个局面或前序下注尺度缺少匹配的教学节点。当前分析不足以判定最优动作。" :
          "当前分析不足以判定最优动作。",
        next:faced ? "比较当时的跟注价格、可争底池和仍待行动的对手。" :
          "根据当时的底池、对手人数和剩余筹码，比较可选动作。"};
    });
    return decisions.sort((a,b)=>b.priority-a.priority||b.impact-a.impact).slice(0,1);
  }
  function workerMain() {
    const analysis = createBattleAnalysis(createPokerEngine().score);
    self.onmessage = ({data}) => {
      const {token,id,index,view} = data;
      let seed = 2166136261;
      for (const char of id + "/" + index) seed = Math.imul(seed ^ char.charCodeAt(0),16777619);
      try { self.postMessage({token,id,index,result:analysis.estimate(view,1600,seed)}); }
      catch (err) { self.postMessage({token,id,index,error:err.message}); }
    };
  }
  function runner() {
    let token = 0, worker = null, url = null;
    function cancel() {
      token++;
      if (worker) worker.terminate();
      if (url) URL.revokeObjectURL(url);
      worker = url = null;
    }
    function start(id,index,view,show) {
      cancel();
      const current = token;
      const finish = data => {
        if (current !== token || data.id !== id || data.index !== index || data.token !== current) return;
        cancel();
        show(data);
      };
      try {
        const code = [createPokerEngine.toString(), createBattleAnalysis.toString(),"("+workerMain.toString()+")();"].join("\n");
        url = URL.createObjectURL(new Blob([code],{type:"application/javascript"}));
        worker = new Worker(url);
        worker.onmessage = ({data}) => finish(data);
        worker.onerror = () => finish({token:current,id,index,error:"后台抽样暂不可用"});
        worker.postMessage({token:current,id,index,view});
      } catch (err) { finish({token:current,id,index,error:err.message}); }
    }
    return {start,cancel};
  }
  function botReason(basis) {
    const names={protection:"保护性下注",value:"价值下注","thin-value":"薄价值下注","semi-bluff":"半诈唬","pure-bluff":"纯诈唬",
      steal:"偷盲","re-steal":"反偷盲",cbet:"持续下注","delayed-cbet":"延迟持续下注",probe:"试探下注",
      "turn-barrel":"转牌继续施压","triple-barrel":"河牌第三枪","river-barrel":"河牌继续施压",
      "check-raise":"过牌加注",control:"过牌控制底池",defend:"防守跟注",fold:"弃牌",
      certain:"确定分池收益",fallback:"安全回退"};
    return [names[basis.strategyClass],names[basis.line],basis.budgetFallback?"预算不足":"",
      basis.boardTexture==="scare"?"公共牌改变了范围优势":"",
      basis.modelSource==="opponent-adjusted"?"参考此前公开行动":"",
      basis.modelSource==="solver"?"受限河牌模型":""].filter(Boolean).join(" · ");
  }
  return {botReason,explain,keyDecision,decisionAmounts,settlement,focus,runner};
})();
if (typeof module !== "undefined" && module.exports) module.exports = {createBattleAnalysis,BattleReview};
