/* Presentation follows committed public hand snapshots. It never takes an action. */
const BattleMotion = (() => {
  "use strict";
  const duration = {deal:265,blinds:175,fold:160,pay:175,"all-in":210,refund:185,collect:185,
    flop:175,turn:160,river:160,showdown:150,award:220};
  const sum = values => values.reduce((total,value) => total+value,0);
  const transfer = (kind,from,to,amount) => ({kind,from,to,...(amount == null ? {} : {amount})});

  function derive({type,before,after,record}) {
    const oldSession = before?.session;
    const session = after?.session;
    const previous = oldSession?.hand;
    const hand = session?.hand;
    if (!["start","act","bot"].includes(type) || !hand || !oldSession || session.id !== oldSession.id ||
      after.version !== before.version+1) return null;
    const starting = type === "start";
    if (starting ? (hand.version !== 0 || previous?.id === hand.id) :
      (!previous || previous.finished || previous.id !== hand.id || hand.version !== previous.version+1)) return null;
    if (hand.finished && (record?.id !== hand.id || record.sessionId !== session.id)) return null;

    const source = starting ? hand : previous;
    const streetBets = source.players.map(p => starting ? 0 : p.streetBet);
    let frame = {board:starting ? [] : source.board,street:starting ? "preflop" : source.street,
      streetBets,collectedPot:starting ? 0 : source.pot-sum(streetBets),totalPot:starting ? 0 : source.pot,
      stacks:source.players.map(p => starting ? p.startStack : p.stack),
      folded:source.players.map(p => starting ? !p.startStack : p.folded),shown:[],dealing:starting};
    const steps = [];
    function append(kind,transfers,patch) {
      const nextFrame = {...frame,...patch};
      steps.push({kind,transfers,frame,nextFrame});
      frame = nextFrame;
    }
    function pay(actions,kind) {
      const stacks = [...frame.stacks], bets = [...frame.streetBets];
      const transfers = [];
      let paid = 0;
      for (const action of actions) {
        if (!action.amount) continue;
        const {seat,amount} = action;
        stacks[seat] -= amount;
        bets[seat] += amount;
        paid += amount;
        transfers.push(transfer("chip",`stack:${seat}`,`bet:${seat}`,amount));
      }
      if (paid) append(kind,transfers,{stacks,streetBets:bets,totalPot:frame.totalPot+paid});
    }

    if (starting) {
      const dealt = [];
      for (let round=0; round<2; round++) {
        for (let step=1; step<=hand.players.length; step++) {
          const seat = (hand.button+step)%hand.players.length;
          if (!frame.folded[seat]) dealt.push(transfer("card","deck",`card:${seat}`));
        }
      }
      append("deal",dealt,{dealing:false});
      pay(hand.history.filter(action => action.type === "sb" || action.type === "bb"),"blinds");
    } else {
      const action = hand.history.at(-1);
      if (!action || hand.history.length !== previous.history.length+1 || action.seat !== previous.actor) return null;
      if (action.type === "fold") {
        const folded = [...frame.folded];
        folded[action.seat] = true;
        append("fold",[transfer("card",`card:${action.seat}`,"discard")],{folded});
      } else if (action.amount > 0) {
        pay([action],action.amount === frame.stacks[action.seat] ? "all-in" : "pay");
      }
    }

    if (hand.finished && record.refunds?.length) {
      const stacks = [...frame.stacks], bets = [...frame.streetBets];
      let collected = frame.collectedPot, total = frame.totalPot;
      for (const {seat,amount} of record.refunds) {
        const fromBets = Math.min(amount,bets[seat]);
        bets[seat] -= fromBets;
        collected -= amount-fromBets;
        stacks[seat] += amount;
        total -= amount;
      }
      append("refund",record.refunds.map(({seat,amount}) => transfer("chip",`bet:${seat}`,`stack:${seat}`,amount)),
        {stacks,streetBets:bets,collectedPot:collected,totalPot:total});
    }

    if (hand.street !== frame.street || hand.finished) {
      const bets = frame.streetBets.flatMap((amount,seat) =>
        amount ? [transfer("chip",`bet:${seat}`,"pot",amount)] : []);
      if (bets.length) append("collect",bets,{collectedPot:frame.collectedPot+sum(frame.streetBets),
        streetBets:frame.streetBets.map(() => 0)});
    }
    for (const [count,street] of [[3,"flop"],[4,"turn"],[5,"river"]]) {
      if (frame.board.length >= count || hand.board.length < count) continue;
      const cards = Array.from({length:count-frame.board.length},() => transfer("card","deck","board"));
      append(street,cards,{street,board:hand.board.slice(0,count)});
    }
    if (hand.finished) {
      if (record.showdown && record.shown?.length) append("showdown",[],{shown:record.shown});
      // Keep award figures and pool sequence distinct from any player's hand net.
      for (const pot of record.pots) {
        const stacks = [...frame.stacks];
        for (const award of pot.awards) stacks[award.seat] += award.amount;
        append("award",pot.awards.map(({seat,amount}) => transfer("chip","pot",`stack:${seat}`,amount)),
          {stacks,collectedPot:frame.collectedPot-pot.amount,totalPot:frame.totalPot-pot.amount});
      }
    }

    return steps.length ? {key:JSON.stringify([session.id,hand.id,hand.version]),version:after.version,steps} : null;
  }

  function create({root,onChange}) {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let run = null, timer, layer, lastVersion = -1;

    function clearLayer() {
      layer?.remove();
      layer = null;
    }

    function cancel() {
      if (!run) return;
      clearTimeout(timer);
      clearLayer();
      run = null;
      onChange(false,null);
    }

    function renderTransfer(move,index,step) {
      const source = root.querySelector(`[data-motion="${move.from}"]`);
      const target = root.querySelector(`[data-motion="${move.to}"]`);
      if (!source || !target) return;
      const a = source.getBoundingClientRect(), b = target.getBoundingClientRect();
      if (!a.width || !b.width) return;
      const token = document.createElement("span");
      token.className = `battle-motion-token battle-motion-${move.kind}`;
      if (move.kind === "chip") token.textContent = move.amount.toLocaleString("zh-CN");
      token.style.left = `${a.x+a.width/2}px`;
      token.style.top = `${a.y+a.height/2}px`;
      layer.append(token);
      const dx = b.x+b.width/2-a.x-a.width/2, dy = b.y+b.height/2-a.y-a.height/2;
      const delay = step.kind === "deal" ? index*6 : index*5;
      token.animate([
        {transform:"translate(-50%,-50%) scale(.85)",opacity:.8},
        {transform:`translate(calc(-50% + ${dx*.5}px),calc(-50% + ${dy*.5-10}px))`,opacity:1,offset:.55},
        {transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.8)`,opacity:.35}
      ],{duration:Math.max(100,duration[step.kind]-delay),delay,easing:"ease-out",fill:"both"});
    }

    function nextStep(sequence,index) {
      if (run !== sequence) return;
      const step = sequence.steps[index];
      if (!step) { cancel(); return; }
      onChange(true,step.frame);
      if (run !== sequence) return;
      clearLayer();
      if (step.transfers.length) {
        layer = document.createElement("div");
        layer.className = "battle-motion-layer";
        layer.dataset.motionStep = step.kind;
        layer.setAttribute("aria-hidden","true");
        Object.assign(layer.style,{position:"fixed",inset:"0",pointerEvents:"none"});
        root.append(layer);
        try { step.transfers.forEach((move,i) => renderTransfer(move,i,step)); }
        catch { clearLayer(); }
      }
      timer = setTimeout(() => nextStep(sequence,index+1),duration[step.kind]);
    }

    preference.addEventListener("change",cancel);
    return {
      play(sequence,{fast=false}={}) {
        if (!sequence || sequence.version <= lastVersion) return false;
        lastVersion = sequence.version;
        cancel();
        if (fast || preference.matches || document.hidden || typeof Element.prototype.animate !== "function") return false;
        run = sequence;
        nextStep(sequence,0);
        return true;
      },
      cancel,
      destroy() { cancel(); preference.removeEventListener("change",cancel); },
      get active() { return Boolean(run); }
    };
  }

  return {derive,create};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BattleMotion;
