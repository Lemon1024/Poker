(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const battleEntry = BattleV22Enabled ? "battle/index.html?aiQuality=v22" : "battle/index.html";
  if (BattleV22Enabled) for (const link of document.querySelectorAll('a[href^="battle/index.html#"]'))
    link.href = battleEntry + link.hash;
  const money = new Intl.NumberFormat("zh-CN").format;
  const form = el("home-setup");
  const status = el("home-status");
  const preferenceKey = "river-notes.battle.home-preferences.v1";
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("poker-battle-v1") : null;
  const roomFor = id => BattleConfig.rooms.find(room => room.id === id);
  const modeLabel = mode => mode === "training" ? "训练模式" : "挑战模式";
  let state, busy = false, reading = false;

  for (const room of BattleConfig.rooms) {
    const label = document.createElement("label");
    label.className = "home-room";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "roomId";
    radio.value = room.id;
    const row = document.createElement("span");
    row.className = "home-room-content";
    for (const [tag, value] of [
      ["strong", room.name], ["span", room.sb + "/" + room.bb], ["span", money(room.buyIn)]
    ]) {
      const cell = document.createElement(tag);
      cell.textContent = value;
      row.append(cell);
    }
    label.append(radio, row);
    el("home-rooms").append(label);
  }
  form.elements.roomId.value = "1";
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    if (saved && [6, 9].includes(saved.size) && ["training", "challenge"].includes(saved.mode) && roomFor(saved.roomId)) {
      for (const key of ["size", "mode", "roomId"]) form.elements[key].value = String(saved[key]);
    }
  } catch { /* The default choices remain available when preference storage is unavailable. */ }

  function choices() {
    return {size: Number(form.elements.size.value), mode: form.elements.mode.value, roomId: Number(form.elements.roomId.value)};
  }

  function render() {
    const session = state?.session;
    el("home-wallet").textContent = state ? money(state.wallet) : "—";
    el("home-retry").hidden = !!state;
    el("play").hidden = !!session || !state;
    el("home-session").hidden = !session;
    el("home-relief").hidden = !state?.bankruptcy;
    el("home-claim").disabled = busy;
    form.hidden = !state || Boolean(session) || Boolean(state.bankruptcy);
    if (session) {
      el("home-session-title").textContent = roomFor(session.roomId).name + " · " + session.size + " 人桌";
      const turn = session.hand && !session.hand.finished && session.hand.actor === 0 ? " · 轮到你行动" : "";
      el("home-session-detail").textContent = modeLabel(session.mode) + " · 桌上 " + money(session.stacks[0]) + " 筹码" + turn;
    }
    if (form.hidden) return;
    const {roomId, mode} = choices();
    const buy = BattleSession.buyIn(roomId, state.wallet);
    const short = buy > 0 && buy < roomFor(roomId).buyIn;
    const start = el("home-start");
    start.disabled = busy || !buy;
    start.textContent = short ? "剩余筹码入场" : "开始对战";
    el("home-buyin").textContent = buy ? "本次带入 " + money(buy) : "此场需要 " + money(roomFor(roomId).buyIn) + " 筹码";
    el("home-after").textContent = buy ? "入场后钱包 " + money(state.wallet - buy) : "钱包余额不足";
    el("home-mode").textContent = mode === "training" ? "公开对手风格，手后复盘" : "隐藏对手风格，仅显示结算";
  }

  function refreshLocal() {
    PokerProfile.showAvatar(el("home-avatar"));
    el("home-name").textContent = PokerProfile.read().name;
  }

  async function refresh() {
    if (busy || reading) return;
    reading = true;
    let db;
    try {
      db = await BattleStore.open();
      state = await db.read();
      status.textContent = "";
    } catch (error) {
      state = null;
      status.textContent = "读取账户失败。重新打开页面可重试。" + error.message;
    } finally {
      db?.close();
      reading = false;
      render();
    }
  }

  async function execute(type, payload) {
    if (busy || !state || (type === "enter" && (state.session || !BattleSession.buyIn(payload.roomId, state.wallet)))
        || (type === "claim" && !state.bankruptcy)) return;
    busy = true;
    const command = BattleSession.command(state, type, payload);
    status.textContent = "";
    render();
    let db;
    try {
      db = await BattleStore.open();
      state = await db.execute(command);
      channel?.postMessage(state.version);
      if (type === "enter") {
        location.assign(battleEntry+"#table");
        return;
      }
    } catch (error) {
      try { state = db ? await db.read() : null; }
      catch { state = null; }
      status.textContent = error.code === "STALE" ? "另一窗口已更新账户。请确认最新状态后再操作。" : error.message;
    } finally {
      db?.close();
      busy = false;
      render();
    }
  }

  form.addEventListener("change", () => {
    try { localStorage.setItem(preferenceKey, JSON.stringify(choices())); }
    catch { /* Storage failure does not affect the current selection. */ }
    render();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    void execute("enter", choices());
  });
  el("home-claim").addEventListener("click", () => void execute("claim"));
  el("home-retry").onclick = refresh;
  const showQuickStart = () => { if (location.hash === "#play") el("play").open = true; };
  window.addEventListener("hashchange", showQuickStart);
  showQuickStart();

  watchPractice((teaching, scenario) => {
    const today = new Date().toDateString();
    el("home-today").textContent = teaching && scenario
      ? [...teaching.events, ...scenario.events].filter(e => e.time != null && new Date(e.time).toDateString() === today).length
      : "—";
    const rounds = [];
    if (TrainingSession.ongoing(teaching?.round)) {
      const r = teaching.round;
      rounds.push({round:r, label:"翻前教学 · " + r.questions[r.index].hero, href:"training/index.html#play"});
    }
    if (scenario && ScenarioState.ongoing(scenario)) {
      const r = scenario.round, q = r.questions[r.index];
      const street = {preflop:"翻前", flop:"翻牌", turn:"转牌", river:"河牌"}[q.street];
      const family = Scenarios.families.find(f => f.id === q.familyId);
      const label = [family?.title || q.familyId, q.heroSeat, street].filter(Boolean).join(" · ");
      rounds.push({round:r, label, href:"training/scenario.html#play"});
    }
    const [current, other] = rounds.sort((a,b) => (b.round.started || 0) - (a.round.started || 0));
    const start = el("start-training");
    start.textContent = current ? "继续练习" : teaching && scenario ? "开始场景练习" : "查看练习大厅";
    start.href = current?.href || "training/index.html";
    el("home-round").hidden = !current;
    el("other-round").hidden = !other;
    if (current) {
      const {answers, questions} = current.round;
      el("home-progress").max = questions.length;
      el("home-progress").value = answers.length;
      el("home-context").textContent = current.label + " · 已答 " + answers.length + " / " + questions.length;
    }
    if (other) {
      el("other-round").href = other.href;
      el("other-round").textContent = "继续另一轮 · " + other.label;
    }
  });
  const activate = () => { refreshLocal(); void refresh(); };
  if (channel) channel.onmessage = () => void refresh();
  window.addEventListener("pageshow", activate);
  window.addEventListener("focus", activate);
  window.addEventListener("storage", refreshLocal);
  activate();
})();
