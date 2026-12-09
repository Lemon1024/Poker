/* The policy's only table input is the acting seat's public view. */
function createBattleBots() {
  const node = typeof module !== "undefined" && module.exports;
  const scorer = (node ? require("../web/equity.js") : createPokerEngine)().score;
  const engine = node ? require("./engine.js") : BattleEngine;
  const preflop = node ? require("./preflop-policy.js") : BattlePreflopPolicy;
  const reads = node ? require("./opponent-model.js") : BattleOpponents;
  const responseModel = node ? require("./response-model.js") : BattleResponse;
  const policy = node ? require("./bluff-policy.js") : BattleBluff;
  const texture = node ? require("./board-texture.js") : BattleTexture;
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
    return {strength,draw,category,relative:relative?.percentile??null,unbeatable:lockedRoyal || river && relative.unbeaten,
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

  function proposal(view,profile,rngState,postHand,match) {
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
    const teaching = pre ? preflop.choose(view,{loose,aggressive:style.aggressive},match) : null;
    if (teaching && teaching.type!=="raise")
      return {action:{type:teaching.type},rngState:state,basis:teaching.basis};

    let strength, draw = 0, knownCall = false;
    if (pre) {
      strength = startingHand(hole,depth,ability);
    } else {
      const hand = postHand;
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
    const value = strength+draw*(board.length===3?1.0:0.73)+positionEdge-fieldCost+loose;
    const continueAt = callCost+read+pricePressure;
    const raiseAt = (pre?0.655:0.635)+read+price*0.20+(opponentRaises.length?0.055:0)+pricePressure*0.40
      -style.aggressive - (!aggression && pre ? ability*0.045 : 0);
    const limpers = pre ? streetActions.filter(a=>a.type==="call").length : 0;
    if (legal.canRaise && (teaching || value>=raiseAt || (!pre && !aggression && draw>0 && others.length<=2))) {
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

      const cap = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo,bet+effective));
      const action = {type:"raise",raiseTo:clamp(Math.round(target),legal.minRaiseTo,cap)};
      return teaching ? {action,rngState:state,basis:{...teaching.basis,sizing:"dynamic"}} : heuristic(action);
    }
    if (legal.check) return heuristic({type:"check"});
    if (knownCall) return {action:{type:"call"},rngState:state,basis:{type:"certain_showdown"}};
    const aces = pre && hole.every(c=>rank(c)===12);
    // Discourage open limping in strong fields. Lower tiers still limp speculative hands and over-call.
    const limpCost = pre && !aggression ? ability*0.15 : 0;
    const type = legal.call && (aces || value>=continueAt+limpCost) ? "call" : "fold";
    return heuristic({type});
  }
  // All values are virtual chips measured from this decision. Never persist private diagnostics.
  const version="range-risk-2.0";
  const analyse=(node?require("./review.js").createBattleAnalysis:createBattleAnalysis)(scorer);
  const cache=new Map();
  let hits=0,misses=0;
  const cacheStats=()=>({hits,misses,size:cache.size});
  const pool=[];
  for(let a=1;a<52;a++) for(let b=0;b<a;b++) pool.push([a,b]);
  pool.sort((a,b)=>startingHand(b,100,.65)-startingHand(a,100,.65));

  function terminal(pot,cost,share) {
    const price=cost/Math.max(1,pot+cost), ev=share*(pot+cost)-cost;
    return {price,ev,type:ev>=0?"call":"fold"};
  }
  function layers(v,cost,responses=null) {
    const players=v.players.map((p,i)=>{
      const extra=i===v.seat?cost:responses?.get(i)??0;
      return {...p,contribution:p.contribution+extra,
        folded:p.folded || Boolean(responses && i!==v.seat && p.stack && !responses.has(i))};
    });
    const split=engine.potLayers(players);
    const pots=split.pots.filter(x=>x.eligible.includes(v.seat));
    const refund=split.refunds.find(x=>x.seat===v.seat)?.amount||0;
    return {pots,refund,total:pots.reduce((s,x)=>s+x.amount,0)};
  }
  function context(v) {
    const {seat,bb,players,legal:L,history,street,currentBet}=v, me=players[seat];
    const opponents=players.filter((p,i)=>i!==seat&&!p.folded);
    const line=history.filter(a=>a.street===street);
    const raises=line.filter(a=>a.type==="raise"), last=raises.at(-1);
    const pos=i=>(i+players.length-(v.bigBlindSeat??(v.button+2))-1)%players.length;
    const costs=layers(v,L.callAmount), pre=street==="preflop";
    const remaining=opponents.map(p=>Math.max(0,p.stack+p.streetBet-currentBet));
    const effective=Math.max(0,Math.min(me.stack-L.callAmount,Math.max(...remaining)));
    const committed=opponents.filter(p=>!p.stack || !pre || line.some(a=>a.seat===p.seat&&["raise","call"].includes(a.type)));
    const pressure=opponents.map(p=>{
      let intensity=0, preRaises=0;
      for(const a of history){
        if(a.street==="preflop" && a.type==="raise") preRaises++;
        if(a.seat!==p.seat)continue;
        const early=1-pos(p.seat)/(players.length-1);
        if(a.type==="raise")intensity+=a.street==="preflop"?
          .9+early*.55+Math.min(2,Math.max(0,preRaises-1))*1.45+Math.min(1.8,(a.amount||0)/(bb*25)):
          .52+Math.min(1.6,(a.amount||0)/Math.max(bb,v.pot-(a.amount||0)));
        if(a.type==="call")intensity+=.28;
      }
      return {seat:p.seat,position:pos(p.seat),intensity,behind:p.stack,streetBet:p.streetBet};
    });
    const aggressors={},checks={};
    for(const a of history) {
      if(a.type==="raise") aggressors[a.street]=a.seat;
      if(a.type==="check") (checks[a.street]??=[]).push(a.seat);
    }
    const t=texture.analyze(v.board,v.hole,opponents.length);
    const lead=aggressors.preflop===seat;
    const positionName=(players.length===9?["BTN","SB","BB","UTG","UTG+1","UTG+2","LJ","HJ","CO"]:
      ["BTN","SB","BB","UTG","HJ","CO"])[(seat-v.button+players.length)%players.length];
    return {aggressors,checks,positionName,preflopRaiser:lead,lastAggressor:history.findLast(a=>a.type==="raise")?.seat??null,
      opponents:opponents.length,active:opponents.filter(p=>p.stack>0).length,
      locked:opponents.filter(p=>!p.stack).map(p=>p.seat),currentBet,texture:t,
      rangeAdvantage:pre?null:(lead?1:-1)*(t.high>=10?.7:.15)*(1-t.wetness),
      nutAdvantage:pre?null:t.blockers.strong-(t.danger?.8:t.wetness*.35),
      street,size:players.length,seat,position:pos(seat),postPosition:position(v,seat),
      pot:v.pot,callCost:L.callAmount,eligiblePot:costs.total,price:L.callAmount/Math.max(1,costs.total),
      raises:raises.length,aggressor:last?.seat??null,callers:line.slice(last?line.lastIndexOf(last)+1:0).filter(a=>a.type==="call").length,
      effectiveBB:(effective+L.callAmount)/bb,spr:effective/Math.max(bb,costs.total),
      pending:opponents.length-committed.length,pressure,terminal:showdown.closesBetting(v)};
  }

  // Use a blocker-filtered public prior. Sample a stratified subset postflop, then
  // reweight by made-hand percentile. These likelihoods are not solver frequencies.
  function distribution(v,p,extra) {
    const strength=p.intensity+extra;
    const width=clamp(Math.exp(-.87*strength),.032,1);
    const blocked=new Set(v.board.concat(v.hole)), options=[];
    const end=Math.ceil(pool.length*width);
    const stride=v.board.length?Math.max(1,Math.floor(end/128)):Math.max(1,Math.floor(end/320));
    for(let i=0;i<end;i+=stride) {
      const hand=pool[i];
      if(!blocked.has(hand[0])&&!blocked.has(hand[1]))
        options.push({hand,weight:1,value:v.board.length?scorer(hand,v.board):0});
    }
    if(v.board.length){
      options.sort((a,b)=>a.value-b.value);
      for(let i=0,j;i<options.length;i=j){
        j=i+1;
        while(j<options.length && options[j].value===options[i].value)j++;
        const weight=Math.exp(Math.min(6,strength*1.6)*((i+j)/(2*options.length)-1));
        for(let k=i;k<j;k++)options[k].weight=weight;
      }
    }
    return options;
  }

  function model(v,c,samples,limit) {
    const {seat,legal:L,bb,players}=v;
    const me=players[seat],pre=!v.board.length;
    // Key contains all evidence used for inference, excluding identity and the deal seed.
    const key=JSON.stringify([v.hole,v.board,v.button,v.bigBlindSeat,bb,v.currentBet,seat,L,
      players.map(p=>[p.stack,p.contribution,p.streetBet,p.folded]),v.history.map(a=>[a.street,a.type,a.seat,a.amount]),samples]);
    while(limit && cache.size>limit)cache.delete(cache.keys().next().value);
    if(limit && cache.has(key)){hits++;return cache.get(key);}
    misses++;
    const proxy=c.pressure.filter(p=>!p.behind || !pre || v.history.some(a=>a.seat===p.seat&&["call","raise"].includes(a.type)));
    if(!proxy.length)proxy.push(c.pressure.find(p=>p.seat===v.bigBlindSeat) || c.pressure.at(-1));
    // The last bettor has already posted the current price, even in compact
    // teaching views that omit the aggressor's streetBet.
    const matched=new Map(proxy.map(p=>[p.seat,p.seat===c.aggressor?
      Math.min(p.behind,Math.max(0,v.currentBet-p.streetBet)):0]));
    // In a preflop raise/call line, unacted seats are modelled as folding.
    // Include every all-in stack. Future entrants are charged via realization.
    const now=layers(v,c.callCost,matched);
    // Freeze actual commitments for passive play. A pending overcall is not guaranteed.
    const call=now;
    function estimate(branch,extra,active=matched) {
      if(!branch.total)return {share:0,standardError:0,samples:0};
      const ranges={};
      for(const p of proxy) if(active.has(p.seat)) ranges[p.seat]=distribution(v,p,p.behind?extra:0);
      const projected={...v,players:players.map((p,i)=>({...p,folded:p.folded||i!==seat&&!active.has(i)}))};
      const result=analyse.estimate(projected,samples,0xa3c59ac3,ranges,{pots:branch.pots,splitAwards:engine.splitAwards});
      if (!pre) {
        const own=scorer(v.hole,v.board);
        result.weaker=Object.values(ranges).map(rows=>{
          let total=0,behind=0;
          for(const r of rows) {total+=r.weight;if(r.value<own)behind+=r.weight;}
          return behind/total;
        });
      }
      return result;
    }
    const current=estimate(call,0);
    // Common runouts across sizes. Only comparison masks survive the sampler.
    // Marginalize folded hands as dead cards. A re-raise uses a tighter continuing field.
    const tables={};
    function sampleField(extraPressure){
      const ranges={},weaker=[],beats=[],ties=[];
      const own=pre?0:scorer(v.hole,v.board);
      for(const p of c.pressure){
        // In wide fields most dealt seats fold. Avoid conditioning every dead
        // card on the narrowest continuing range simultaneously.
        const extra=p.behind?extraPressure*Math.min(1,3/c.pressure.length):0;
        const rows=distribution(v,p,extra);
        ranges[p.seat]=rows;
        if(!pre){
          let all=0,less=0;
          for(const r of rows){all+=r.weight;if(r.value<own)less+=r.weight;}
          weaker[p.seat]=less/all;
        }
      }
      analyse.estimate(v,samples,0x88f1ab31,ranges,{
        pots:[{amount:1,eligible:[seat]}],onSample(scores){
          let win=0,tie=0;
          for(const p of c.pressure){
            const s=p.seat;
            if(scores[s]>scores[seat])win|=1<<s;
            if(scores[s]===scores[seat])tie|=1<<s;
          }
          beats.push(win);ties.push(tie);
        }
      });
      const memo=new Map();
      return pot=>{
        let mask=0,less=1;
        for(const s of pot.eligible)if(s!==seat){
          mask|=1<<s;if(!pre)less=Math.min(less,weaker[s]);
        }
        const key=mask+"/"+pot.amount;
        if(memo.has(key))return memo.get(key);
        let sum=0,sum2=0;
        const splits=new Map();
        for(let i=0;i<samples;i++){
          if(mask&beats[i])continue;
          const tied=mask&ties[i];
          let won=pot.amount;
          if(tied){
            if(!splits.has(tied)){
              const winners=pot.eligible.filter(s=>s===seat||tied&(1<<s));
              splits.set(tied,engine.splitAwards(pot.amount,winners,v.button,players.length).find(x=>x.seat===seat).amount);
            }
            won=splits.get(tied);
          }
          sum+=won;sum2+=won*won;
        }
        const chips=sum/samples;
        const result={chips,error:Math.sqrt(Math.max(0,sum2/samples-chips**2)/(samples-1)),less};
        memo.set(key,result);
        return result;
      };
    }
    function equity(pots,raisers,fraction){
      const idx=raisers.length?1.35:fraction<.33?.45:fraction>1?1.1:.76;
      const project=tables[idx]??=sampleField(idx);
      let total=0,won=0,error=0,weaker=1;
      for(const pot of pots){
        const r=project(pot);
        total+=pot.amount;won+=r.chips;error+=r.error;weaker=Math.min(weaker,r.less);
      }
      return {share:won/total,error:error/total,weaker};
    }
    const result={current,total:call.total,refund:now.refund,responders:c.active,equity};
    if(limit){
      while(cache.size>=limit)cache.delete(cache.keys().next().value);
      cache.set(key,result);
    }
    return result;
  }

  function decide(v,profile,rngState,options={}) {
    const {legal:L,seat,players,bb}=v, me=players[seat],pre=v.street==="preflop";
    const state=next(rngState), roll=state/4294967296;
    const c=context(v), candidates=[];
    reads.adjust(c,v.reads,profile.ability);
    const diagnostic={version,seed:rngState,bb:v.bb,roomAbility:profile.ability,role:profile.role,
      line:v.history.map(({street,seat,type,amount,streetBet})=>({street,seat,type,amount,streetBet})),
      legal:{...L},...c,candidates};
    const safe=L.check?"check":"fold";
    function finish(action,basis={type:"heuristic"}) {
      const valid=action.type==="raise"?L.canRaise&&Number.isSafeInteger(action.raiseTo)&&
        action.raiseTo>=L.minRaiseTo&&action.raiseTo<=L.maxRaiseTo:L[action.type]===true;
      if(!valid){diagnostic.fallback="illegal";action={type:safe};}
      diagnostic.callOff=action.type==="call"&&c.callCost===me.stack;
      diagnostic.activeJam=action.type==="raise"&&action.raiseTo===L.maxRaiseTo;
      diagnostic.action=action;
      const selected=candidates.find(x=>x.type===action.type && x.raiseTo===action.raiseTo);
      const fallback=Boolean(diagnostic.fallback);
      const strategyClass=fallback?"fallback":basis.type==="certain_showdown"?"certain":
        selected?.strategyClass??({call:"defend",check:"control",fold:"fold",raise:"value"})[action.type];
      const summary={version:2,...basis,strategyClass,street:v.street,position:c.positionName,
        modelSource:fallback?"fallback":diagnostic.modelSource,opponentReadConfidence:diagnostic.opponentReadConfidence,
        reasonCodes:[fallback?"unsafe-model":strategyClass],budgetFallback:diagnostic.fallback==="budget",
        ...(pre?{}:{boardTexture:c.texture.danger?"danger":c.texture.scare?"scare":c.texture.wetness>.45?"wet":"dry"}),
        ...(selected?.line?{line:selected.line}:{}),
        ...(action.raiseTo?{selectedSize:action.raiseTo}:{}),
        ...(selected?.fold!=null?{foldEquityEstimate:selected.fold,callEquityEstimate:selected.calledShare,
          uncertainty:selected.error}:{})};
      return {action,rngState:state,basis:summary,diagnostic};
    }
    function fallback(reason){diagnostic.fallback=reason;return finish({type:safe});}
    const samples=options.samples??(c.terminal?144:64+Math.round(profile.ability*32));
    if(!Number.isInteger(samples)||samples<32||samples>512)return fallback("budget");
    const postHand=pre?null:boardHand(v.hole,v.board);
    Object.assign(diagnostic,{budget:samples,hand:postHand,modelSource:c.readSamples?"opponent-adjusted":"heuristic",opponentReadConfidence:c.readConfidence});
    const match=pre?preflop.context(v):null;
    const prior=proposal(v,profile,rngState,postHand,match), suggested=prior.action;
    const chart=prior.basis.type==="teaching_range";
    const aces=pre&&v.hole.every(x=>rank(x)===12);
    const forced=prior.basis.type==="certain_showdown" || aces;
    const opening=pre&&!c.raises && c.effectiveBB>=15 && !c.callers;
    const steal=opening && policy.steal(v,c,match,startingHand(v.hole,c.effectiveBB,profile.ability));
    const blinds=c.pressure.filter(p=>v.history.some(a=>a.seat===p.seat && ["sb","bb"].includes(a.type)));
    const resistant=c.station || blinds.some(p=>p.raiseShift>.07 || p.foldShift<-.14);
    const tight=blinds.length && blinds.every(p=>p.foldShift>.12 && p.raiseShift<.04);
    const dynamicSteal=steal && !resistant && (!match || (tight && suggested.type!=="raise"));
    diagnostic.stealOpportunity=Boolean(steal);
    candidates.push({type:safe,risk:0,foldEV:0});
    if (steal && resistant && suggested.type==="raise" && (!match || match.advice.tiers.fold!=="avoid")) {
      candidates.push({...suggested,strategyClass:"steal",rejected:"blind defense"});
      return finish({type:safe},prior.basis);
    }
    // Modest first-in opens are a separate policy. No automatic shove conversion.
    if(opening && !dynamicSteal && (suggested.type!=="raise" || suggested.raiseTo<L.maxRaiseTo && suggested.raiseTo<=4*bb)) {
      diagnostic.method=chart?"opening chart":"position opening prior";
      if(suggested.type!==safe)candidates.push({...suggested,risk:suggested.type==="raise"?suggested.raiseTo-me.streetBet:c.callCost});
      if(steal && suggested.type==="raise") candidates.at(-1).strategyClass="steal";
      return finish(suggested,prior.basis);
    }
    try {
      const cacheLimit=Number.isInteger(options.cacheSize)?clamp(options.cacheSize,0,512):128;
      const m=model(v,c,samples,cacheLimit);
      const style=styles[profile.role];
      // Test-only HU oracle for known equity fixtures. Production never supplies a range oracle.
      const controlled=node && c.terminal && c.pressure.length===1 && !L.canRaise &&
        Number.isFinite(options.knownEquity) && options.knownEquity>=0 && options.knownEquity<=1;
      const e=controlled?options.knownEquity:m.current.share, se=controlled?0:m.current.standardError;
      const effectiveCost=c.callCost-m.refund;
      const realized=c.terminal?1:clamp(.81+.11*c.postPosition-.027*c.pending-
        .035*c.callers+.06/(1+c.spr)+.04*profile.ability,.55,1);
      const implied=!c.terminal && pre && suit(v.hole[0])===suit(v.hole[1])?Math.min(.04*m.total,.25*c.callCost):0;
      const gain=terminal(Math.max(1,m.total)-effectiveCost,effectiveCost,e);
      const callValue=c.terminal?gain.ev:e*realized*m.total-effectiveCost+implied;
      const margin=c.terminal?0:(Math.max(-.025,style.loose*.45+profile.appetite)+c.defense)*m.total;
      const reverseRisk=pre && !c.terminal && c.raises>=2 ? (.04+.025*Math.min(3,c.raises-1)+.025*c.pending)*m.total : 0;
      const supported=(!controlled && forced) || callValue+margin>=reverseRisk || (!c.terminal && chart && suggested.type==="call" && c.price<.30);
      Object.assign(diagnostic,{method:controlled?"controlled HU":"public range MC",samples:controlled?0:samples,share:e,standardError:se,realized,projectedPot:m.total});
      if(L.call)candidates.push({type:"call",risk:c.callCost,value:callValue,callEV:callValue,equity:e,realization:realized,uncertainty:se*m.total,confidence:controlled?"controlled":"model",rejected:supported?null:"price"});
      let choice=L.call&&supported&&(!dynamicSteal || suggested.type==="call")?"call":safe;
      if(chart && suggested.type==="fold"&&!c.terminal)choice=safe;
      const plan=dynamicSteal?{strategyClass:"steal",line:"open"}:policy.plan(c,postHand,e);
      diagnostic.plan=plan;
      let best=null,pressure=null;
      if(L.canRaise){
        const target=dynamicSteal?Math.round(2.4*bb):suggested.raiseTo??Math.round(v.currentBet+Math.max(bb,c.eligiblePot*(plan ? .4 : .6)));
        const riverLock=v.street==="river" && e>=.49 && postHand.unbeatable;
        const sizes=new Set([target,plan?Math.round(v.currentBet+Math.max(bb,c.eligiblePot*.65)):Math.round(v.currentBet+Math.max(bb,c.eligiblePot)),L.maxRaiseTo]
          .map(x=>clamp(x,L.minRaiseTo,L.maxRaiseTo)));
        for(const raiseTo of sizes){
          const risk=raiseTo-me.streetBet, jam=raiseTo===L.maxRaiseTo;
          const row={type:"raise",raiseTo,risk,jam}; candidates.push(row);
          const fraction=(risk-c.callCost)/Math.max(bb,c.eligiblePot);
          const deep=jam&&c.spr>2;
          const big=fraction>1.3;
          const lateMix=pre && c.raises===1 && c.postPosition>.65 && !c.callers &&
            v.hole.some(x=>rank(x)===12) && suit(v.hole[0])===suit(v.hole[1]) && !jam && !big;
          if(!m.responders || (jam && fraction>3 && c.raises<3) || (!aces && ((deep && e<.78) || (jam && e<.44 && c.spr>.35) ||
              (pre && c.raises>=2 && e<.47) || (pre && c.raises===1 && e<.42 && !lateMix)))){
            row.rejected="range or exposure";continue;
          }
          const realization=pre||v.street==="river"?1:clamp(.79+.1*c.postPosition+
            .05*profile.ability-.05*(c.opponents-1),.62,.95);
          const response=responseModel.evaluate(v,raiseTo,{equity:(pots,raisers)=>m.equity(pots,raisers,fraction),realization,
            probability:responseModel.probabilities(c,fraction,profile.ability)});
          const {fold,call,raiseEV:value,uncertainty}=response;
          const estimate={share:response.equity,standardError:response.error};
          const weaker=pre?estimate.share:response.weaker;
          Object.assign(row,response,{value,calledShare:estimate.share,
            weakerCalls:call*weaker,strongerFolds:fold*(1-(m.current.weaker?Math.min(...m.current.weaker):e))});
          const edge=value-Math.max(0,callValue);
          const minShare=deep?.65:jam?.51:pre&&c.raises>=2?.50:pre?.45:.46-style.aggressive*.35-(c.station?.04:0);
          const nuts=riverLock;
          const multiValue=!pre&&!jam&&c.opponents>1&&postHand.strength>.5&&weaker>.5&&
            response.callEV>0&&edge>uncertainty&&estimate.share>1/(1+c.opponents)+estimate.standardError;
          const valueLine=multiValue||(!dynamicSteal && estimate.share>=minShare && (pre || weaker>=.4 && postHand.strength>.36) &&
            edge>=(estimate.share<.58?0:-Math.min(.05*c.eligiblePot,uncertainty)));
          if(plan && !valueLine && !nuts && !aces) {
            const pressureEV=response.raiseEV;
            const gain=pressureEV-Math.max(0,callValue);
            Object.assign(row,{strategyClass:plan.strategyClass,line:plan.line,value:pressureEV,edge:gain});
            // A flop combo draw can earn its bet when called. Do not demand fold
            // equity on top of that, or carry the exception into a second barrel.
            const paidDraw=plan.robustDraw&&response.callEV>Math.max(0,callValue)&&gain>uncertainty*.65;
            const normalOpen=dynamicSteal&&suggested.type==="raise"&&raiseTo<=3*bb&&
              !resistant&&value>uncertainty&&gain>0;
            row.paidDraw=Boolean(paidDraw);
            row.normalOpen=normalOpen;
            if(jam || fraction>1 || risk>me.stack*.52 || estimate.standardError>.085 ||
               gain<=Math.max(.02*c.eligiblePot,call*uncertainty*.65) ||
               ((c.station||c.opponents>2&&!pre)&&!paidDraw) ||
               (!normalOpen&&!paidDraw&&fold<(dynamicSteal ? .42 : .23))){
              row.rejected="pressure risk";continue;
            }
            if(!pressure || gain>pressure.edge)pressure=row;
            continue;
          }
          const mix=lateMix && value>0 && edge>=0 && estimate.share>.36;
          if(value<=0 || (!aces && !nuts && (!(valueLine||mix) || (big && edge<uncertainty) ||
             (jam && estimate.share<.5+estimate.standardError) ||
             (chart && suggested.type!=="raise") || (pre && suggested.type!=="raise" && !mix && e<.65)))){
            row.rejected="continuation risk";continue;
          }
          row.strategyClass=mix?"re-steal":estimate.share<.58?"thin-value":"value";
          if(!pre)row.line=policy.line(c);
          const preference=(raiseTo===target?.08:0)+style.aggressive*.35;
          // Penalize exposure beyond the observed range of normal sizes.
          const utility=edge/(1+fraction*fraction)-c.eligiblePot*(jam?.13:0)+preference*c.eligiblePot;
          if(!best || utility>best.utility)best={raiseTo,utility,mix};
          if(raiseTo===target && (chart || aces) && !jam)best.utility+=m.total;
        }
      }
      if(!best && pressure && (pressure.normalOpen||
        roll<policy.frequency(profile,c,pressure.edge)+(pressure.paidDraw?
          Math.min(.42,pressure.edge/c.eligiblePot+.15*profile.ability):0)))
        return finish({type:"raise",raiseTo:pressure.raiseTo},chart?{...prior.basis,sizing:"dynamic",roleAdjusted:true}:undefined);
      const threshold=clamp(.5+style.aggressive+profile.appetite+(best?.utility||0)/Math.max(bb,m.total),.08,.97);
      if(best && (aces || (suggested.type==="raise" && best.utility>0) || roll<(best.mix?.16:threshold)))
        return finish({type:"raise",raiseTo:best.raiseTo},suggested.type==="raise"?prior.basis:undefined);
      return finish({type:choice},choice===suggested.type?prior.basis:c.terminal?{type:"estimated_showdown"}:undefined);
    } catch(error) {
      return fallback(error.code||error.message);
    }
  }
  async function decideWorker(v,profile,seed,options={}) {
    const budget=options.samples??144;
    if (!v.riverStudy || v.street!=="river" || !Number.isInteger(budget) || budget<32 || budget>512)
      return decide(v,profile,seed,options);
    try {
      const bridge=node?require("./river-policy.js"):BattleRiverPolicy;
      const local=node?require("../strategy/local-model.js"):PokerLocalRiver;
      const records=node?require("../strategy/local-results.js"):PokerLocalRiverResults;
      const choices=await bridge.lookup(v,local,records);
      if(choices) {
        const rngState=next(seed),total=choices.reduce((s,x)=>s+x.frequency,0);
        let roll=rngState/4294967296*total;
        const {action}=choices.find(x=>(roll-=x.frequency)<0)??choices.at(-1);
        const basis={type:"solver",version:2,strategyClass:"river-model",modelSource:"solver",
          street:"river",reasonCodes:["verified-preset"],selectedSize:action.raiseTo};
        return {action,rngState,basis,diagnostic:{action,method:"restricted river",modelSource:"solver",candidates:choices}};
      }
    } catch { /* An unavailable digest or invalid record is a model miss. */ }
    return decide(v,profile,seed,options);
  }
  return {roster,decide,decideWorker,cacheStats,context,layers,terminal,distribution};
}
const BattleBots = createBattleBots();
if (typeof module!=="undefined" && module.exports) module.exports=BattleBots;
