(() => {
  "use strict";
  const root = document.querySelector("#battle-app");
  const notice = document.querySelector("#notice");
  const historyNav = document.querySelector("#history-nav");
  const lobbyNav = document.querySelector("#lobby-nav");
  const analysis = BattleReview.runner();
  const money = n => Number(n).toLocaleString("zh-CN");
  const signed = n => n > 0 ? "+" + money(n) : money(n);
  const roomFor = id => BattleConfig.rooms.find(room => room.id === id);
  const modeName = mode => mode === "training" ? "训练模式" : "挑战模式";
  const streets = {preflop:"翻前",flop:"翻牌",turn:"转牌",river:"河牌"};
  const actionNames = {fold:"弃牌",check:"过牌",call:"跟注",raise:"加到",sb:"小盲",bb:"大盲"};
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("poker-battle-v1") : null;
  let db, state, screen = "lobby", busy = false, refreshing = 0, timer, refreshQueued = false;
  let size = 6, mode = "training", lastRecord, markedOnly = false, historyRows = [], moreHistory = false;
  let reviewRecord, reviewFocus, selected = 0, teaching = null, historyRequest = 0;
  let tableUI = null, suspendMotionPaint = false, viewportWithoutKeyboard = 0;
  let fast = readFastPreference();

  function readFastPreference() {
    try { return localStorage.getItem("poker-battle-fast-motion") === "on"; }
    catch { return false; }
  }

  function el(tag,cls,text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function group(cls,...nodes) {
    const node = el("div",cls); node.append(...nodes); return node;
  }
  function button(label,fn,cls="secondary",disabled=false) {
    const node = el("button",cls,label);
    node.type = "button"; node.disabled = disabled;
    node.addEventListener("click",fn); return node;
  }
  function msg(text="") { notice.textContent = text; }
  function title(name,line) {
    const node = group("title-row",group("",el("h1","",name),el("p","subtitle",line)));
    return node;
  }
  function metrics(items) {
    return group("metrics",...items.map(([label,value]) => group("stat",el("small","",label),el("strong","",value))));
  }
  function select(label,options,value,change) {
    const holder = el("label","",label);
    const field = el("select");
    for (const [key,name] of options) {
      const option = el("option","",name); option.value = key; field.append(option);
    }
    field.value = value; field.onchange = () => change(field.value); holder.append(field); return holder;
  }
  function details(label,...content) {
    const node = el("details","battle-review-details");
    node.append(el("summary","",label),...content);
    return node;
  }
  function cards(ids,slots=ids.length) {
    const row = group("card-row");
    for (let i=0; i<slots; i++) {
      if (i >= ids.length) { const blank=el("span","playing-card empty-card"); blank.setAttribute("aria-hidden","true"); row.append(blank); continue; }
      const id = ids[i], suit = id % 4;
      const rank = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"][id>>2];
      const card = el("span","playing-card"+([1,2].includes(suit)?" warm":""),rank+"♣♦♥♠"[suit]);
      card.setAttribute("aria-label",["梅花","方块","红桃","黑桃"][suit]+rank); row.append(card);
    }
    return row;
  }
  function setScreen(next) {
    if (next === screen) return;
    clearTimeout(timer); analysis.cancel(); historyRequest++; teaching = null; screen = next;
    clearTable(); msg();
  }
  function liveHand() { return state?.session?.hand && !state.session.hand.finished; }
  function motionActive() { return Boolean(tableUI?.motion.active); }
  function cancelMotion() {
    suspendMotionPaint = true;
    try { tableUI?.motion.cancel(); }
    finally { suspendMotionPaint = false; }
  }
  function clearTable() {
    if (!tableUI) return;
    const previous = tableUI;
    tableUI = null;
    previous.drawer.close();
    previous.motion.destroy();
    previous.actions.destroy();
    document.body.classList.remove("battle-at-table","battle-active","battle-keyboard-open");
  }
  function paint() {
    clearTimeout(timer); analysis.cancel();
    root.setAttribute("aria-busy",String(busy || motionActive()));
    lobbyNav.setAttribute("aria-current",screen === "lobby" ? "page" : "false");
    historyNav.setAttribute("aria-current",screen === "history" || screen === "review" ? "page" : "false");
    historyNav.disabled = Boolean(liveHand()) || !state || busy;
    lobbyNav.disabled = busy || !state;
    if (!state) return;
    if (screen === "table" && !state.session) setScreen("lobby");
    if (liveHand() && ["review","history","teaching"].includes(screen)) setScreen("table");
    if (screen === "table") table();
    else if (screen === "teaching") teachingPage();
    else {
      clearTable(); root.replaceChildren();
      if (screen === "lobby") lobby();
      else if (screen === "history") historyPage();
      else if (screen === "review") reviewPage();
      if (busy) root.querySelectorAll("button,select,input").forEach(node => node.disabled = true);
    }
    armBot();
  }
  function armBot() {
    if (busy || motionActive() || document.hidden || !["table","lobby"].includes(screen)) return;
    const h=state.session?.hand;
    if (!h || h.finished || h.actor===0) return;
    const revision=state.version;
    timer=setTimeout(()=>{
      if (state.version===revision && state.session?.hand===h && !document.hidden) void send("bot");
    },h.players[0].folded || !h.players[0].stack || fast ? 20 : 270);
  }
  async function refresh() {
    if (!db) return;
    if (busy) { refreshQueued = true; return; }
    const seq = ++refreshing;
    try {
      const next = await db.read();
      if (seq !== refreshing || busy || (state && next.version < state.version)) return;
      if (state && next.version === state.version) return;
      state = next; cancelMotion();
      try { await loadLast(); }
      finally { if (state === next && !busy) paint(); }
    } catch (e) { msg("读档失败，请重新打开对战页。" + e.message); }
  }
  async function loadLast() {
    const id = state.lastHandId;
    if (!id || lastRecord?.id === id) return;
    const last = await db.hand(id);
    if (state.lastHandId === id) lastRecord = last;
  }
  async function send(type,payload={}) {
    if (busy || !state || motionActive()) return;
    const before = state;
    const cmd = BattleSession.command(before,type,payload);
    busy = true; refreshing++; clearTimeout(timer); msg(); paint();
    let committed = false;
    try {
      state = await db.execute(cmd);
      committed = true;
      if (type === "enter" || type === "start") setScreen("table");
      if (!state.session && screen === "table") setScreen("lobby");
      try { await loadLast(); }
      catch (e) { msg("动作已保存，读取本手记录失败。"+e.message); }
      if (type === "leave" && state.session) msg("已预约退桌。请完成本手，结算后筹码将自动退回钱包。");
      if (type === "leave" && !state.session) msg("已退桌，剩余筹码已转回钱包。");
      channel?.postMessage(state.version);
    } catch (e) {
      cancelMotion(); tableUI?.actions.cancel();
      try { state = await db.read(); await loadLast(); } catch (readError) { msg(readError.message); }
      msg(e.code === "STALE" ? "另一窗口已推进对局，已读取最新状态。" : e.message);
    } finally {
      busy = false;
      const canAnimate = committed && screen === "table" && tableUI && !fast && !document.hidden &&
        (!tableUI.skipHand || tableUI.skipHand!==state.session?.hand?.id);
      const record = lastRecord?.id === state.lastHandId ? lastRecord : null;
      const sequence = canAnimate ? BattleMotion.derive({type,before,after:state,record}) : null;
      if (!sequence || !tableUI.motion.play(sequence)) paint();
      if (refreshQueued) { refreshQueued = false; void refresh(); }
    }
  }
  function lobby() {
    root.append(title("人机对战","100 BB · 无前注 · 无抽水"),
      metrics([["钱包余额",money(state.wallet)],["累计对局净收益",signed(state.net)],["已结算手数",money(state.hands)],["历史最高可达场次",roomFor(state.highestRoom)?.name || "—"]]));
    if (state.session) {
      const s = state.session;
      root.append(group("panel-block",el("h2","",roomFor(s.roomId).name+" · "+s.size+" 人桌"),
        el("p","subtitle",modeName(s.mode)+" · 桌上筹码 "+money(s.stacks[0])+(s.leavePending?" · 本手结束后退桌":"")+(s.hand&&!s.hand.finished&&s.hand.actor===0?" · 轮到你行动":"")),
        group("actions",button("继续对局",() => {setScreen("table");paint();},"primary"))));
    }
    if (state.bankruptcy) root.append(group("panel-block",el("h2","","筹码已归零"),el("p","subtitle","领取起步筹码后可以重新进入新手场。"),
      group("actions",button("领取 "+BattleConfig.reliefGrant+" 筹码",()=>send("claim"),"primary"))));
    if (lastRecord && !state.session && lastRecord.id === state.lastHandId) appendRecap(lastRecord);
    const panel = group("panel-block",el("h2","","选择练习场"));
    panel.append(group("controls",
      select("桌型",[[6,"6 人桌"],[9,"9 人桌"]],size,v=>{size=Number(v);paint();}),
      select("对战模式",[["training","训练模式"],["challenge","挑战模式"]],mode,v=>{mode=v;paint();})),
      el("p","subtitle",mode==="training"?"入桌后可查看机器人风格与倾向。":"本桌仅公开座位、昵称和牌桌行动。"));
    const list = group("rooms");
    for (const room of BattleConfig.rooms) {
      const buy = BattleSession.buyIn(room.id,state.wallet);
      list.append(group("room-row",group("",el("strong","",room.name),el("small","mobile-blind","盲注 "+room.sb+"/"+room.bb)),
        group("blind",el("b","",room.sb+" / "+room.bb),el("small","","小盲 / 大盲")),
        group("room-stack",el("b","",money(room.buyIn)),el("small","","买入 / 补码上限 "+money(room.cap))),
        button(state.session ? "请先退桌" : buy ? "带入 "+money(buy) : "筹码不足",
          ()=>send("enter",{roomId:room.id,size,mode}),buy&&!state.session?"primary":"secondary",!buy||Boolean(state.session))));
    }
    panel.append(list); root.append(panel);
  }
  function publicName(s,seat) { return seat === 0 ? ((typeof PokerProfile !== "undefined" && PokerProfile.read().name) || "你") : s.roster[seat]?.name || "座位 "+(seat+1); }
  function actionText(a) {
    if (a.type === "raise") return "加到 "+money(a.raiseTo ?? a.streetBet);
    return (actionNames[a.type] || a.type) + (a.amount > 0 ? " "+money(a.amount) : "");
  }
  function log(history,names,botBases=[]) {
    const list = details("完整行动线（"+history.length+"）");
    const sources = new Map(botBases.map(({index,basis})=>[history[index],basis]));
    const labels = {certain_showdown:"确定分池收益",estimated_showdown:"范围加权摊牌估算",heuristic:"规则启发式"};
    for (const [street,label] of Object.entries(streets)) {
      const entries = history.filter(action=>action.street === street);
      if (!entries.length) continue;
      const lines = el("ol","log-list");
      for (const a of entries) {
        const row = el("li","",names(a.seat)+" · "+actionText(a));
        const basis = sources.get(a);
        const source = basis?.type === "teaching_range" ? `${basis.source} · 版本 ${basis.version}` : labels[basis?.type];
        if (source) {
          const sizing = a.type === "raise" && basis.sizing === "dynamic" ? " · 动态加注尺度" : "";
          row.append(el("span","muted"," · "+source+sizing));
        }
        lines.append(row);
      }
      list.append(el("h3","battle-log-heading",label),lines);
    }
    return list;
  }
  function openDrawer(table,name,...contents) {
    const {drawer,drawerTitle,drawerBody,drawerClose}=table;
    drawerTitle.textContent = name;
    drawerBody.replaceChildren(...contents);
    if (!drawer.open) drawer.showModal();
    drawerClose.focus({preventScroll:true});
  }
  function breakdown(amount) {
    if (!amount) return el("p","muted","0 筹码");
    const list=el("ul","battle-chip-breakdown");
    for (const {denomination,count} of BattleChips.model(amount).breakdown) {
      list.append(el("li","",money(count)+" 枚 × "+money(denomination.value)));
    }
    return list;
  }
  function seatDetails(table,info) {
    const {kind,name,stack,streetBet,pot,collected,record:settlement}=info;
    if (kind==="pot") {
      if (settlement && !table.motion.active) {
        openDrawer(table,"结算详情",settlementDetails(BattleReview.settlement(settlement)));
        return;
      }
      openDrawer(table,"总底池",el("p","","总底池 "+money(pot)),
        el("p","","已归集 "+money(collected)+" · 各座本街下注 "+money(pot-collected)),breakdown(collected));
      return;
    }
    openDrawer(table,name,el("p","","剩余筹码 "+money(stack)),breakdown(stack),
      el("p","","本街下注 "+money(streetBet)),...(streetBet?[breakdown(streetBet)]:[]));
  }
  function setFast(value) {
    fast = value;
    try { localStorage.setItem("poker-battle-fast-motion",value?"on":"off"); } catch { /* session-only preference */ }
    if (fast) cancelMotion();
    paint();
  }
  function tableMenu(table) {
    const practice=screen==="teaching";
    const s=practice?teaching:state.session;
    const h=practice?BattleEngine.view(s.hand,0):s.hand;
    const live=h&&!h.finished;
    const home=el("a","battle-drawer-link","返回训练营首页"); home.href="../index.html";
    const menu=group("battle-drawer-actions");
    if (practice) menu.append(button("结束练习并返回复盘",()=>openReview(reviewRecord)));
    else {
      menu.append(button("大厅",()=>{setScreen("lobby");paint();}));
      if (!live) menu.append(button("牌局记录",()=>void historyList()));
      if (live) menu.append(button(s.leavePending?"已预约手末退桌":"本手结束后退桌",()=>{
        table.drawer.close(); cancelMotion(); void send("leave");
      },"secondary",s.leavePending||busy));
      else {
        const add = Math.min(state.wallet,roomFor(s.roomId).cap-s.stacks[0]);
        if (s.stacks[0]>0 && add>0) menu.append(button("补码 "+money(add),()=>{
          table.drawer.close(); void send("topUp");
        },"secondary",busy||motionActive()));
        menu.append(button("退桌并返还筹码",()=>{
          table.drawer.close(); void send("leave");
        },"secondary",busy||motionActive()));
      }
    }
    menu.append(home);
    const speed=button(fast?"恢复标准动画":"开启快速模式",()=>{setFast(!fast);tableMenu(table);});
    speed.setAttribute("aria-pressed",String(fast));
    menu.append(speed);
    const detail=[];
    if (!practice) detail.push(el("p","","钱包余额 "+money(state.wallet)));
    if (h) detail.push(log(h.history,i=>publicName(s,i)));
    if (s.mode==="training") {
      const profiles=el("details"); profiles.append(el("summary","","查看本桌机器人倾向"));
      for (const profile of s.roster.slice(1)) {
        profiles.append(el("p","subtitle",profile.name+" · "+profile.role+"　"+profile.tendency));
      }
      detail.push(profiles);
    }
    openDrawer(table,"牌桌菜单",menu,...detail);
  }
  function mountTable(key,practice) {
    if (tableUI?.key===key) return tableUI;
    clearTable();
    const owner={key,frame:null};
    const heading=el("h1","battle-table-title");
    const meta=el("p","battle-table-meta");
    const menu=button("更多",()=>tableMenu(owner),"secondary battle-menu-button");
    menu.dataset.testid="battle-menu";
    const back=button("‹",()=>{
      if (practice) openReview(reviewRecord);
      else {setScreen("lobby");paint();}
    },"secondary battle-back-button");
    back.setAttribute("aria-label",practice?"返回复盘":"返回对战大厅");
    back.title=practice?"返回复盘":"返回对战大厅 · 保留当前牌局";
    const status=group("battle-table-status",back,group("battle-table-labels",heading,meta),menu);
    const tableView=BattleTableView.create({onDetails:info=>seatDetails(owner,info)});
    const actions=BattleActionPanel.create({act:action=>{
      if (tableUI!==owner) return;
      if (practice) {
        if (owner.handVersion===teaching?.hand.version) return teachingAct(action);
      } else if (owner.accountVersion===state.version) {
        return send("act",{action});
      }
      msg("牌桌状态已更新，请重新选择动作。");
    }});
    const between=group("battle-between-actions");
    const quick=button("快进本手",()=>{owner.skipHand=state.session?.hand?.id;cancelMotion();paint();},"secondary");
    quick.dataset.testid="battle-skip-motion";
    const shortcuts=group("battle-quick-actions",quick);
    const footer=group("battle-table-footer",actions.element,between,shortcuts);
    const drawer=el("dialog","battle-drawer");
    const drawerTitle=el("h2","battle-drawer-title"); drawerTitle.id="battle-drawer-title";
    drawer.setAttribute("aria-labelledby",drawerTitle.id);
    const drawerClose=button("关闭",()=>drawer.close(),"secondary battle-drawer-close");
    const drawerBody=group("battle-drawer-content");
    drawer.append(group("battle-drawer-header",drawerTitle,drawerClose),drawerBody);
    drawer.addEventListener("close",()=>{if (!drawer.open) drawerBody.replaceChildren();});
    const shell=group("battle-table-shell",status,tableView.element,footer,drawer);
    const motion=BattleMotion.create({root:shell,onChange(_active,frame){
      owner.frame=frame;
      if (tableUI===owner && !suspendMotionPaint) paint();
    }});
    Object.assign(owner,{shell,tableView,actions,motion,heading,meta,between,quick,shortcuts,drawer,drawerTitle,drawerClose,drawerBody});
    tableUI=owner;
    document.body.classList.add("battle-at-table","battle-active");
    root.replaceChildren(shell);
    syncViewport();
    return owner;
  }
  function displayTable(s,h,rec,practice=false) {
    const room=roomFor(s.roomId);
    const ui=mountTable((practice?"practice:":"table:")+s.id,practice);
    const locked=busy||ui.motion.active;
    ui.accountVersion=practice?h?.version:state.version;
    ui.handVersion=h?.version;
    ui.heading.textContent=practice?"教学重打":room.name+" · "+s.size+" 人桌";
    ui.meta.textContent=(practice?s.size+" 人 · ":"")+"盲注 "+room.sb+" / "+room.bb+" · "+modeName(s.mode);
    ui.tableView.update({session:s,view:h,record:rec,locked,frame:ui.frame});
    ui.actions.update({view:h,sessionId:s.id,accountVersion:ui.accountVersion,disabled:locked});
    const canSkip=!practice&&h&&!h.finished&&(h.players[0].folded||!h.players[0].stack)&&ui.skipHand!==h.id&&!fast;
    ui.shortcuts.hidden=!canSkip;
    return ui;
  }
  function table() {
    const s=state.session,room=roomFor(s.roomId),h=s.hand,live=h&&!h.finished;
    const rec=lastRecord?.sessionId===s.id&&lastRecord.number===s.number&&
      (!h||(h.finished&&lastRecord.id===h.id))?lastRecord:null;
    const ui=displayTable(s,h,rec);
    const locked=busy||ui.motion.active;
    const key=JSON.stringify([!live,h?.id,rec?.id,s.stacks[0],state.wallet,state.bankruptcy,locked]);
    if (ui.betweenKey===key) return;
    ui.betweenKey=key; ui.between.replaceChildren();
    if (live||ui.motion.active) return;
    const moves=[];
    if (s.stacks[0]>0) {
      moves.push(button(s.number?"下一手":"开始发牌",()=>send("start"),"primary"));
    } else {
      const buy=BattleSession.buyIn(room.id,state.wallet);
      if (buy) moves.push(button("同桌重新买入 "+money(buy),()=>send("rebuy"),"primary"));
      else if (state.bankruptcy) moves.push(button("领取 "+BattleConfig.reliefGrant+" 筹码",()=>send("claim"),"primary"));
      else moves.push(button("退桌并返还筹码",()=>send("leave"),"primary"));
    }
    if (rec) {
      const result = BattleReview.settlement(rec,seat=>seat===0?"你":publicName(s,seat));
      const review = button("整手复盘",()=>openReview(rec));
      review.dataset.testid="battle-settlement";
      moves.push(review);
      ui.between.append(group("battle-settlement-bar",settlementHeadline(result),group("battle-settlement-actions",...moves)));
    } else {
      if (h?.finished) ui.between.append(el("p","battle-settlement-pending","本手已结束，正在读取结算记录…"));
      ui.between.append(...moves);
    }
    for (const move of moves) move.disabled=locked;
  }
  function settlementHeadline(result) {
    const {net,outcome}=result;
    const amount = net === 0 ? "本手净额 0 筹码" : "本手 "+(net>0?"+":"−")+money(Math.abs(net))+" 筹码";
    return group("battle-settlement-headline",el("strong","battle-settlement-net "+(net>0?"is-positive":net<0?"is-negative":""),amount),
      el("span","battle-settlement-outcome",outcome));
  }
  function settlementDetails(result) {
    const section = group("recap battle-recap-details",el("p","","本手净输赢 "+signed(result.net)+" 筹码"));
    const seatName = seat => seat===0?"你":`${seat+1} 号位`;
    for (const [index,pot] of result.pots.entries()) {
      const awards = pot.awards.map(({seat,amount})=>seatName(seat)+" 获池 "+money(amount));
      section.append(el("p","",(index?"边池 "+index:"主池")+" "+money(pot.amount)+" · "+awards.join("、")));
    }
    for (const {seat,amount} of result.refunds) section.append(el("p","muted",seatName(seat)+" 收回未跟注筹码 "+money(amount)));
    if (Number.isFinite(result.stack)) section.append(el("p","muted","结算后桌上 "+money(result.stack)));
    if (result.cashout!=null) section.append(el("p","muted","退桌返还 "+money(result.cashout)+" 筹码"));
    if (Number.isFinite(result.wallet)) section.append(el("p","muted","结算时钱包 "+money(result.wallet)));
    for (const {seat,hole} of result.shown) {
      section.append(group("streetline battle-shown-line",el("span","muted",seatName(seat)+" · 已公开摊牌"),cards(hole)));
    }
    return section;
  }
  function appendRecap(rec) {
    const result = BattleReview.settlement(rec);
    root.append(group("recap",el("h2","","本手结算"),settlementHeadline(result),
      group("actions",button("整手复盘",()=>openReview(rec))),details("结算详情",settlementDetails(result))));
  }
  async function historyList(more=false) {
    if (!db || busy || liveHand()) return;
    setScreen("history");
    const flag=markedOnly, request=++historyRequest;
    try {
      const rows=flag?await db.mistakes():await db.history(21,more?historyRows.at(-1).version:Infinity);
      if (request!==historyRequest||screen!=="history"||flag!==markedOnly) return;
      moreHistory=!flag&&rows.length>20;
      historyRows=(more?historyRows:[]).concat(flag?rows:rows.slice(0,20));paint();
    } catch(e){msg(e.message);}
  }
  function historyPage() {
    root.append(title("牌局记录","已完成的正式牌局 · 各档盲注分别折算为 BB"));
    const stats=el("table","stats-table"); const head=el("tr");
    for(const x of ["场次 / 桌型 / 模式","手数","净收益","bb/100"]) head.append(el("th","",x));
    stats.append(head);
    for (const g of state.stats) {
      const row=el("tr");
      for (const x of [roomFor(g.roomId).name+" · "+g.size+" 人 · "+modeName(g.mode),g.hands,signed(g.net),(100*g.bbNet/g.hands).toFixed(1)]) row.append(el("td","",x));
      stats.append(row);
    }
    const norm=state.stats.reduce((a,b)=>a+b.bbNet,0);
    root.append(metrics([["总手数",money(state.hands)],["净收益",signed(state.net)],["综合 bb/100",state.hands?(norm*100/state.hands).toFixed(1):"—"]]),
      group("panel-block",el("h2","","分组战绩"),stats,el("p","subtitle","短期盈亏受发牌波动影响，请结合样本手数阅读。")));
    const list=group("panel-block",group("title-row",el("h2","",markedOnly?"复练本":"逐手记录"),button(markedOnly?"显示全部":"只看复练本",()=>{markedOnly=!markedOnly;historyList();})));
    if (!historyRows.length) list.append(el("p","muted",markedOnly?"还没有标记的牌局。":"尚无已结算牌局。"));
    for(const rec of historyRows) list.append(group("list-row",group("",el("strong","",roomFor(rec.roomId).name+" · "+rec.size+" 人 · "+modeName(rec.mode)),
      el("p","subtitle",new Date(rec.at).toLocaleString("zh-CN")+"　"+signed(rec.net)+" 筹码")),button("查看复盘",()=>openReview(rec))));
    if (moreHistory) list.append(button("加载更早牌局",()=>historyList(true)));root.append(list);
  }
  function openReview(rec) {
    if (liveHand()) return;
    setScreen("review"); reviewRecord = rec; reviewFocus = BattleReview.focus(rec);
    selected = reviewFocus[0]?.index ?? 0;
    paint();
  }
  function decisionCaption(decision) {
    const {action}=decision;
    const {actualInvested}=BattleReview.decisionAmounts(decision);
    if (action.type === "raise") return "加注至 "+money(action.raiseTo)+"（本次再投入 "+money(actualInvested)+"）";
    if (action.type === "call") return "跟注 "+money(actualInvested);
    return actionText(action);
  }
  function reviewEvidence(r) {
    const moment=group("battle-decision-moment");
    const answer=group("battle-estimate-body");
    const estimate=details("权益估计与假设",answer);
    const picker=select("选择决策",r.decisions.map((decision,index)=>[
      index,(index+1)+" · "+streets[decision.view.street]+" · "+decisionCaption(decision)
    ]),selected,value=>{
      selected=Number(value); showMoment(); if (estimate.open) startEstimate();
    });
    const decisions=details("所有决策（"+r.decisions.length+"）",picker,moment);
    function showMoment() {
      const decision=r.decisions[selected],{view}=decision,{facts,advice}=BattleReview.explain(decision);
      const {actualInvested,facedCallAmount}=BattleReview.decisionAmounts(decision);
      moment.replaceChildren(el("h3","",streets[view.street]+" · 第 "+(selected+1)+" 次决策"),
        view.board.length?cards(view.board):el("p","muted","当时未发公共牌。"),
        el("p","","当时选择 "+decisionCaption(decision)),
        el("p","muted",`此前已投入 ${money(view.players[view.seat].contribution ?? 0)} · 本次投入 ${money(actualInvested)} · 跟注价格 ${money(facedCallAmount)}`),
        el("p","",facts),el("p","muted",advice));
      const link=BattleRiver.link(view);
      if (link && document.documentElement.dataset.strategyAvailable!=="false") {
        const anchor=el("a","","在河牌策略页设置双方范围"); anchor.href=link; moment.append(anchor);
      }
    }
    function startEstimate() {
      const index=selected, view=r.decisions[index].view;
      const result=el("p","study-note estimate","正在抽样…");
      result.setAttribute("aria-live","polite");
      answer.replaceChildren(el("p","subtitle",streets[view.street]+" · 第 "+(index+1)+" 次决策"),result,
        el("p","subtitle","假设对手可用底牌等权，按当前跟注额固定各池，忽略后续下注。估计量为摊牌时的底池份额。"));
      analysis.start(r.id,index,view,({result:data,error})=>{
        if (!result.isConnected || !estimate.open || screen!=="review" || reviewRecord!==r || selected!==index) return;
        result.textContent=error?"抽样未完成 · "+error:data.share===null?"当前没有可估计份额的已匹配底池。":
          "摊牌权益估计 "+(data.share*100).toFixed(1)+"%（抽样标准误 "+(100*data.standardError).toFixed(1)+" 个百分点）。"+
          "可争底池 "+money(data.eligiblePot)+"，联合抽样 "+money(data.samples)+" 次。";
      });
    }
    decisions.addEventListener("toggle",()=>{if (decisions.open && !moment.hasChildNodes()) showMoment();});
    estimate.addEventListener("toggle",()=>{
      if (!estimate.isConnected) return;
      if (estimate.open) startEstimate();
      else { analysis.cancel(); answer.replaceChildren(); }
    });
    return {decisions,estimate};
  }
  function reviewPage() {
    const r=reviewRecord;
    const result=BattleReview.settlement(r);
    const meta=roomFor(r.roomId).name+" · "+r.size+" 人桌 · "+modeName(r.mode)+" · 第 "+money(r.number)+" 手";
    const cardNotes=group("battle-review-cards",group("",el("small","muted","你的底牌"),cards(r.hole||[])),
      group("",el("small","muted","最终公共牌"),r.board?.length?cards(r.board):el("p","subtitle","未发公共牌")));
    root.append(title("整手复盘",meta),group("battle-review-result",settlementHeadline(result),cardNotes));
    const detailPanel=group("battle-review-sections");
    if (r.decisions.length) {
      const {decisions,estimate}=reviewEvidence(r);
      detailPanel.append(decisions,details("摊牌与资金详情",settlementDetails(result)),log(r.history,i=>i===0?"你":(i+1)+" 号位",r.botBases),estimate);
      for (const item of reviewFocus) {
        const show=button("展开当时局面",()=>{
          selected=item.index;
          const picker=decisions.querySelector("select");
          picker.value=String(item.index); picker.dispatchEvent(new Event("change"));
          decisions.open=true;
          decisions.querySelector("summary").focus();
        },"secondary battle-review-jump");
        const when=streets[item.street]+" · 决策 "+(item.index+1);
        root.append(group("battle-review-focus",group("battle-review-focus-title",el("h2","",item.priority?"关键决策":"重点回看"),
          el("span","battle-review-basis",item.basis)),el("p","battle-review-when",when),
          el("p","battle-review-actual","当时选择 "+decisionCaption(r.decisions[item.index])),
          el("h3","",item.focus),el("p","",item.reason),el("p","battle-review-next","下次关注 · "+item.next),show));
      }
    } else {
      root.append(el("p","battle-review-empty","本手没有需要你主动选择的行动。"));
      detailPanel.append(details("摊牌与资金详情",settlementDetails(result)),log(r.history,i=>i===0?"你":(i+1)+" 号位",r.botBases));
    }
    root.append(group("actions battle-review-actions",button("从本手起点重打",()=>startTeaching(r),"primary"),
      button("加入复练本",async()=>{try{await db.mark(r.id,true);msg("已加入复练本。");}catch(e){msg(e.message);}}),
      button(state.session?"返回牌桌":"返回大厅",()=>{setScreen(state.session?"table":"lobby");paint();})),detailPanel,
      details("复练本管理",button("移出复练本",async()=>{try{await db.mark(r.id,false);msg("已移出复练本。");}catch(e){msg(e.message);}})));
  }
  function rand() {return crypto.getRandomValues(new Uint32Array(1))[0];}
  function startTeaching(r) {
    if(liveHand()) return;
    const room=roomFor(r.roomId),profiles=BattleBots.roster(r.roomId,r.size,rand());
    setScreen("teaching");
    teaching={id:"practice-"+rand(),roomId:r.roomId,profiles,rng:rand(),stacks:r.startStacks,size:r.size,mode:r.mode,
      roster:profiles.map(p=>p&&({name:p.name,...(r.mode==="training"&&{role:p.roleName,tendency:p.tendency})})),
      hand:BattleEngine.startHand({stacks:r.startStacks.slice(),button:r.button,sb:room.sb,bb:room.bb,seed:rand(),handId:"practice-"+rand(),heroHole:r.hole})};
    paint();
  }
  function teachingAct(action) {
    if (screen!=="teaching" || !teaching || teaching.hand.finished || teaching.hand.actor!==0) return;
    teaching.hand=BattleEngine.act(teaching.hand,action);paint();
  }
  function teachingPage() {
    const t=teaching, h=t.hand, v=BattleEngine.view(h,0);
    const settled=h.finished?{id:h.id,...h.result,net:h.result.net[0],stack:h.players[0].stack}:null;
    const ui=displayTable(t,v,settled,true);
    if (ui.betweenKey!==h.finished) {
      ui.betweenKey=h.finished;
      const contents=[button("结束练习并返回复盘",()=>openReview(reviewRecord))];
      if (h.finished) contents.unshift(el("p","study-note","教学手净额 "+signed(h.players[0].stack-t.stacks[0])));
      ui.between.replaceChildren(...contents);
    }
    if (!h.finished&&h.actor!==0&&!document.hidden) timer=setTimeout(()=>{
      if(teaching!==t||t.hand!==h)return;
      const choice=BattleBots.decide(BattleEngine.view(h,h.actor),t.profiles[h.actor],t.rng);
      t.rng=choice.rngState;
      t.hand=BattleEngine.act(h,choice.action);paint();
    },h.players[0].folded?15:160);
  }
  function syncViewport() {
    if (!tableUI) return;
    const viewport=window.visualViewport;
    const height=viewport&&viewport.scale<=1.05?viewport.height:window.innerHeight;
    const editing=document.activeElement?.matches('[data-testid="battle-raise-input"]');
    if (!editing) viewportWithoutKeyboard=height;
    document.body.classList.toggle("battle-keyboard-open",Boolean(editing&&viewportWithoutKeyboard-height>80));
    document.body.style.setProperty("--battle-viewport",Math.floor(height)+"px");
  }
  function resized() {
    syncViewport();
    if (motionActive()) { cancelMotion(); paint(); }
  }
  lobbyNav.onclick=async()=>{setScreen("lobby");await loadLast();paint();};
  historyNav.onclick=()=>historyList();
  window.addEventListener("focus",refresh);
  window.addEventListener("resize",resized);
  window.visualViewport?.addEventListener("resize",resized);
  document.addEventListener("focusin",syncViewport);
  document.addEventListener("focusout",()=>requestAnimationFrame(syncViewport));
  window.addEventListener("pagehide",()=>{
    cancelMotion(); tableUI?.actions.cancel(); analysis.cancel(); clearTimeout(timer);
  });
  window.addEventListener("pageshow",event=>{
    if (event.persisted && state) { paint(); void refresh(); }
  });
  document.addEventListener("visibilitychange",()=>{
    cancelMotion();
    if (state) paint();
    if (!document.hidden) void refresh();
  });
  if(channel)channel.onmessage=refresh;
  async function applyEntryRoute() {
    if (!state || busy) return;
    const route=location.hash.slice(1);
    if (route==="history" || route==="mistakes") {
      if (liveHand()) {
        setScreen("table");paint();msg("请先完成当前手牌，结算后即可查看记录。");
      } else {
        markedOnly=route==="mistakes";
        await historyList();
      }
      return;
    }
    setScreen(state.session && route==="table" ? "table" : "lobby");
    paint();
  }
  window.addEventListener("hashchange",()=>void applyEntryRoute());
  async function init() {
    try {
      db=await BattleStore.open();state=await db.read();
      await applyEntryRoute();
      try { await loadLast(); }
      catch (e) { msg("本地账户已读取，本手结算记录暂不可用。"+e.message); }
      if (lastRecord && (screen==="table" || screen==="lobby")) paint();
    } catch(e) {
      msg("无法读取本地对战账户。"+e.message);
      root.replaceChildren(title("账户暂不可用","请确认当前浏览器允许本地存储，再重试。"),button("重新读档",()=>location.reload()));
      root.setAttribute("aria-busy","false");
    }
  }
  init();
})();
