/* Shared by the offline table, replay and Node tests. Seats run clockwise. */
function createBattleEngine() {
  const createEvaluator = typeof module !== 'undefined' && module.exports
    ? require('../web/equity.js') : createPokerEngine;
  const {score} = createEvaluator();
  const streets = ['preflop','flop','turn','river'];
  const isChip = value => Number.isSafeInteger(value) && value >= 0;
  const isCard = value => Number.isInteger(value) && value >= 0 && value < 52;
  const live = p => !p.folded;
  const mayAct = p => !p.folded && p.stack > 0;
  const sum = (values) => values.reduce((a,b) => a+b,0);

  function clockwise(players,after,predicate) {
    for (let step=1; step<=players.length; step++) {
      const seat = (after+step)%players.length;
      if (predicate(players[seat])) return seat;
    }
    return null;
  }

  function shuffled(seed) {
    const deck = Array.from({length:52},(_,i)=>i);
    let state = seed;
    function uint32() {
      state = (state+0x6d2b79f5)>>>0;
      let x = Math.imul(state ^ state>>>15,state|1);
      x ^= x + Math.imul(x ^ x>>>7,x|61);
      return (x ^ x>>>14)>>>0;
    }
    for (let i=deck.length-1; i>0; i--) {
      const bound = 0x100000000 - 0x100000000%(i+1);
      let n;
      do { n = uint32(); } while (n >= bound);
      const j = n%(i+1);
      [deck[i],deck[j]] = [deck[j],deck[i]];
    }
    return {deck,dealRngState:state};
  }

  function pay(player,amount) {
    if (!isChip(amount) || amount > player.stack) throw Error('投入金额无效。');
    player.stack -= amount;
    player.streetBet += amount;
    player.contribution += amount;
  }

  function record(h,seat,type,amount) {
    const streetBet = h.players[seat].streetBet;
    const entry = {seat,street:h.street,type,amount,streetBet};
    if (type === 'raise') entry.raiseTo = streetBet;
    h.history.push(entry);
  }

  function startHand({stacks,button,sb,bb,seed,handId,heroHole}) {
    if (!Array.isArray(stacks) || stacks.length < 2 || stacks.length > 9 ||
        !stacks.every(isChip) || !isChip(sum(stacks)) || stacks.filter(s=>s>0).length<2) {
      throw Error('开局筹码必须为安全整数，且至少有两位玩家有筹码。');
    }
    if (!Number.isInteger(button) || !(stacks[button]>0) ||
        !isChip(sb) || !isChip(bb) || !sb || bb < sb ||
        !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
        typeof handId !== 'string' || !handId) throw Error('开局参数无效。');
    if (heroHole !== undefined && (!(stacks[0]>0) || !Array.isArray(heroHole) ||
        heroHole.length!==2 || !heroHole.every(isCard) || heroHole[0]===heroHole[1])) {
      throw Error('教学手牌无效。');
    }
    const players = stacks.map((stack,seat)=>({
      seat,stack,startStack:stack,streetBet:0,contribution:0,folded:!stack,hole:[],actedAt:null
    }));
    const smallBlindSeat = players.filter(live).length===2 ? button : clockwise(players,button,live);
    const bigBlindSeat = clockwise(players,smallBlindSeat,live);
    const h = {id:handId,version:0,street:'preflop',button,smallBlindSeat,bigBlindSeat,
      sb,bb,currentBet:bb,lastFullRaise:bb,board:[],burns:[],players,history:[],actor:null,
      finished:false,result:null,...shuffled(seed)};

    // Pin the two tutorial draw positions before any cards leave the shuffled deck.
    const seats = [];
    for (let step=1; step<=players.length; step++) {
      const seat = (button+step)%players.length;
      if (!players[seat].folded) seats.push(seat);
    }
    if (heroHole) {
      for (let round=0; round<2; round++) {
        const target = h.deck.length-1-seats.indexOf(0)-round*seats.length;
        const from = h.deck.indexOf(heroHole[round]);
        [h.deck[from],h.deck[target]] = [h.deck[target],h.deck[from]];
      }
    }
    for (let round=0; round<2; round++) {
      for (const seat of seats) players[seat].hole.push(h.deck.pop());
    }
    for (const [seat,blind,type] of [[smallBlindSeat,sb,'sb'],[bigBlindSeat,bb,'bb']]) {
      const amount = Math.min(players[seat].stack,blind);
      pay(players[seat],amount);
      record(h,seat,type,amount);
    }
    advance(h,bigBlindSeat);
    return h;
  }

  // The last player with chips only faces the largest live opponent's actual
  // commitment. With two players able to bet, a short BB still opens at the nominal BB.
  function callTarget(h,seat) {
    return h.players.some(p => p.seat!==seat && mayAct(p)) ? h.currentBet :
      Math.max(0,...h.players.filter(p=>p.seat!==seat && live(p)).map(p=>p.streetBet));
  }

  function legalActions(h) {
    const actions = {fold:false,check:false,call:false,callAmount:0,
      minRaiseTo:null,maxRaiseTo:null,canRaise:false};
    if (h.finished || h.actor===null) return actions;
    const p = h.players[h.actor];
    const owed = Math.max(0,callTarget(h,h.actor)-p.streetBet);
    actions.fold = true;
    actions.check = owed===0;
    actions.callAmount = Math.min(owed,p.stack);
    actions.call = actions.callAmount>0;
    const max = p.stack+p.streetBet;
    const reopened = p.actedAt===null || h.currentBet-p.actedAt>=h.lastFullRaise;
    if (max>h.currentBet && reopened && h.players.some(q => q.seat!==p.seat && mayAct(q))) {
      actions.canRaise = true;
      actions.maxRaiseTo = max;
      // Adding only the available increment also avoids overflowing a safe stack.
      actions.minRaiseTo = h.currentBet+Math.min(max-h.currentBet,h.lastFullRaise);
    }
    return actions;
  }

  function act(previous,action) {
    if (previous.finished || previous.actor===null) throw Error('手牌已经结束。');
    const seat = previous.actor;
    if (action?.seat!==undefined && action.seat!==seat) throw Error('尚未轮到该座位。');
    const legal = legalActions(previous);
    const player = previous.players[seat];
    let type = action?.type, target = action?.raiseTo;
    if (type==='allin') {
      target = player.streetBet + player.stack;
      type = legal.callAmount===player.stack ? 'call' : 'raise';
    }
    if (type==='bet' && previous.currentBet===0) type = 'raise';
    if (type==='raise') {
      if (!legal.canRaise || !isChip(target) || target<legal.minRaiseTo || target>legal.maxRaiseTo)
        throw Error('加注目标必须是本街合法的累计投入。');
    } else if (!['check','fold','call'].includes(type) || !legal[type]) throw Error('当前动作不合法。');

    const h = {...previous,players:previous.players.map(p=>({...p,hole:p.hole.slice()})),
      deck:previous.deck.slice(),board:previous.board.slice(),burns:previous.burns.slice(),
      history:previous.history.slice(),version:previous.version+1};
    const p = h.players[seat];
    const amount = type==='raise' ? target-p.streetBet : type==='call' ? legal.callAmount : 0;
    pay(p,amount);
    if (type==='raise') {
      h.lastFullRaise = Math.max(h.lastFullRaise,target-h.currentBet);
      h.currentBet = target;
    }
    p.actedAt = h.currentBet;
    if (type==='fold') p.folded = true;
    record(h,seat,type,amount);
    advance(h,seat);
    return h;
  }

  function advance(h,after) {
    while (h.players.filter(live).length>1) {
      const bettors = h.players.filter(mayAct);
      if (bettors.length>1) {
        h.actor = clockwise(h.players,after,p =>
          mayAct(p) && (p.actedAt===null || p.streetBet<h.currentBet));
      } else {
        const last = bettors[0];
        h.actor = last && last.streetBet<callTarget(h,last.seat) ? last.seat : null;
      }
      if (h.actor!==null) return;
      if (h.street==='river') break;
      h.street = streets[streets.indexOf(h.street)+1];
      h.burns.push(h.deck.pop());
      const count = h.street==='flop' ? 3 : 1;
      for (let i=0; i<count; i++) h.board.push(h.deck.pop());
      for (const p of h.players) {p.streetBet=0; p.actedAt=null;}
      h.currentBet = 0;
      h.lastFullRaise = h.bb;
      after = h.button;
    }
    settle(h);
  }

  function potLayers(players) {
    const levels = [...new Set(players.map(p=>p.contribution).filter(Boolean))].sort((a,b)=>a-b);
    const active = players.filter(live);
    const showdown = active.length>1;
    const pots = [], refunds = [];
    let last = 0;
    for (const level of levels) {
      const contributors = players.filter(p=>p.contribution>=level);
      const amount = (level-last)*contributors.length;
      last = level;
      if (contributors.length===1) {
        refunds.push({seat:contributors[0].seat,amount});
        continue;
      }
      const eligible = (showdown ? contributors.filter(live) : active).map(p=>p.seat);
      const prior = pots[pots.length-1];
      // Dead contributions may create extra thresholds, but never extra odd chips.
      if (prior && prior.eligible.length===eligible.length && prior.eligible.every((s,i)=>s===eligible[i]))
        prior.amount += amount;
      else pots.push({amount,eligible});
    }
    return {pots,refunds};
  }

  function splitAwards(amount,winners,button,playerCount) {
    const clockwiseRank = seat => (seat-button+playerCount-1)%playerCount;
    const share = Math.floor(amount/winners.length);
    const remainder = amount%winners.length;
    return winners.slice().sort((a,b)=>clockwiseRank(a)-clockwiseRank(b))
      .map((seat,i)=>({seat,amount:share+Number(i<remainder)}));
  }

  function settle(h) {
    const active = h.players.filter(live);
    const showdown = active.length>1;
    const scores = showdown ? h.players.map(p=>p.folded ? -1 : score(p.hole,h.board)) : [];
    const {pots,refunds} = potLayers(h.players);
    for (const {seat,amount} of refunds) h.players[seat].stack += amount;
    for (const pot of pots) {
      const best = showdown ? Math.max(...pot.eligible.map(s=>scores[s])) : null;
      const winners = pot.eligible.filter(s=>!showdown || scores[s]===best);
      pot.awards = splitAwards(pot.amount,winners,h.button,h.players.length);
      pot.winners = pot.awards.map(a=>a.seat);
      for (const {seat,amount} of pot.awards) h.players[seat].stack += amount;
    }
    const net = h.players.map(p=>p.stack-p.startStack);
    if (sum(h.players.map(p=>p.stack))!==sum(h.players.map(p=>p.startStack)))
      throw Error('结算筹码不守恒。');
    for (const p of h.players) { p.contribution=0; p.streetBet=0; }
    h.actor=null; h.currentBet=0; h.finished=true;
    h.result={pots,refunds,net,showdown,shown:showdown ? active.map(p=>({seat:p.seat,hole:p.hole.slice()})) : []};
  }

  function view(h,seat) {
    if (!Number.isInteger(seat) || !h.players[seat]) throw Error('座位无效。');
    const players = h.players.map(p=>({
      seat:p.seat,stack:p.stack,startStack:p.startStack,streetBet:p.streetBet,
      contribution:p.contribution,folded:p.folded,...(p.seat===seat && {hole:p.hole.slice()})
    }));
    return {id:h.id,version:h.version,finished:h.finished,seat,hole:h.players[seat].hole.slice(),
      button:h.button,actor:h.actor,smallBlindSeat:h.smallBlindSeat,bigBlindSeat:h.bigBlindSeat,
      sb:h.sb,bb:h.bb,currentBet:h.currentBet,street:h.street,board:h.board.slice(),players,
      pot:sum(players.map(p=>p.contribution)),history:h.history.map(a=>({...a})),
      legal:legalActions(h.actor===seat ? h : {...h,actor:null})};
  }

  function validate(h) {
    const invalid = () => { throw Error('牌局存档不完整或筹码不符，原记录已保留。'); };
    if (!h || !Array.isArray(h.players) || h.players.length<2 || h.players.length>9 ||
        typeof h.id!=='string' || !h.id || !isChip(h.version) || !isChip(h.currentBet) ||
        !isChip(h.sb) || !h.sb || !isChip(h.bb) || h.bb<h.sb ||
        !isChip(h.lastFullRaise) || h.lastFullRaise<h.bb || typeof h.finished!=='boolean' ||
        !Number.isInteger(h.dealRngState) || h.dealRngState<0 || h.dealRngState>0xffffffff) invalid();
    const isSeat = seat => Number.isInteger(seat) && seat>=0 && seat<h.players.length;
    if (![h.button,h.smallBlindSeat,h.bigBlindSeat].every(isSeat) || h.smallBlindSeat===h.bigBlindSeat ||
        !h.players.every((p,i)=>p && p.seat===i && [p.stack,p.streetBet,p.contribution,p.startStack].every(isChip) &&
          p.streetBet<=p.contribution && p.streetBet<=h.currentBet && typeof p.folded==='boolean' &&
          (p.startStack || p.folded) && (p.actedAt===null || isChip(p.actedAt)) &&
          (h.finished ? !p.contribution : p.stack+p.contribution===p.startStack) &&
          Array.isArray(p.hole) && p.hole.length===(p.startStack ? 2 : 0))) invalid();
    const stage = streets.indexOf(h.street);
    if (stage<0 || !Array.isArray(h.board) || h.board.length!==[0,3,4,5][stage] ||
        !Array.isArray(h.burns) || h.burns.length!==stage || !Array.isArray(h.deck) ||
        !Array.isArray(h.history) || !h.history.every(a=>a && isSeat(a.seat) && streets.includes(a.street) &&
          ['sb','bb','fold','check','call','raise'].includes(a.type) && isChip(a.amount) &&
          isChip(a.streetBet) && (a.type!=='raise' || a.raiseTo===a.streetBet))) invalid();
    const allCards = [...h.deck,...h.burns,...h.board,...h.players.flatMap(p=>p.hole)];
    if (allCards.length!==52 || !allCards.every(isCard) || new Set(allCards).size!==52) invalid();
    const total = sum(h.players.map(p=>p.startStack));
    if (!isChip(total) || total!==sum(h.players.map(p=>p.stack+p.contribution))) invalid();
    if (h.finished) {
      if (h.actor!==null || !h.result || !Array.isArray(h.result.net) ||
          h.result.net.length!==h.players.length || !h.players.every((p,i)=>h.result.net[i]===p.stack-p.startStack) ||
          !Array.isArray(h.result.pots) || !Array.isArray(h.result.refunds) || !Array.isArray(h.result.shown)) invalid();
    } else if (!isSeat(h.actor) || !mayAct(h.players[h.actor]) || h.result!==null ||
               h.players.filter(live).length<2) invalid();
    return true;
  }

  return {startHand,legalActions,act,view,validate,potLayers,splitAwards};
}
const BattleEngine = createBattleEngine();
if (typeof module !== 'undefined' && module.exports) module.exports = BattleEngine;
