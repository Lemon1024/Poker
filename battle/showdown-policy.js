/* Only a seat view enters this range model. Each weight is a rule-based likelihood, not a fitted frequency. */
function createBattleShowdownPolicy() {
  const node = typeof module !== 'undefined' && module.exports;
  const engine = node ? require('./engine.js') : BattleEngine;
  const score = (node ? require('../web/equity.js') : createPokerEngine)().score;
  const analysis = (node ? require('./review.js').createBattleAnalysis : createBattleAnalysis)(score);
  const streets = ['preflop','flop','turn','river'];
  const samples = 144;
  const combos = [];
  for (let high=1; high<52; high++) for (let low=0; low<high; low++) combos.push([high,low]);

  function preflopScore([high,low]) {
    const hi=high>>2, lo=low>>2;
    return hi===lo ? 36+hi*2.5 : hi*2+lo+(high%4===low%4?4:0)+Math.max(0,4-(hi-lo));
  }

  // Equal hand ranks get the same mid-rank, even when most combos play the board.
  function percentiles(options, evaluate) {
    const sorted = options.map((hand,index)=>({index,value:evaluate(hand)})).sort((a,b)=>a.value-b.value);
    const result = new Float64Array(options.length);
    for (let from=0,to=0; from<sorted.length; from=to) {
      to = from+1;
      while (to<sorted.length && sorted[to].value===sorted[from].value) to++;
      const q = (from+to)/(2*sorted.length);
      for (let i=from; i<to; i++) result[sorted[i].index]=q;
    }
    return result;
  }

  function publicRanges(view) {
    const alive = view.players.map((p,seat)=>seat!==view.seat && !p.folded);
    const pressure = alive.map(()=>new Float64Array(4));
    const count = view.players.length;
    let pot = 0;
    for (const {seat,street,type,amount} of view.history) {
      const size = Math.min(1.6,(amount||0)/Math.max(view.bb,pot));
      pot += amount || 0;
      if (!alive[seat] || (type!=='raise' && type!=='call')) continue;
      const stage = streets.indexOf(street);
      if (stage<0) continue;
      // Earlier preflop positions commit with fewer hands. Bigger aggressive actions carry more evidence.
      const offset = (seat-view.bigBlindSeat-1+count)%count;
      const early = stage===0 && view.bigBlindSeat!==undefined ? 1-offset/(count-1) : 0;
      const signal = type==='raise' ? 0.90+size*1.35+early*0.60 : 0.35+size*0.88+early*0.24;
      pressure[seat][stage] = Math.min(3.4,pressure[seat][stage]+signal);
    }
    const blocked = new Set([...view.hole,...view.board]);
    const options = combos.filter(([a,b])=>!blocked.has(a) && !blocked.has(b));
    const ranks = streets.map((_,stage)=>{
      if (!pressure.some(row=>row[stage]>0)) return null;
      if (stage===0) return percentiles(options,preflopScore);
      const board = view.board.slice(0,stage+2);
      return percentiles(options,hand=>score(hand,board));
    });
    const ranges = {};
    for (let seat=0; seat<count; seat++) {
      const signals = pressure[seat];
      if (!alive[seat] || !signals.some(Boolean)) continue;
      ranges[seat] = options.map((hand,index)=>{
        let logWeight = 0;
        for (let stage=0; stage<4; stage++) if (signals[stage])
          logWeight += signals[stage]*(ranks[stage][index]-0.5);
        // Give bluffing and atypical lines nonzero weight. The bounds also keep multi-seat sampling viable.
        return {hand,weight:0.15+Math.exp(Math.max(-2.4,Math.min(2.4,logWeight)))};
      });
    }
    return ranges;
  }

  function closesBetting(view) {
    if (!view.legal.call) return false;
    const opponents = view.players.filter((p,seat)=>seat!==view.seat && !p.folded && p.stack>0);
    if (opponents.some(p=>p.streetBet!==view.currentBet)) return false;
    const actorHasChips = view.players[view.seat].stack > view.legal.callAmount;
    return view.street==='river' || opponents.length+Number(actorHasChips)<=1;
  }

  function choose(view, seed) {
    if (!closesBetting(view)) return null;
    const {seat,legal:{callAmount},players} = view;
    const afterCall = players.map((p,i)=>({...p,contribution:p.contribution+Number(i===seat)*callAmount}));
    const {pots,refunds} = engine.potLayers(afterCall);
    const getRefund = items => items.find(item=>item.seat===seat)?.amount || 0;
    const netCost = callAmount+getRefund(engine.potLayers(players).refunds)-getRefund(refunds);
    const eligible = pots.filter(p=>p.eligible.includes(seat));
    if (!eligible.length) return null;
    let result;
    try {
      result = analysis.estimate(view,samples,seed ^ 0x85ebca6b,publicRanges(view),
        {pots:eligible,splitAwards:engine.splitAwards});
    } catch (error) {
      if (error.code === 'RANGE_SAMPLES_INSUFFICIENT') return null;
      throw error;
    }
    const net = result.eligiblePot*result.share-netCost;
    // Leave near-zero estimates to the general policy, including one-chip decisions.
    const band = Math.max(1,2*result.eligiblePot*result.standardError);
    if (Math.abs(net)<=band) return null;
    return {action:{type:net>0?'call':'fold'},basis:{type:'estimated_showdown'}};
  }

  return {choose,publicRanges,closesBetting};
}
const BattleShowdownPolicy = createBattleShowdownPolicy();

if (typeof module !== 'undefined' && module.exports) module.exports = BattleShowdownPolicy;
