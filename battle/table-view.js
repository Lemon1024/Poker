/* This renderer accepts the seat-limited view and public settlement, never a private hand. */
const BattleTableView = (() => {
  "use strict";

  const ranks = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
  const suits = ["♣","♦","♥","♠"];
  const suitNames = ["梅花","方块","红桃","黑桃"];
  const streetNames = {preflop:"翻前",flop:"翻牌",turn:"转牌",river:"河牌"};
  const amountText = new Intl.NumberFormat("zh-CN");
  const shortAmount = new Intl.NumberFormat("en-US",{notation:"compact",maximumSignificantDigits:2});

  function node(tag,classes,text) {
    const element = document.createElement(tag);
    element.className = classes;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function label(element,text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function card(id) {
    if (!Number.isInteger(id) || id < 0 || id > 51) return placeholder();
    const suit = id % 4;
    const rank = ranks[id >> 2];
    const face = node("span",`battle-card battle-card-suit-${suit}`);
    face.setAttribute("role","img");
    face.setAttribute("aria-label",suitNames[suit] + rank);
    const corner = node("span","battle-card-corner");
    corner.append(node("b","",rank),node("span","",suits[suit]));
    corner.setAttribute("aria-hidden","true");
    const pip = node("span","battle-card-pip",suits[suit]);
    pip.setAttribute("aria-hidden","true");
    face.append(corner,pip);
    return face;
  }

  function placeholder() {
    const card = node("span","battle-card battle-card-empty");
    card.setAttribute("aria-hidden","true");
    return card;
  }

  function back() {
    const card = node("span","battle-card battle-card-back");
    card.setAttribute("aria-hidden","true");
    return card;
  }

  function paintCards(row,ids,slots=ids.length) {
    const key = ids.join(",") + ":" + slots;
    if (row.dataset.cards === key) return;
    row.dataset.cards = key;
    row.replaceChildren(...Array.from({length:slots},(_,i) => i < ids.length ? card(ids[i]) : placeholder()));
  }

  function cards(ids,{slots=ids.length,kind="board"}={}) {
    const row = node("span","battle-card-row battle-card-row-" + kind);
    paintCards(row,ids,slots);
    return row;
  }

  function paintChips(holder,amount,compact) {
    if (holder.dataset.amount === String(amount)) return;
    holder.dataset.amount = String(amount);
    const graphic = amount ? BattleChips.node(amount,{compact,maxGroups:compact ? 1 : 3,maxLayers:compact ? 2 : 4}) : null;
    holder.replaceChildren(...(graphic ? [graphic] : []));
  }

  function visibleAmount(amount) {
    if (amount < 1000) return String(amount);
    return shortAmount.format(amount);
  }

  function createSeat(id,size,onDetails) {
    const alignment = BattleTableLayout.forSeat(size,id);
    const seat = node("div","battle-seat battle-anchor");
    if (id === 0) seat.classList.add("battle-hero-seat");
    seat.dataset.testid = "battle-seat";
    seat.dataset.seat = String(id);
    BattleTableLayout.place(seat,alignment,"seat");
    const details = node("button","battle-seat-button");
    details.type = "button";
    const avatar = node("img","battle-seat-avatar");
    avatar.alt = "";
    const fallback = node("span","battle-seat-avatar battle-avatar-fallback");
    fallback.hidden = true;
    fallback.setAttribute("aria-hidden","true");
    avatar.onerror = () => { avatar.hidden = true; fallback.hidden = false; };
    avatar.onload = () => { avatar.hidden = false; fallback.hidden = true; };
    avatar.draggable = false;
    const name = node("span","battle-seat-name");

    const identity = node("span","battle-seat-identity");
    const balance = node("span","battle-seat-balance");
    balance.dataset.motion = `stack:${id}`;
    balance.dataset.testid = "battle-seat-stack";
    const balanceChips = node("span","battle-seat-stack-chips");
    balanceChips.setAttribute("aria-hidden","true");
    balanceChips.title = "筹码堆为简化图示，右侧数字是完整余额";
    const balanceAmount = node("span","battle-seat-amount");
    balance.append(balanceChips,balanceAmount);
    const foldedLabel=node("span","battle-folded-label","已弃牌");
    identity.append(name,foldedLabel,balance);
    if (id===0) details.append(node("span","battle-self","你"));
    details.append(avatar,fallback,identity);

    const hole = node("span","battle-card-row battle-seat-cards");
    hole.dataset.motion = `card:${id}`;
    hole.dataset.testid = id === 0 ? "battle-hero-cards" : "battle-opponent-cards";
    hole.setAttribute("role","group");
    hole.classList.add("battle-anchor");
    hole.dataset.seat = String(id);
    BattleTableLayout.place(hole,alignment,"cards");
    const bet = node("span","battle-table-bet battle-anchor");
    bet.dataset.motion = `bet:${id}`;
    bet.dataset.testid = "battle-seat-bet";
    bet.dataset.seat = String(id);
    const betChips = node("span","battle-table-bet-chips");
    betChips.setAttribute("aria-hidden","true");
    const betAmount = node("span","battle-table-bet-amount");
    bet.append(betChips,betAmount);
    BattleTableLayout.place(bet,alignment,"bet");
    const bubble=node("span","battle-feedback");
    bubble.setAttribute("aria-hidden","true");
    bubble.hidden=true;
    seat.append(details,bubble);

    const dealer = node("span","battle-table-markers battle-anchor");
    dealer.dataset.testid = "battle-seat-markers";
    dealer.dataset.seat = String(id);
    dealer.setAttribute("aria-hidden","true");
    BattleTableLayout.place(dealer,alignment,"dealer");

    let info;
    details.addEventListener("click",() => { if (info) onDetails(info); });

    function update({profile,portrait,stack,streetBet,folded,allIn,acting,positions,shown,cardsDealt,settled}) {
      const displayName = id === 0 ? ((typeof PokerProfile !== "undefined" && PokerProfile.read().name) || "你") : profile?.name || "玩家 " + (id + 1);
      const stateText = acting ? (id === 0 ? "轮到你" : "思考中") : folded ? "已弃牌" : allIn ? "ALL-IN" : "";
      const src = id===0 && typeof PokerProfile!=="undefined" ?
        PokerProfile.avatarSrc(PokerProfile.readAvatar(),"../") : portrait?.src;
      if (src && avatar.getAttribute("src")!==src) avatar.src=src;
      info = {kind:"seat",seat:id,name:displayName,stack,streetBet,positions,state:stateText,
        role:profile?.role,tendency:profile?.tendency};
      seat.classList.toggle("is-acting",acting);
      seat.classList.toggle("is-folded",folded);
      seat.classList.toggle("is-all-in",allIn);
      label(fallback,Array.from(displayName)[0]);
      label(name,displayName);
      foldedLabel.hidden=!folded;
      name.hidden=folded && !settled;
      name.title = displayName;
      details.title = displayName + " · " + "剩余 " + amountText.format(stack);
      bet.title = displayName + " · 本街下注 " + amountText.format(streetBet);

      label(balanceAmount,visibleAmount(stack));
      label(betAmount,streetBet ? visibleAmount(streetBet) : "");

      paintChips(balanceChips,stack,true);
      paintChips(betChips,streetBet,true);
      bet.classList.toggle("has-bet",streetBet > 0);
      const positionLabels = {D:"庄位",SB:"小盲",BB:"大盲"};
      if (dealer.dataset.positions !== positions.join(",")) {
        dealer.dataset.positions = positions.join(",");
        dealer.replaceChildren(...positions.map(position => node("span","battle-marker battle-marker-" + position,position)));
      }
      details.setAttribute("aria-label",[
        displayName,id===0?"你":"","剩余筹码 " + amountText.format(stack),streetBet ? "本街下注 " + amountText.format(streetBet) : "",
        ...positions.map(position => positionLabels[position]),stateText
      ].filter(Boolean).join("，"));
      if (shown?.length) {
        hole.setAttribute("aria-label",id === 0 ? "你的底牌" : displayName + " 的摊牌");
        paintCards(hole,shown);
      } else {
        const displayBacks = cardsDealt && !folded;
        const key = displayBacks ? "backs" : "empty";
        if (hole.dataset.cards !== key) {
          hole.dataset.cards = key;
          hole.replaceChildren(...(displayBacks ? [back(),back()] : []));
        }
        if (displayBacks) hole.setAttribute("aria-label",displayName + " 有两张牌背");
        else hole.removeAttribute("aria-label");
      }
      hole.classList.toggle("has-open-cards",Boolean(shown?.length));
    }

    return {seat,balance,bet,cards:hole,dealer,update,bubble,name};
  }

  function create({onDetails=()=>{}}={}) {
    const element = node("section","battle-table-stage");
    element.dataset.testid = "battle-table";
    element.setAttribute("aria-label","对战牌桌");
    const felt = node("div","battle-table-felt");
    felt.setAttribute("aria-hidden","true");
    const layer = node("div","battle-seat-layer");
    const center = node("div","battle-table-center");
    const board = cards([],{slots:5});
    board.dataset.testid = "battle-board";
    board.dataset.motion = "board";
    board.setAttribute("role","group");
    board.setAttribute("aria-label","公共牌");
    const pot = node("div","battle-table-pot");
    pot.setAttribute("role","group");
    pot.dataset.motion = "pot";
    pot.dataset.testid = "battle-pot";
    const potLabel = node("span","battle-pot-label","总底池");
    const potAmount = node("strong","battle-pot-amount","0");
    pot.append(potLabel,potAmount);
    const potDetails = node("button","battle-pot-details","底池明细");
    potDetails.type = "button";
    potDetails.dataset.testid = "battle-pot-details";
    const actor = node("span","battle-table-actor");
    actor.setAttribute("role","status");
    actor.setAttribute("aria-live","polite");
    center.append(board,pot);
    const deck = node("span","battle-motion-origin battle-deck-origin");
    deck.dataset.motion = "deck";
    const discard = node("span","battle-motion-origin battle-discard-origin");
    discard.dataset.motion = "discard";
    const caption=node("span","battle-feedback-caption");
    caption.hidden=true;
    caption.setAttribute("aria-hidden","true");
    const liveRegion=node("span","battle-feedback-live");
    liveRegion.setAttribute("aria-live","polite");
    liveRegion.setAttribute("aria-atomic","true");
    element.append(felt,center,deck,discard,layer,liveRegion);

    function feedback(actions,visible=false) {
      for (const {bubble} of seats) if (!bubble.hidden) bubble.hidden=true;
      liveRegion.textContent=actions.map(a=>{
        const anchor=seats[a.seat];
        if (!anchor) return a.text;
        if (visible) {
          const {bubble}=anchor;
          bubble.dataset.action=a.actionType;
          bubble.dataset.index=a.actionIndex??"";
          const value=a.target?"到 "+a.target:a.amount?" "+a.amount:"";
          bubble.replaceChildren(node("strong","",a.actionType==="refund"?"退回":a.label),
            node("small","",value||a.tag));
          bubble.hidden=false;
        }
        return (a.isHero?"你":anchor.name.title)+"，"+a.text;
      }).join("。");
      actor.hidden=visible && actions.length>0;
      caption.hidden=!actor.hidden;
      caption.textContent=caption.hidden?"":liveRegion.textContent;
    }

    let seats = [], currentSize, id = null, portraits = [], potInfo;
    potDetails.addEventListener("click",() => { if (potInfo) onDetails(potInfo); });

    function update({session,view,record,frame,locked=false}) {
      const size = session.size;
      const appearanceKey = session.id ?? view?.id ?? "teaching";
      if (size !== currentSize) {
        currentSize = size;
        element.dataset.size = String(size);
        seats = Array.from({length:size},(_,seatId) => createSeat(seatId,size,onDetails));
        layer.replaceChildren(...seats.flatMap(anchor => [anchor.seat,anchor.cards,anchor.bet,anchor.dealer]));
      }
      if (id !== appearanceKey || portraits.length !== size) {
        id = appearanceKey;
        portraits = BattleAppearance.forSession(id,size);
      }

      const live = Boolean(view && !view.finished);
      const settlement = record && (view ? view.finished && record.id===view.id :
        record.sessionId===session.id && record.number===session.number) ? record : null;
      const paid=!frame && session.mode==="training" && settlement?.reveal?.handId===settlement?.id && settlement?.reveal;
      const shown = new Map((frame?.shown ?? paid?.players ?? settlement?.shown ?? []).map(player => [player.seat,player.hole]));


      const streetBets = frame?.streetBets ?? seats.map((_,i) => view?.players[i]?.streetBet ?? 0);
      const total = frame?.totalPot ?? view?.pot ?? 0;
      const collected = frame?.collectedPot ?? total - streetBets.reduce((sum,bet) => sum + bet,0);
      const dealt = Boolean((live || frame) && !frame?.dealing);
      const acting = live && !locked ? view.actor : null;
      const settledAmount = settlement?.pots?.reduce((sum,pool) => sum + pool.amount,0) ?? 0;
      const settled = Boolean(settlement && !frame);
      const displayPot = settled ? settledAmount : total;
      const displayLabel = settled ? "本手分池" : "总底池";
      potInfo = {kind:"pot",pot:displayPot,collected,streetBets:streetBets.slice(),record:settlement};
      paintCards(board,frame?.board ?? view?.board ?? settlement?.board ?? [],5);
      label(potLabel,displayLabel);
      label(potAmount,visibleAmount(displayPot));
      pot.setAttribute("aria-label",displayLabel + " " + amountText.format(displayPot));
      const activity = acting === 0 ? "轮到你" + (typeof PokerProfile!=="undefined" && PokerProfile.read().name ? " · "+PokerProfile.read().name : "") : acting !== null ? (session.roster?.[acting]?.name || "对手") + " 思考中" :
        frame ? "行动处理中" : view?.finished ? "本手结束" : live ? "行动处理中" : "等待发牌";
      label(actor,[streetNames[frame?.street ?? view?.street],activity].filter(Boolean).join(" · "));

      seats.forEach((anchor,seatId) => {
        const player = view?.players[seatId];
        const stack = frame?.stacks?.[seatId] ?? player?.stack ?? session.stacks[seatId];
        const folded = frame?.folded?.[seatId] ?? player?.folded ??
          Boolean(settlement?.history.some(a=>a.seat===seatId && a.type==="fold"));
        const positions = [];
        if (seatId === (view?.button ?? session.button)) positions.push("D");

        anchor.update({profile:session.roster?.[seatId],portrait:portraits[seatId],stack,streetBet:streetBets[seatId],folded,
          allIn:Boolean((live || frame) && !folded && stack === 0),acting:acting === seatId,positions,
          shown:paid ? shown.get(seatId) : folded ? [] : seatId === 0 ? (frame?.dealing ? [] : view?.hole ?? settlement?.hole) : shown.get(seatId),
          cardsDealt:dealt,settled});
      });
    }

    return {element,update,feedback,anchors:seat => seats[seat],parts:{board,pot,potDetails,deck,discard,actor,caption,get hero() { return seats[0]?.cards; }}};
  }

  return {create,cards};
})();
