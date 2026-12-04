/* The policy's only table input is the acting seat's public view. */
const BattleBots = (() => {
  const node = typeof module !== "undefined" && module.exports;
  const scorer = (node ? require("../web/equity.js") : createPokerEngine)().score;
  const engine = node ? require("./engine.js") : BattleEngine;
  const preflop = node ? require("./preflop-policy.js") : BattlePreflopPolicy;
  const showdown = node ? require("./showdown-policy.js") : BattleShowdownPolicy;
  // Looseness shifts the price at which a hand is continued. Aggression shifts the raise threshold.
  const styles = {
    standard: {label:"标准型", tendency:"按位置选牌，常用中等尺度下注。", loose:0, aggressive:0},
    tag: {label:"紧凶型", tendency:"入池范围较紧，强牌主动加注。", loose:-0.065, aggressive:0.070},
    lag: {label:"松凶型", tendency:"后位扩大入池范围，常主动争夺底池。", loose:0.065, aggressive:0.075},
    careful: {label:"保守型", tendency:"面对大注容易放弃，价值下注偏少。", loose:-0.085, aggressive:-0.085},
    caller: {label:"跟注偏多型", tendency:"中等成牌常跟注，主动加注较少。", loose:0.105, aggressive:-0.095},
    maniac: {label:"过度激进型", tendency:"偏爱大尺度，弱听牌也常施压。", loose:0.090, aggressive:0.145}
  };
  // First five seats form the short table. The last three extend the same field to nine.
  const fields = [
    ["caller","careful","caller","standard","maniac", "careful","lag","caller"],
    ["careful","standard","maniac","caller","lag", "caller","tag","careful"],
    ["standard","tag","caller","lag","careful", "maniac","standard","caller"],
    ["tag","lag","standard","maniac","careful", "tag","caller","standard"],
    ["standard","tag","lag","tag","caller", "lag","standard","careful"],
    ["tag","standard","lag","standard","lag", "tag","careful","maniac"]
  ];
  const abilities = [0.10,0.28,0.46,0.64,0.82,1.00];
  const aliases = ["青竹","远帆","秋水","杉木","北辰","石榴","云杉","麦穗","浅川","冬青","新月","琥珀"];
  const categorySize = 8192 * 8192;
  const clamp = (x,min,max) => Math.max(min,Math.min(x,max));
  const rank = card => card >> 2;
  const suit = card => card % 4;

  function next(state) {
    return (Math.imul(state,1664525) + 1013904223) >>> 0;
  }

  function roster(roomId,size,seed) {
    if (!Number.isInteger(roomId) || roomId < 1 || roomId > 6 || ![6,9].includes(size))
      throw Error("机器人席位配置无效。");
    let state = seed >>> 0;
    function random() { state = next(state); return state / 4294967296; }
    function shuffle(items) {
      for (let i = items.length-1; i > 0; i--) {
        const j = Math.floor(random()*(i+1));
        [items[i],items[j]] = [items[j],items[i]];
      }
      return items;
    }
    const names = shuffle(aliases.slice());
    const roles = shuffle(fields[roomId-1].slice(0,size-1));
    return [null,...roles.map((role,i) => ({
      name:names[i], role, roleName:styles[role].label, tendency:styles[role].tendency,
      ability:abilities[roomId-1], appetite:(random()-0.5)*0.05, sizing:(random()-0.5)*0.16
    }))];
  }

  function position(view,seat) {
    // Count in fixed postflop order, including opponents all-in only when counting field strength elsewhere.
    const order = [];
    for (let step=1; step<=view.players.length; step++) {
      const index=(view.button+step)%view.players.length;
      if (!view.players[index].folded && (view.players[index].stack>0 || index===seat)) order.push(index);
    }
    return order.length>1 ? order.indexOf(seat)/(order.length-1) : 0.5;
  }

  function startingHand(hole,depthBB,ability) {
    const [high,low] = hole.map(rank).sort((a,b)=>b-a);
    const suited = suit(hole[0])===suit(hole[1]);
    const pair = high===low;
    const connected = high-low<=2 && !pair;
    const short = clamp((40-depthBB)/35,0,1);
    const deep = clamp((depthBB-30)/90,0,1);
    if (pair) return 0.56 + high*0.039 + ability*(high<6 ? 0.042*deep-0.10*short : 0.045*short);
    const broadways = low>=8;
    return 0.13 + high*0.027 + low*0.024 + (suited?0.072:0) + (connected?0.040:0)
      + (broadways?0.047:0) + (high===12?0.045:0)
      + ability*((suited && connected ? 0.055*deep-0.080*short : 0) + (broadways?0.055*short:0));
  }

  function straightDraw(cards,board) {
    const mask = cards.reduce((bits,c)=>bits | (1<<rank(c)),0);
    const publicMask = board.reduce((bits,c)=>bits | (1<<rank(c)),0);
    let outs = 0;
    for (let low = -1; low <= 8; low++) {
      const run = low<0 ? (1<<12)|15 : 31<<low;
      const missing = run & ~mask;
      if (missing && !(missing & (missing-1)) && (run & mask & ~publicMask)) outs |= missing;
    }
    return outs ? (outs & (outs-1) ? 0.115 : 0.055) : 0;
  }

  // Rank this made hand against all blocker-compatible hands on the same board.
  // On flop and turn this compares present hands. It does not value draws or future cards.
  function relativeHand(hole,board,score) {
    const blocked = new Set([...hole,...board]);
    const deck = Array.from({length:52},(_,i)=>i).filter(c=>!blocked.has(c));
    const opponent = [0,0];
    let beaten = 0, tied = 0;
    for (let i=0; i<deck.length-1; i++) {
      opponent[0] = deck[i];
      for (let j=i+1; j<deck.length; j++) {
        opponent[1] = deck[j];
        const otherScore = scorer(opponent,board);
        beaten += Number(otherScore<score);
        tied += Number(otherScore===score);
      }
    }
    const combinations = deck.length*(deck.length-1)/2;
    return {percentile:(beaten+tied/2)/combinations, unbeaten:beaten+tied===combinations,
      uniqueBest:beaten===combinations, everyoneTies:tied===combinations};
  }

  function boardHand(hole,board) {
    const all = hole.concat(board);
    const ranks = board.map(rank);
    const highest = Math.max(...ranks);
    const pocket = hole.map(rank);
    const paired = pocket[0]===pocket[1];
    const high = Math.max(...pocket);
    const score = scorer(hole,board);
    const category = Math.floor(score/categorySize);
    const boardScore = scorer([],board);
    const boardCategory = Math.floor(boardScore/categorySize);
    const river = board.length===5;
    const suits = [0,0,0,0];
    for (const card of board) suits[suit(card)]++;
    const fourFlush = Math.max(...suits)>=4;
    const matches = pocket.filter(r=>ranks.includes(r));
    const ownPair = paired || matches.length>0;
    const pairRank = paired ? high : Math.max(-1,...matches);
    const overcards = pocket.filter(r=>r>highest).length;
    let strength;
    if (category===0 || !ownPair && category===boardCategory && category<=3) {
      strength = 0.10 + high*0.013 + overcards*0.040;
    } else if (category===1 || category===2 && boardCategory===1 && (paired || matches.length===1)) {
      strength = (pairRank>=highest ? 0.66 : pairRank>=highest-3 ? 0.51 : 0.40)
        + (paired && high>highest ? 0.07 : 0) + (paired ? 0 : Math.max(...pocket.filter(r=>r!==pairRank),0)*0.006);
    } else {
      strength = [0,0,0.82,0.88,0.93,0.95,1.03,1.09,1.12][category];
    }
    const royalFlush = score===8*categorySize+13;
    const relative = river || category>=2 ? relativeHand(hole,board,score) : null;
    if (river && score===boardScore) strength = 0.12+0.45*relative.percentile;
    else if (category>=2) strength = 0.35*strength+0.65*(0.22+0.90*relative.percentile);
    if (fourFlush && category<5) strength-=0.13;
    const flushDraw = board.length<5 && category<5 && [0,1,2,3].some(s =>
      suits[s]<4 && hole.some(c => suit(c)===s) && all.filter(c=>suit(c)===s).length===4);
    const straight = board.length<5 && category<4 ? straightDraw(all,board) : 0;
    const draw = (flushDraw?0.155:0)+straight;
    // Before the river, a made royal uses a private card and at least three board
    // cards of one suit. Neither the same royal nor a second suit can catch up.
    const lockedRoyal = !river && royalFlush;
    return {strength,draw,unbeatable:lockedRoyal || river && relative.unbeaten,
      uniqueBest:lockedRoyal || river && relative.uniqueBest,everyoneTies:river && relative.everyoneTies};
  }

  function certainCall(view,hand) {
    const {players,seat,legal,button,currentBet} = view;
    if (!legal.call || !hand.unbeatable) return false;
    const call = legal.callAmount;
    const refundAt = refunds => refunds.find(r=>r.seat===seat)?.amount || 0;
    const foldRefund = refundAt(engine.potLayers(players).refunds);
    const behind = players.some((p,i)=>i!==seat && !p.folded && p.stack>0 && p.streetBet<currentBet);
    // A tie or a win returns at least our entire contribution. Pending callers can
    // reduce the dead-money share, so use that lower bound while action remains open.
    if (behind && !hand.uniqueBest) return players[seat].contribution>foldRefund;

    const afterCall = players.map((p,i)=>i===seat ? {...p,contribution:p.contribution+call} : p);
    const {pots,refunds} = engine.potLayers(afterCall);
    let payout = refundAt(refunds);
    for (const {amount,eligible} of pots) {
      if (!eligible.includes(seat)) continue;
      payout += hand.uniqueBest ? amount : engine.splitAwards(amount,eligible,button,players.length).find(a=>a.seat===seat).amount;
    }
    return payout-call>foldRefund;
  }

  function decide(view,profile,rngState) {
    const {legal,bb,seat,players,board} = view;
    const me = players[seat];
    const hole = view.hole;
    const others = players.filter((p,i) => i!==seat && !p.folded);
    const ability = profile.ability;
    const style = styles[profile.role];
    const loose = style.loose+profile.appetite;
    const call = legal.callAmount;
    const potAfter = call + players.reduce((sum,p)=>sum+Math.min(p.contribution,me.contribution+call),0);
    const price = call/Math.max(1,potAfter);
    const bet = view.currentBet;
    // Different stacks can contest different amounts. Use the deepest contestable opponent for future sizing.
    const effective = Math.min(me.stack-call,Math.max(0,...others.map(p=>p.stack-Math.max(0,bet-p.streetBet))));
    const depth = (effective+call)/bb;
    const spr = effective/Math.max(bb,potAfter);
    const streetActions = view.history.filter(a=>a.street===view.street);
    const raises = streetActions.filter(a=>a.type==="raise");
    const aggression = raises.length;
    const opponentRaises = raises.filter(a=>a.seat!==seat);
    const lastRaiser = opponentRaises[opponentRaises.length-1];
    const rel = position(view,seat)-0.5;
    const pre = view.street==="preflop";
    const crowded = pre ? (others.length-2)/7 : Math.max(0,others.length-1)/4;
    const state = next(rngState);
    const heuristic = action => ({action,rngState:state,basis:{type:"heuristic"}});
    const teaching = pre ? preflop.choose(view,{loose,aggressive:style.aggressive}) : null;
    if (teaching && teaching.type!=="raise")
      return {action:{type:teaching.type},rngState:state,basis:teaching.basis};
    const roll = state/4294967296;
    const mix = (roll-0.5)*0.035;
    let strength, draw = 0, knownCall = false;
    if (pre) {
      strength = startingHand(hole,depth,ability);
    } else {
      const hand = boardHand(hole,board);
      strength = hand.strength;
      draw = hand.draw;
      knownCall = certainCall(view,hand);
      if (knownCall && hand.everyoneTies)
        return {action:{type:"call"},rngState:state,basis:{type:"certain_showdown"}};
    }
    // Pressure uses public betting history. A raise from early position and repeated raises narrow continuing ranges.
    const earlyRaiser = lastRaiser && (lastRaiser.seat-view.button+players.length)%players.length>=3 &&
      (lastRaiser.seat-view.button+players.length)%players.length < Math.ceil(players.length/2)+1;
    const read = ability*(Math.min(opponentRaises.length,3)*0.043 + (pre && earlyRaiser?0.036:0));
    const positionEdge = rel*(pre?0.22:0.14)*ability;
    const fieldCost = Math.min(1.6,Math.max(0,crowded))*(0.025+ability*0.10);
    const callCost = pre ? 0.28+price*(0.34+ability*0.16) : 0.24+price*(0.60+ability*0.25);
    const commitment = call/Math.max(1,me.stack);
    const pricePressure = commitment*(0.16+ability*0.12);
    const value = strength+draw*(board.length===3?1.0:0.73)+positionEdge-fieldCost+loose+mix;
    const continueAt = callCost+read+pricePressure;
    const raiseAt = (pre?0.655:0.635)+read+price*0.20+(opponentRaises.length?0.055:0)+pricePressure*0.40
      -style.aggressive - (!aggression && pre ? ability*0.045 : 0);
    const limpers = pre ? streetActions.filter(a=>a.type==="call").length : 0;
    const goodBluff = !pre && aggression===0 && others.length<=2 && (draw>0 || (rel>0 && board.length===5 && strength<0.35));
    const bluff = goodBluff && roll < clamp(0.10+style.aggressive+ability*rel*0.16,0.01,0.33);
    if (legal.canRaise && (teaching || value>=raiseAt || bluff)) {
      const fraction = 0.54 + style.aggressive + profile.sizing + ability*(
        (strength>0.80?0.16:0) + Math.min(0.23,crowded*0.15) - rel*0.08);
      // The chart supplies the action. Scale its raise using the chips still in play.
      const depthAdjustment = teaching ? clamp((effective/bb-100)*0.01,-0.25,0.25) : 0;
      let target;
      if (pre && !aggression) {
        const positionAdjustment = teaching ? -rel*0.50 : 0;
        target = bb*(2.4+limpers*(0.35+0.55*ability)+style.aggressive*1.9+profile.sizing
          +positionAdjustment+depthAdjustment);
      } else {
        const positionAdjustment = teaching && lastRaiser ?
          (rel+0.5>position(view,lastRaiser.seat) ? -0.06 : 0.14) : 0;
        target = bet+Math.max(bb,potAfter)*clamp(fraction+positionAdjustment+depthAdjustment,0.30,1.10);
      }
      if (spr<1.1 && value>=raiseAt+0.06 && ability>=0.45) target=bet+effective;
      const cap = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo,bet+effective));
      const action = {type:"raise",raiseTo:clamp(Math.round(target),legal.minRaiseTo,cap)};
      return teaching ? {action,rngState:state,basis:{...teaching.basis,sizing:"dynamic"}} : heuristic(action);
    }
    if (legal.check) return heuristic({type:"check"});
    if (knownCall) return {action:{type:"call"},rngState:state,basis:{type:"certain_showdown"}};
    const aces = pre && hole.every(c=>rank(c)===12);
    if (!aces) {
      const estimate = showdown.choose(view,state);
      if (estimate) return {...estimate,rngState:state};
    }
    // Discourage open limping in strong fields. Lower tiers still limp speculative hands and over-call.
    const limpCost = pre && !aggression ? ability*0.15 : 0;
    const type = legal.call && (aces || value>=continueAt+limpCost) ? "call" : "fold";
    return heuristic({type});
  }
  return {roster,decide};
})();
if (typeof module!=="undefined" && module.exports) module.exports=BattleBots;
