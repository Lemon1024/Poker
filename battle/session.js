/* A command runs synchronously on the private account loaded inside one storage transaction. */
const BattleSession = (() => {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const config = node ? require("./config.js") : BattleConfig;
  const rules = () => node ? require("./engine.js") : BattleEngine;
  const model = node ? require("./opponent-model.js") : BattleOpponents;
  function botView(s,view) {
    const study=s.riverStudy;
    return {...view,...(study && {riverStudy:{id:study.id,hash:study.hash}}),reads:model.read(s.opponents,s.id,s.roster)};
  }
  const opponents = () => node ? require("./value-release.js") : BattleBots;

  function insist(condition, message) {
    if (!condition) throw Error(message);
  }
  const chips = value => Number.isSafeInteger(value) && value >= 0;
  function sum(values) {
    let total = 0;
    for (const value of values) {
      insist(chips(value) && chips(total += value), "筹码数据超出安全整数范围。");
    }
    return total;
  }
  function roomFor(id) {
    const room = config.rooms.find(candidate => candidate.id === id);
    insist(room, "无法识别场次。");
    return room;
  }
  function buyIn(id, wallet) {
    const room = roomFor(id);
    insist(chips(wallet), "钱包余额无效。");
    if (wallet >= room.buyIn) return room.buyIn;
    return id === config.rooms[0].id ? wallet : 0;
  }
  const eligibility = wallet => config.rooms.filter(room => buyIn(room.id,wallet) > 0).map(room => room.id);
  function initial() {
    const wallet = config.initialGrant;
    return {schema:2, version:0, wallet, grants:wallet, net:0, hands:0, highestRoom:1,
      eligibleRooms:eligibility(wallet), bankruptcy:null, session:null, lastHandId:null, stats:[]};
  }
  function check(a) {
    insist(a && a.schema === 2 && chips(a.wallet) && chips(a.version) && chips(a.grants) &&
      Number.isSafeInteger(a.net) && chips(a.hands) && Array.isArray(a.stats) &&
      roomFor(a.highestRoom) && Array.isArray(a.eligibleRooms) &&
      JSON.stringify(a.eligibleRooms) === JSON.stringify(eligibility(a.wallet)), "账户数据不完整，已停止写入。");
    insist(a.highestRoom >= Math.max(1,...a.eligibleRooms) &&
      (a.hands ? typeof a.lastHandId === "string" && a.lastHandId.length > 0 : a.lastHandId === null),
      "账户历史记录不完整。");
    let countedHands = 0, countedNet = 0n;
    const groups = new Set();
    for (const row of a.stats) {
      insist(row && roomFor(row.roomId) && [6,9].includes(row.size) && ["training","challenge"].includes(row.mode) &&
        chips(row.hands) && row.hands > 0 && Number.isSafeInteger(row.net) && Number.isFinite(row.bbNet),
        "场次统计无效。");
      const key = [row.roomId,row.size,row.mode].join("/");
      insist(!groups.has(key),"场次统计重复。");
      groups.add(key);
      countedHands += row.hands;
      countedNet += BigInt(row.net);
    }
    insist(countedHands === a.hands && countedNet === BigInt(a.net),"手数或累计盈亏与统计不符。");
    const s = a.session;
    if (s) {
      insist(typeof s.id === "string" && roomFor(s.roomId) && [6,9].includes(s.size) &&
        ["training","challenge"].includes(s.mode) && s.roster?.length === s.size &&
        s.stacks?.length === s.size && chips(s.number) && Number.isInteger(s.button) &&
        s.button >= 0 && s.button < s.size && [s.botRng,s.dealRng].every(v => chips(v) && v <= 0xffffffff) &&
        typeof s.leavePending === "boolean" && (!s.leavePending || (s.hand && !s.hand.finished)),
        "牌桌数据不完整，已停止写入。");
      const starting = sum(s.stacks);
      if (s.hand) {
        const h = s.hand;
        rules().validate(h);
        insist(h.id === s.id + ":h:" + s.number && h.button === s.button &&
          h.bb === roomFor(s.roomId).bb && h.sb === roomFor(s.roomId).sb &&
          h.players?.length === s.size && h.players.every(p => Array.isArray(p.hole) && p.hole.length === 2) &&
          chips(h.version) && typeof h.id === "string" && Array.isArray(h.deck) && Array.isArray(h.board) &&
          Array.isArray(h.history) && Array.isArray(s.decisions) &&
          starting === sum(h.players.flatMap(p => [p.stack,p.contribution])) &&
          h.players.every((p,i) => s.stacks[i] === (h.finished ? p.stack : p.startStack)),
          "牌局数据或筹码校验失败，已保留原档。");
      }
    }
    insist(sum([a.wallet,s ? s.stacks[0] : 0]) === a.grants + a.net, "个人账户筹码校验失败。");
    const broke = !a.wallet && (!s || !s.stacks[0]);
    insist(broke ? a.lastHandId && a.bankruptcy === "bankrupt:" + a.lastHandId && (!s || s.hand?.finished) :
      a.bankruptcy === null,
      "破产记录与剩余资产不符。");
  }

  function project(a) {
    check(a);
    const s = a.session;
    let session = null;
    if (s) {
      const hand = s.hand ? rules().view(s.hand,0) : null;
      session = {id:s.id, roomId:s.roomId, size:s.size, mode:s.mode, button:s.button,
        stacks:hand ? hand.players.map(p => p.stack) : [...s.stacks], hand, leavePending:s.leavePending,
        number:s.number, roster:s.roster.map(profile => !profile ? null : s.mode === "training"
          ? {name:profile.name,role:profile.roleName,tendency:profile.tendency} : {name:profile.name})};
    }
    return {version:a.version,wallet:a.wallet,grants:a.grants,net:a.net,hands:a.hands,
      highestRoom:a.highestRoom,eligibleRooms:[...a.eligibleRooms],bankruptcy:a.bankruptcy,
      stats:a.stats.map(group => ({...group})),lastHandId:a.lastHandId,session};
  }
  function command(state,type,payload={}) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return {commandId:Array.from(bytes,x => x.toString(16).padStart(2,"0")).join(""), type, payload,
      version:state.version, sessionId:state.session?.id ?? null, handId:state.session?.hand?.id ?? null,
      handVersion:state.session?.hand?.version ?? null};
  }
  function stale() {
    return Object.assign(Error("牌桌状态已经更新，请以最新局面操作。"),{code:"STALE"});
  }
  function between(s) {
    insist(s && (!s.hand || s.hand.finished), "请等待当前手牌结算。");
  }
  function recordStats(a, s, net, bb) {
    let row = a.stats.find(g => g.roomId === s.roomId && g.size === s.size && g.mode === s.mode);
    if (!row) {
      row = {roomId:s.roomId,size:s.size,mode:s.mode,hands:0,net:0,bbNet:0};
      a.stats.push(row);
    }
    row.hands++;
    row.net += net;
    row.bbNet += net/bb;
    a.net += net;
    a.hands++;
    insist(Number.isSafeInteger(row.net) && chips(row.hands), "统计数据超出安全范围。");
  }
  function nextDeal(s) {
    // Separate persisted LCG; no decisions, review work or UI scheduling advance it.
    s.dealRng = (Math.imul(s.dealRng,1664525) + 1013904223) >>> 0;
    return s.dealRng;
  }
  function apply(a, c, runtime={}) {
    check(a);
    const s = a.session, h = s?.hand;
    insist(typeof c.commandId === "string" && c.commandId.length > 0 && c.commandId.length <= 160,
      "缺少有效的命令标识。");
    if (c.version !== a.version || c.sessionId !== (s?.id ?? null) ||
        c.handId !== (h?.id ?? null) || c.handVersion !== (h?.version ?? null)) throw stale();
    const events = [];
    let record = null;
    const revision = a.version + 1;
    const at = runtime.at ?? Date.now();
    const event = (type,id,detail={}) => events.push({id,type,version:revision,at,commandId:c.commandId,
      sessionId:a.session?.id ?? null,handId:a.session?.hand?.id ?? null,...detail});
    const engine = runtime.engine || rules();
    const bots = runtime.bots || opponents();
    const payload = c.payload || {};
    function leave() {
      const amount = a.session.stacks[0];
      a.wallet = sum([a.wallet,amount]);
      event("cashout","cashout:" + a.session.id,{amount});
      a.session = null;
    }
    function settle() {
      const hand = s.hand;
      const startStacks = [...s.stacks];
      s.stacks = hand.players.map(p => p.stack);
      const net = s.stacks[0] - startStacks[0];
      const bb = roomFor(s.roomId).bb;
      recordStats(a,s,net,bb);
      a.lastHandId = hand.id;
      event("settled","settled:" + hand.id,{net,stack:s.stacks[0]});
      // Build history from a seat-limited view, retaining no seeds or opponent private cards.
      const publicHand = engine.view(hand,0);
      s.opponents=model.update(s.opponents,s.id,s.roster,{handId:hand.id,bb,startStacks,button:s.button,history:publicHand.history,
        board:publicHand.board,shown:hand.result.shown.map(({seat})=>({seat}))});
      const shownSeats = new Set(hand.result.shown.map(row=>row.seat));
      const botBases = (s.mode==="training"?s.botBases ?? []:[]).filter(row=>shownSeats.has(publicHand.history[row.index]?.seat));
      const freeFold = s.decisions.findIndex(d => d.view.legal.check && d.action.type === "fold");
      record = {id:hand.id,version:revision,sessionId:s.id,roomId:s.roomId,size:s.size,mode:s.mode,
        number:s.number,bb,button:s.button,at,net,stack:s.stacks[0],wallet:a.wallet,
        startStacks,hole:[...hand.players[0].hole],board:publicHand.board,history:publicHand.history,
        pots:hand.result.pots,refunds:hand.result.refunds,showdown:hand.result.showdown,
        shown:hand.result.shown,cashout:s.leavePending ? s.stacks[0] : null,
        autoReviewIndex:freeFold < 0 ? null : freeFold,
        autoReviewReason:freeFold < 0 ? null : "当时可以免费过牌，你选择弃牌并放弃了争夺底池的机会。",
        ...(botBases.length && {botBases}),
        decisions:s.decisions};
      s.decisions = [];
      s.botBases = [];
      if (s.leavePending) leave();
      record.wallet = a.wallet;
      if (a.wallet === 0 && (a.session?.stacks[0] ?? 0) === 0) {
        a.bankruptcy = "bankrupt:" + hand.id;
        event("bankruptcy",a.bankruptcy,{handId:hand.id,sessionId:s.id});
      }
    }
    switch (c.type) {
      case "enter": {
        insist(!s, "请先退回当前牌桌筹码。");
        const {roomId,size,mode} = payload;
        insist([6,9].includes(size) && ["training","challenge"].includes(mode), "桌型或模式无效。");
        const room = roomFor(roomId), amount = buyIn(roomId,a.wallet);
        insist(amount > 0, "钱包不足以买入这个场次。");
        const [rosterSeed,dealRng,botRng] = runtime.seeds || crypto.getRandomValues(new Uint32Array(3));
        a.session = {id:"s:" + c.commandId,roomId,size,mode,button:0,number:0,
          stacks:Array.from({length:size},(_,i) => i ? room.buyIn : amount),
          roster:bots.roster(roomId,size,rosterSeed),hand:null,decisions:[],leavePending:false,dealRng,botRng};
        a.wallet -= amount;
        a.highestRoom = Math.max(a.highestRoom,roomId);
        event("buyIn","buyIn:" + a.session.id,{amount});
        break;
      }
      case "start": {
        between(s);
        insist(s.stacks[0] > 0, "请先重新买入。");
        const room = roomFor(s.roomId);
        s.stacks = s.stacks.map((stack,i) => i && !stack ? room.buyIn : stack);
        s.button = s.number ? (s.button + 1) % s.size : s.button;
        s.number++;
        s.decisions = [];
        s.botBases = [];
        s.hand = engine.startHand({stacks:[...s.stacks],button:s.button,sb:room.sb,bb:room.bb,
          seed:nextDeal(s),handId:s.id + ":h:" + s.number});
        event("deal","deal:" + s.hand.id);
        if (s.hand.finished) settle();
        break;
      }
      case "act":
      case "bot": {
        insist(h && !h.finished && (h.actor === 0) === (c.type === "act"), "当前没有对应座位的行动权。");
        const view = engine.view(h,h.actor);
        let action;
        if (c.type === "bot") {
          const choice = bots.decide(botView(s,view),s.roster[h.actor],s.botRng);
          action = choice.action;
          s.botRng = choice.rngState;
          if (choice.basis) (s.botBases ??= []).push({index:h.history.length,basis:choice.basis});
        } else {
          // Only keep the fields consumed by the engine in public review records.
          const input = payload.action;
          insist(input && typeof input.type === "string","行动无效。");
          action = input.raiseTo === undefined ? {type:input.type} : {type:input.type,raiseTo:input.raiseTo};
          s.decisions.push({view,action});
        }
        s.hand = engine.act(h,action);
        event("action","action:" + c.commandId,{actor:view.actor,action,handVersion:s.hand.version});
        if (s.hand.finished) settle();
        break;
      }
      case "leave":
        insist(s && !s.leavePending, "没有可退出的牌桌，或退桌已排队。");
        if (h && !h.finished) {
          s.leavePending = true;
          event("leaveRequested","leaveRequested:" + s.id);
        } else leave();
        break;
      case "topUp":
      case "rebuy": {
        between(s);
        const stack = s.stacks[0];
        insist(c.type === "rebuy" ? stack === 0 : stack > 0, "请按当前桌上余额选择补码或重新买入。");
        const amount = c.type === "rebuy" ? buyIn(s.roomId,a.wallet)
          : Math.min(a.wallet,Math.max(0,roomFor(s.roomId).cap - stack));
        insist(amount > 0, "余额不足或已达到带入上限。");
        a.wallet -= amount;
        s.stacks[0] = sum([stack,amount]);
        // The finished hand is an immutable historical fact. Its stacks precede this transfer.
        s.hand = null;
        event(c.type,c.type + ":" + c.commandId,{amount});
        break;
      }
      case "claim":
        insist(a.bankruptcy && !a.wallet && (!s || (h?.finished && !s.stacks[0] && !s.leavePending)),
          "须在手牌结算、全部资产归零后领取。");
        a.wallet = config.reliefGrant;
        a.grants = sum([a.grants,config.reliefGrant]);
        event("relief","relief:" + a.bankruptcy,{bankruptcy:a.bankruptcy,amount:config.reliefGrant});
        a.bankruptcy = null;
        break;
      default:
        throw Error("未知牌桌命令。");
    }
    a.version = revision;
    a.eligibleRooms = eligibility(a.wallet);
    a.highestRoom = Math.max(a.highestRoom,...a.eligibleRooms);
    check(a);
    return {events,record};
  }
  function canReviewCurrentHand(account,record,locked) {
    const s=account?.session, h=s?.hand;
    return Boolean(locked===false && s?.mode==="training" && s.id && h?.finished===true &&
      h.id && account.lastHandId===h.id && record?.id===h.id && record.sessionId===s.id &&
      record.mode===s.mode && Number.isInteger(s.number) && s.number>0 && record.number===s.number);
  }
  return {botView,canReviewCurrentHand,initial,check,project,command,buyIn,apply,eligibility};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BattleSession;
