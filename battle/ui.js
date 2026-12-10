(() => {
  "use strict";
  const root = document.querySelector("#battle-app");
  const notice = document.querySelector("#notice");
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
  let selectedRoom = BattleConfig.rooms[0]?.id;
  let size = 6, mode = "training", lastRecord;
  let reviewRecord, reviewFocus, selected = 0, teaching = null;
  let tableUI = null, suspendMotionPaint = false, viewportWithoutKeyboard = 0;
  let fast = readFastPreference();
  let captionTimer;
  const audio=BattleAudio.create({caption:text=>{
    if (!tableUI) return;
    const line=tableUI.caption;
    line.textContent=text;line.hidden=false;
    clearTimeout(captionTimer);
    captionTimer=setTimeout(()=>{line.hidden=true;},2200);
  }});
  for (const type of ["pointerdown","keydown","click"]) document.addEventListener(type,event=>{
    if (event.isTrusted) audio.unlock();
  },{capture:true,passive:true});
  function muteBackground() {
    audio.stop();clearTimeout(captionTimer);
    if (tableUI) tableUI.caption.hidden=true;
  }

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
    clearTimeout(timer); analysis.cancel(); teaching = null;
    if (!["teaching","review"].includes(next)) reviewRecord = reviewFocus = null;
    screen = next;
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
    muteBackground();
    tableUI = null;
    previous.observer.disconnect();
    previous.drawer.close();
    previous.motion.destroy();
    previous.actions.destroy();
    document.body.classList.remove("battle-at-table","battle-active","battle-keyboard-open");
  }
  function paint() {
    clearTimeout(timer); analysis.cancel();
    root.setAttribute("aria-busy",String(busy || motionActive()));
    lobbyNav.setAttribute("aria-current",screen === "lobby" ? "page" : "false");
    lobbyNav.disabled = busy || !state;
    if (!state) return;
    if (screen === "table" && !state.session) setScreen("lobby");
    if (["review","teaching"].includes(screen) && !allowed(reviewRecord)) setScreen(state.session?"table":"lobby");
    document.body.dataset.battleScreen=screen;
    if (screen === "table") table();
    else if (screen === "teaching") teachingPage();
    else {
      clearTable(); root.replaceChildren();
      if (screen === "lobby") lobby();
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
      state = next; cancelMotion(); analysis.cancel(); tableUI?.drawer.close();
      if (["review","teaching"].includes(screen) && !allowed(reviewRecord)) paint();
      try { await loadLast(); }
      finally { if (state === next && !busy) paint(); }
    } catch (e) { msg("读档失败，请重新打开对战页。" + e.message); }
  }
  async function loadLast() {
    const snapshot=state,id=BattleSession.currentId(snapshot);
    lastRecord=null;
    if (!id) return;
    const [last,reveal]=await Promise.all([db.hand(id),snapshot.session.mode==="training"?db.handReveal(id):null]);
    if (state===snapshot && BattleSession.currentRecord(state,last)) {
      lastRecord=reveal?{...last,reveal}:last;
      if (reviewRecord?.id===id) reviewRecord=lastRecord;
    }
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
      const canAnimate = committed && screen === "table" && tableUI && !document.hidden;
      const record = lastRecord?.id === state.lastHandId ? lastRecord : null;
      const sequence = canAnimate ? BattleMotion.derive({type,before,after:state,record}) : null;
      if (canAnimate) {
        const sound=audio.committed({type,before,after:state,sequence,record});
        if (sequence) sequence.sound=sound;
        else sound?.();
      }
      if (!sequence || !tableUI.motion.play(sequence,{fast:fast || tableUI.skipHand===state.session?.hand?.id})) paint();
      if (refreshQueued) { refreshQueued = false; void refresh(); }
    }
  }
  function lobby() {
    root.append(group("battle-wallet",el("span","","钱包余额"),el("strong","",money(state.wallet))));
    if (state.session) {
      const s = state.session;
      root.append(group("panel-block",el("h2","",roomFor(s.roomId).name+" · "+s.size+" 人桌"),
        el("p","subtitle",modeName(s.mode)+" · 桌上筹码 "+money(s.stacks[0])+(s.leavePending?" · 本手结束后退桌":"")+(s.hand&&!s.hand.finished&&s.hand.actor===0?" · 轮到你行动":"")),
        group("actions",button("继续对局",() => {setScreen("table");paint();},"primary"))));
    }
    if (state.bankruptcy) root.append(group("panel-block",el("h2","","筹码已归零"),el("p","subtitle","领取起步筹码后可以重新进入新手场。"),
      group("actions",button("领取 "+BattleConfig.reliefGrant+" 筹码",()=>send("claim"),"primary"))));
    if (!state.session && state.stats.some(row=>row.revealSpend>0)) root.append(paidHistory());
    if (state.session || state.bankruptcy) return;
    const panel = group("panel-block battle-room-panel",el("h2","","选择练习场"));
    panel.append(group("controls",
      select("桌型",[[6,"6 人桌"],[9,"9 人桌"]],size,v=>{size=Number(v);paint();}),
      select("对战模式",[["training","训练模式"],["challenge","挑战模式"]],mode,v=>{mode=v;paint();})),
      el("p","subtitle",mode==="training"?"可查看对手风格，结算后可复盘本手。":"隐藏对手风格，手后仅显示结算。"));
    const list = group("rooms");
    list.setAttribute("role","radiogroup");
    list.setAttribute("aria-label","盲注与带入");
    if (!BattleConfig.rooms.some(room=>room.id===selectedRoom&&BattleSession.buyIn(room.id,state.wallet))) {
      selectedRoom=BattleConfig.rooms.find(room=>BattleSession.buyIn(room.id,state.wallet))?.id;
    }
    const enter=button("",()=>send("enter",{roomId:selectedRoom,size,mode}),"primary battle-enter");
    const updateLabel=()=>{
      const buy=selectedRoom && BattleSession.buyIn(selectedRoom,state.wallet);
      enter.textContent=buy ? "带入 "+money(buy) : "筹码不足";
      enter.disabled=!buy;
    };
    for (const room of BattleConfig.rooms) {
      const buy=BattleSession.buyIn(room.id,state.wallet);
      const field=el("input");
      field.type="radio";
      field.name="battle-room";
      field.value=String(room.id);
      field.checked=room.id===selectedRoom;
      field.disabled=!buy;
      field.onchange=()=>{selectedRoom=room.id;updateLabel();};
      const row=el("label","room-row");
      row.append(group("",el("strong","",room.name),el("small","mobile-blind","盲注 "+room.sb+"/"+room.bb)),
        group("blind",el("b","",room.sb+" / "+room.bb),el("small","","小盲 / 大盲")),
        group("room-stack",el("b","",money(buy||room.buyIn)),el("small","",buy&&buy<room.buyIn?"短带入 · 上限 "+money(room.cap):"带入")),
        group("battle-room-choice",el("span","",buy?"":"筹码不足"),field));
      list.append(row);
    }
    updateLabel();
    panel.append(list,enter); root.append(panel);
  }
  function publicName(s,seat) { return seat === 0 ? ((typeof PokerProfile !== "undefined" && PokerProfile.read().name) || "你") : s?.roster[seat]?.name || "座位 "+(seat+1); }
  function revealedCards(rec) {
    const {players,feeBB,feeChips,after}=rec.reveal;
    const section=group("battle-paid-cards",el("strong","","已付费公开全部手牌"),
      el("p","subtitle","费用 "+feeBB+" BB / "+feeChips+" 筹码 · 扣费后剩余 "+money(after)));
    for (const p of players) section.append(group("battle-paid-seat",
      el("span","",(p.seat?"座位 "+(p.seat+1):"你")+(p.folded?" · 已弃牌":p.allIn?" · 全下":"")),cards(p.hole)));
    return section;
  }
  function paidHistory() {
    const panel=details("训练复盘 · 已购手牌"),list=group("battle-paid-history");
    let before=Infinity;
    const more=button("更早的记录",load);
    panel.append(list,more);
    async function load() {
      more.disabled=true;
      try {
        const rows=await db.history(30,before);
        for (const r of rows) {
          if (!panel.isConnected) return;
          if (r.mode!=="training") continue;
          const reveal=await db.handReveal(r.id);
          if (!reveal) continue;
          const label=roomFor(r.roomId).name+" · 第 "+r.number+" 手 · "+new Date(r.at).toLocaleString("zh-CN");
          list.append(details(label,revealedCards({...r,reveal}),cards(r.board),settlementDetails(BattleReview.settlement(r,i=>i?"座位 "+(i+1):"你")),
            replayDetails(r,i=>i?"座位 "+(i+1):"你"),log(r.history,i=>i?"座位 "+(i+1):"你")));
        }
        more.hidden=rows.length<30;
        before=rows.at(-1)?.version;
      } catch(e) { msg("读取已购手牌失败。"+e.message); }
      finally { more.disabled=false; }
    }
    panel.addEventListener("toggle",()=>{if (panel.open && before===Infinity && !more.disabled) void load();});
    return panel;
  }
  function revealControl(ui,rec) {
    if (rec.reveal) return button("全部手牌 · 已购买",()=>openDrawer(ui,"全部手牌",revealedCards(rec)));
    if (!BattleSession.hasHidden(rec)) return el("span","battle-reveal-complete","本手所有底牌已公开");
    const {feeBB,feeChips}=BattleSession.revealPrice(rec.roomId),before=state.session.stacks[0];
    const price=feeBB+" BB / "+feeChips+" 筹码",short=before<feeChips;
    const buy=button(short?"桌上筹码不足":"查看全部手牌",()=>{
      const snapshot=state;
      if (!allowed(rec) || screen!=="table" || rec!==lastRecord) return;
      openDrawer(ui,"查看全部手牌",el("p","","本手费用 "+price),
        el("p","","桌上筹码 "+money(before)+" · 扣费后剩余 "+money(before-feeChips)),
        group("actions",button("取消",()=>ui.drawer.close()),button("确认查看",()=>{
          ui.drawer.close();
          if (state===snapshot && screen==="table" && allowed(rec) && rec===lastRecord)
            void send("revealAll",{handId:rec.id});
        },"primary")));
    },"secondary battle-reveal-buy",short);
    buy.append(el("small","",price));
    return buy;
  }
  function actionText(a) {
    if (a.type === "raise") return "加到 "+money(a.raiseTo ?? a.streetBet);
    return (actionNames[a.type] || a.type) + (a.amount > 0 ? " "+money(a.amount) : "");
  }
  function log(history,names,botBases=[]) {
    const list = details("完整行动线（"+history.length+"）");
    const sources = new Map(botBases.map(({index,basis})=>[history[index],basis]));
    const labels = {solver:"受限求解",certain_showdown:"确定分池收益",estimated_showdown:"范围加权摊牌估算",heuristic:"规则启发式"};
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
          row.append(el("span","muted"," · "+[source+sizing,BattleReview.botReason(basis)].filter(Boolean).join(" · ")));
        }
        lines.append(row);
      }
      list.append(el("h3","battle-log-heading",label),lines);
    }
    return list;
  }
  function replayDetails(record,seatName) {
    const body=group("battle-replay");
    const panel=details("逐街回放",body);
    panel.dataset.testid="hand-replay";
    panel.addEventListener("toggle",()=>{
      if(!panel.open||body.hasChildNodes()) return;
      const replay=BattleReplay.project(record);
      const output=group("battle-replay-output");
      let current=0,useBB=false;
      const unit=button("以 BB 显示",()=>{
        useBB=!useBB;
        unit.setAttribute("aria-pressed",String(useBB));
        show();
      });
      unit.setAttribute("aria-pressed","false");
      const street=select("回放街道",replay.streets.map(({street},index)=>[index,streets[street]]),
        current,value=>{current=Number(value);show();});
      if(replay.streets.length<2) street.querySelector("select").disabled=true;
      body.append(group("battle-replay-controls",street,replay.bb?unit:el("p","muted","原记录未保存大盲，按筹码显示。")),output);
      const name=seat=>{
        const roles=replay.seats[seat]?.positions;
        return seatName(seat)+(roles?.length?" · "+roles.join(" / "):"");
      };
      const money=amount=>BattleReplay.format(amount,replay.bb,useBB);
      function show() {
        const view=replay.streets[current],items=el("ol","battle-replay-actions");
        for(const action of view.actions) {
          const {seat,type,invested,raiseTo,callCost,pot,remaining,index}=action;
          const node=el("li","");
          node.dataset.actionIndex=String(index);
          node.append(el("strong","",name(seat)+" · "+(actionNames[type]||type)+
            (raiseTo!==null?"至 "+money(raiseTo):"")),
            el("p","","本次投入 "+money(invested)+" · 跟注成本 "+money(callCost)),
            el("p","","行动后底池 "+money(pot)+" · 剩余 "+money(remaining)));
          items.append(node);
        }
        output.replaceChildren(el("h3","",streets[view.street]),
          view.board.length?cards(view.board):el("p","muted","未发公共牌"),
          ...(view.actions.length?[items]:[el("p","muted","本街没有记录到动作")]));
        const hero=replay.seats[0];
        if(hero?.hole)output.append(el("p","muted","你的底牌"),cards(hero.hole));
        if(current!==replay.streets.length-1) return;
        const result=replay.settlement;
        const settlement=group("battle-replay-settlement",el("h3","","结算"),
          el("p","","本手净额 "+money(result.net)));
        result.pots.forEach(({amount,awards},index)=>settlement.append(el("p","",
          (index?"边池 "+index:"主池")+" "+money(amount)+" · "+awards.map(a=>name(a.seat)+" 获池 "+money(a.amount)).join("、"))));
        for(const {seat,amount} of result.refunds) settlement.append(el("p","",name(seat)+" 收回未跟注筹码 "+money(amount)));
        for(const seat of replay.seats) {
          const balance=money(result.stacks?.[seat.seat]);
          const label=el("span","",name(seat.seat)+" · 结算后 "+balance);
          settlement.append(group("battle-replay-seat",label,seat.hole?cards(seat.hole):el("span","muted","底牌未公开")));
        }
        output.append(settlement);
      }
      show();
    });
    return panel;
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
      openDrawer(table,"总底池",el("p","","总底池 "+money(pot)+" · 桌面筹码图为汇总"),
        el("p","","已归集 "+money(collected)+" · 各座本街下注 "+money(pot-collected)),breakdown(collected));
      return;
    }
    openDrawer(table,name,el("p","","剩余筹码 "+money(stack)+" · 筹码汇总"),breakdown(stack),
      el("p","","本街下注 "+money(streetBet)),...(streetBet?[breakdown(streetBet)]:[]));
  }
  function setFast(value) {
    fast = value;
    try { localStorage.setItem("poker-battle-fast-motion",value?"on":"off"); } catch { /* session-only preference */ }
    if (fast) cancelMotion();
    paint();
  }
  function audioSettings() {
    const settings=audio.settings,controls=group("battle-audio-controls");
    for (const [key,label] of Object.entries({enabled:"声音总开关",effects:"动作音效",voice:"角色语音",captions:"台词字幕",
      master:"主音量",sfx:"音效音量",speech:"语音音量"})) {
      const field=el("input"),holder=el("label","",label);
      if (typeof settings[key]==="boolean") {
        field.type="checkbox";field.checked=settings[key];
      } else {
        field.type="range";field.min=0;field.max=100;field.value=Math.round(settings[key]*100);
      }
      field.oninput=()=>{
        audio.configure({[key]:field.type==="checkbox"?field.checked:field.valueAsNumber/100});
        if (!settings.enabled || !settings.captions) tableUI.caption.hidden=true;
      };
      holder.append(field);controls.append(holder);
    }
    controls.append(select("台词频率",[["key","关键事件"],["often","较频繁"]],settings.frequency,frequency=>audio.configure({frequency})));
    return details("音效与角色语音",controls,el("p","subtitle","仅使用设备本地中文语音。不可用时保留字幕和动作音效。"));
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
    const detail=[audioSettings()];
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
    const contextBar=group("battle-context-bar",tableView.parts.actor,tableView.parts.caption,tableView.parts.potDetails);
    const compactBoard=group("battle-compact-board");
    const footer=group("battle-table-footer",compactBoard,contextBar,actions.element,between,shortcuts);
    const lastAction=group("battle-last-action");
    const recordPanel=details("本手记录");
    recordPanel.classList.add("battle-record-panel");

    const resultPanel=group("battle-result");
    resultPanel.hidden=true;
    resultPanel.setAttribute("aria-live","polite");
    const drawer=el("dialog","battle-drawer");
    const drawerTitle=el("h2","battle-drawer-title"); drawerTitle.id="battle-drawer-title";
    drawer.setAttribute("aria-labelledby",drawerTitle.id);
    const drawerClose=button("关闭",()=>drawer.close(),"secondary battle-drawer-close");
    const drawerBody=group("battle-drawer-content");
    drawer.append(group("battle-drawer-header",drawerTitle,drawerClose),drawerBody);
    drawer.addEventListener("close",()=>{if (!drawer.open) drawerBody.replaceChildren();});
    const dock=group("battle-settlement-dock");
    dock.hidden=true;
    dock.setAttribute("role","group");
    dock.setAttribute("aria-label","结算操作");
    const caption=el("div","battle-audio-caption");
    caption.hidden=true;caption.setAttribute("role","status");
    owner.caption=caption;
    const shell=group("battle-table-shell",status,tableView.element,resultPanel,footer,lastAction,recordPanel,dock,drawer,caption);
    const observer=new ResizeObserver(()=>{
      shell.style.setProperty("--dock-height",footer.getBoundingClientRect().height+"px");
      shell.style.setProperty("--settlement-height",dock.getBoundingClientRect().height+"px");
    });
    observer.observe(footer);
    Object.assign(owner,{observer,dock,compactBoard,contextBar,recordPanel,resultPanel,lastAction});
    const motion=BattleMotion.create({root:shell,onFeedback:tableView.feedback,onChange(_active,frame){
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
    const displayedStreet=ui.frame?.street??h?.street;
    ui.meta.textContent=(practice?s.size+" 人 · ":"")+"盲注 "+room.sb+" / "+room.bb+" · "+modeName(s.mode)+(streets[displayedStreet]?" · "+streets[displayedStreet]:"");
    ui.tableView.update({session:s,view:h,record:rec,locked,frame:ui.frame});
    const isResult=Boolean(rec && !ui.motion.active && !practice);
    ui.shell.classList.toggle("is-settled",isResult);
    if (ui.dock.hidden===isResult) {
      ui.dock.hidden=!isResult;
      if (isResult) ui.observer.observe(ui.dock);
      else {
        ui.observer.unobserve(ui.dock);
        ui.shell.style.removeProperty("--settlement-height");
        ui.dock.replaceChildren();
      }
    }
    ui.resultPanel.hidden=!isResult;
    if (!isResult && ui.resultPanel.childElementCount) ui.resultPanel.replaceChildren();
    ui.contextBar.hidden=isResult;

    ui.recordPanel.hidden=isResult||!h;
    if(ui.recordHand!==h?.id){ui.recordHand=h?.id;ui.recordPanel.open=false;}
    const history=h?.history || [];
    const historyKey=h?.id+":"+history.length+":"+publicName(s,0);
    ui.lastAction.hidden=!history.length || isResult || Boolean(ui.frame);
    const latest=history.at(-1);
    if (latest) {
      const seat=publicName(s,latest.seat);
      const cost=h.actor===0 && h.legal.call ? "还需跟注 "+money(h.legal.callAmount) : "";
      ui.lastAction.replaceChildren(el("span","",seat+" "+actionText(latest)),el("strong","",cost));
    }
    if (ui.historyKey!==historyKey) {
      ui.compactBoard.replaceChildren(cards(h?.hole || []),cards(h?.board || [],5),
        el("span","","底池 "+money(h?.pot ?? 0)));
      const lines=el("ol","battle-record-list");
      for (const action of history) {
        const player=publicName(s,action.seat);
        lines.append(el("li","",streets[action.street]+" · "+player+" "+actionText(action)));
      }
      if (!history.length) lines.append(el("li","muted","等待发牌"));
      ui.recordPanel.replaceChildren(ui.recordPanel.firstElementChild,lines);
      ui.historyKey=historyKey;
      lines.scrollTop=lines.scrollHeight;
    }
    ui.actions.update({view:h,sessionId:s.id,accountVersion:ui.accountVersion,disabled:locked});
    const canSkip=!practice&&h&&!h.finished&&(h.players[0].folded||!h.players[0].stack)&&ui.skipHand!==h.id&&!fast;
    ui.shortcuts.hidden=!canSkip;
    return ui;
  }
  function table() {
    const s=state.session,room=roomFor(s.roomId),h=s.hand,live=h&&!h.finished;
    const rec=BattleSession.currentRecord(state,lastRecord)?lastRecord:null;
    const ui=displayTable(s,h,rec);
    const locked=busy||ui.motion.active;
    const key=JSON.stringify([state.version,!live,h?.id,rec?.id,s.stacks[0],state.wallet,state.bankruptcy,locked,publicName(s,0)]);
    if (ui.betweenKey===key) return;
    ui.betweenKey=key; ui.between.replaceChildren();
    if (live||ui.motion.active) return;
    const moves=[],extras=[];
    if (s.stacks[0]>0) {
      moves.push(button(s.number?"下一手":"开始发牌",()=>send("start"),"primary"));
    } else {
      const buy=BattleSession.buyIn(room.id,state.wallet);
      if (buy) moves.push(button("同桌重新买入 "+money(buy),()=>send("rebuy"),"primary"));
      else if (state.bankruptcy) moves.push(button("领取 "+BattleConfig.reliefGrant+" 筹码",()=>send("claim"),"primary"));
      else moves.push(button("退桌并返还筹码",()=>send("leave"),"primary"));
    }
    if (rec) {
      const topUp=Math.min(state.wallet,room.cap-s.stacks[0]);
      if (topUp>0 && s.stacks[0]>0) extras.push(button("补码 "+money(topUp),()=>send("topUp")));
      if (s.mode==="training") extras.push(revealControl(ui,rec));
      if (s.stacks[0]>0 || state.bankruptcy || BattleSession.buyIn(room.id,state.wallet))
        moves.push(button("退桌",()=>send("leave")));
      const result = BattleReview.settlement(rec,seat=>publicName(s,seat));
      ui.resultPanel.replaceChildren(el("h2","","本手结束"),settlementHeadline(result));
      if (rec.reveal) ui.resultPanel.append(details("已付费公开全部手牌",revealedCards(rec)));
      ui.dock.replaceChildren(group("battle-settlement-actions",...moves),group("battle-settlement-extras",...extras));
      if (allowed(rec)) {
        const focus=BattleReview.focus(rec)[0];
        const note=focus ? group("battle-key-action",el("strong","",streets[focus.street]+" · 你选择"+decisionCaption(rec.decisions[focus.index])),
          el("p","subtitle",focus.reason),el("small","muted",focus.basis)) : el("p","muted","本手没有需要你主动选择的行动。");
        const review=button("整手复盘",()=>openReview(rec));
        review.dataset.testid="battle-settlement";
        ui.between.append(group("battle-current-review",note,review));
      }
      ui.between.append(details("本手明细",settlementDetails(result)),log(rec.history,i=>publicName(s,i)));
    } else {
      if (h?.finished || s.number>0) {
        ui.between.append(el("p","battle-settlement-pending","本手已结束，尚未读取到结算记录。"),
          button("重新读取",async()=>{try {await loadLast();paint();} catch(e) {msg(e.message);}}));
        return;
      }
      ui.between.append(...moves);
    }
    for (const move of [...moves,...extras]) if (move.tagName==="BUTTON") move.disabled ||= locked;
  }
  function settlementHeadline(result) {
    const {net,outcome}=result;
    const amount = net === 0 ? "持平 · 本手净额 0 筹码" : "本手 "+(net>0?"+":"−")+money(Math.abs(net))+" 筹码";
    return group("battle-settlement-headline",el("strong","battle-settlement-net "+(net>0?"is-positive":net<0?"is-negative":""),amount),
      el("span","battle-settlement-outcome",outcome));
  }
  function settlementDetails(result) {
    const section = group("recap battle-recap-details",el("p","","本手净输赢 "+signed(result.net)+" 筹码"));
    const seatName = seat => publicName(screen==="teaching"?teaching:state.session,seat);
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
  function allowed(record) {
    return BattleSession.canReviewCurrentHand(state,record,busy || motionActive());
  }
  function openReview(rec) {
    if (!["table","teaching"].includes(screen) || !allowed(rec)) return;
    setScreen("review"); reviewRecord = rec; reviewFocus = BattleReview.focus(rec);
    selected = reviewFocus[0]?.index ?? 0;
    paint();
    const heading=root.querySelector("h1");
    heading.tabIndex=-1;
    heading.focus();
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
        el("p","muted",sourceCaption(decision)),
        el("p","muted",`此前已投入 ${money(view.players[view.seat].contribution ?? 0)} · 本次投入 ${money(actualInvested)} · 跟注价格 ${money(facedCallAmount)}`),
        el("p","",facts),el("p","muted",advice));
      const link=BattleRiver.link(view);
      if (link && document.documentElement.dataset.strategyAvailable!=="false") {
        const anchor=el("a","","在河牌策略页设置双方范围"); anchor.href=link; moment.append(anchor);
      }
    }
    function startEstimate() {
      if (screen!=="review" || reviewRecord!==r || !allowed(r)) return;
      const index=selected, view=r.decisions[index].view;
      const result=el("p","study-note estimate","正在抽样…");
      result.setAttribute("aria-live","polite");
      answer.replaceChildren(el("p","subtitle",streets[view.street]+" · 第 "+(index+1)+" 次决策"),result,
        el("p","subtitle","假设对手可用底牌等权，按当前跟注额固定各池，忽略后续下注。估计量为摊牌时的底池份额。"));
      analysis.start(r.id,index,view,({result:data,error})=>{
        if (!allowed(r) || !result.isConnected || !estimate.open || screen!=="review" || reviewRecord!==r || selected!==index) return;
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
  function sourceCaption(entry) {
    if(!entry.strategyVersion)return "旧记录未保存当时的策略来源。";
    const dataset=entry.datasetId?" · "+entry.datasetId+" / "+entry.datasetVersion:"";
    return "项目启发式 · "+entry.strategyVersion+dataset+"。Solver 尚无适用数据。";
  }
  function reviewPage() {
    const r=reviewRecord;
    const result=BattleReview.settlement(r,i=>publicName(state.session,i));
    const meta=roomFor(r.roomId).name+" · "+r.size+" 人桌 · "+modeName(r.mode)+" · 第 "+money(r.number)+" 手";
    const cardNotes=group("battle-review-cards",group("",el("small","muted","你的底牌"),cards(r.hole||[])),
      group("",el("small","muted","最终公共牌"),r.board?.length?cards(r.board):el("p","subtitle","未发公共牌")));
    root.append(title("整手复盘",meta),group("battle-review-result",settlementHeadline(result),cardNotes),
      el("p","muted",sourceCaption(r)));
    const detailPanel=group("battle-review-sections");
    detailPanel.append(replayDetails(r,i=>publicName(state.session,i)));
    if (r.reveal) detailPanel.append(details("全部手牌",revealedCards(r)));
    if (r.decisions.length) {
      const {decisions,estimate}=reviewEvidence(r);
      detailPanel.append(decisions,details("摊牌与资金详情",settlementDetails(result)),log(r.history,i=>publicName(state.session,i),r.botBases),estimate);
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
      detailPanel.append(details("摊牌与资金详情",settlementDetails(result)),log(r.history,i=>publicName(state.session,i),r.botBases));
    }
    root.append(group("actions battle-review-actions",button("从本手起点重打",()=>startTeaching(r),"primary"),
      button("返回牌桌",()=>{
        setScreen("table");paint();
        root.querySelector('[data-testid="battle-settlement"]')?.focus();
      })),detailPanel);
  }
  function rand() {return crypto.getRandomValues(new Uint32Array(1))[0];}
  function startTeaching(r) {
    if(screen!=="review" || !allowed(r) || reviewRecord!==r) return;
    const room=roomFor(r.roomId),profiles=BattleBots.roster(r.roomId,r.size,rand());
    setScreen("teaching");
    teaching={id:"practice-"+rand(),roomId:r.roomId,profiles,rng:rand(),stacks:r.startStacks,size:r.size,mode:r.mode,
      roster:profiles.map(p=>p&&({name:p.name,...(r.mode==="training"&&{role:p.roleName,tendency:p.tendency})})),
      hand:BattleEngine.startHand({stacks:r.startStacks.slice(),button:r.button,sb:room.sb,bb:room.bb,seed:rand(),handId:"practice-"+rand(),heroHole:r.hole})};
    paint();
  }
  function teachingAct(action) {
    if (!allowed(reviewRecord) || screen!=="teaching" || !teaching || teaching.hand.finished || teaching.hand.actor!==0) return;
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
    if (!h.finished&&h.actor!==0&&!document.hidden) timer=setTimeout(async()=>{
      const current=()=>allowed(reviewRecord)&&teaching===t&&t.hand===h&&!document.hidden;
      if(!current())return;
      const choice=await db.decide(BattleEngine.view(h,h.actor),t.profiles[h.actor],t.rng);
      if(!current())return;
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
    const bottom=editing && viewport && viewport.scale<=1.05 ? Math.max(0,innerHeight-height-viewport.offsetTop) : 0;
    tableUI.shell.style.setProperty("--keyboard-inset",bottom+"px");
  }
  function resized() {
    syncViewport();
    if (motionActive()) { cancelMotion(); paint(); }
  }
  lobbyNav.onclick=()=>{setScreen("lobby");paint();};
  function syncAvatar() {
    if (state && tableUI && !motionActive() && !busy) paint();
    const hero=root.querySelector(".battle-hero-seat img");
    const src=PokerProfile.avatarSrc(PokerProfile.readAvatar(),"../");
    if (hero && hero.getAttribute("src")!==src) hero.src=src;
  }
  window.addEventListener("storage",event=>{
    syncAvatar();
  });
  window.addEventListener("pageshow",syncAvatar);
  window.addEventListener("focus",()=>{syncAvatar();void refresh();});
  window.addEventListener("resize",resized);
  window.visualViewport?.addEventListener("resize",resized);
  window.visualViewport?.addEventListener("scroll",syncViewport);
  document.addEventListener("focusin",syncViewport);
  document.addEventListener("focusout",()=>requestAnimationFrame(syncViewport));
  window.addEventListener("pagehide",()=>{
    muteBackground();
    cancelMotion(); tableUI?.actions.cancel(); analysis.cancel(); clearTimeout(timer);
  });
  window.addEventListener("pageshow",event=>{
    if (event.persisted && state) {
      if (["review","teaching"].includes(screen)) setScreen("lobby");
      paint(); void refresh();
    }
  });
  document.addEventListener("visibilitychange",()=>{
    cancelMotion();
    if (document.hidden) { analysis.cancel();muteBackground(); }
    else if (state) { paint(); void refresh(); }
  });
  if(channel)channel.onmessage=refresh;
  async function applyEntryRoute() {
    if (!state || busy) return;
    const route=location.hash.slice(1);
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
