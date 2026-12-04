(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const money = new Intl.NumberFormat("zh-CN").format;
  const signed = new Intl.NumberFormat("zh-CN", {signDisplay: "exceptZero"}).format;
  const bb100 = new Intl.NumberFormat("zh-CN", {signDisplay: "exceptZero", maximumFractionDigits: 2}).format;
  const nameInput = el("profile-input");
  const saveStatus = el("profile-save-status");
  const accountStatus = el("profile-account-status");
  let reading = false;

  function refreshName() {
    const {name, available} = PokerProfile.read();
    el("profile-name").textContent = name;
    if (document.activeElement !== nameInput) nameInput.value = name;
    if (!available) saveStatus.textContent = "暂时无法读取用户名，可重新输入并保存。";
  }

  function paintAccount(account) {
    const session = account?.session;
    const live = session?.hand && !session.hand.finished;
    el("profile-wallet").textContent = account ? money(account.wallet) : "—";
    el("profile-stack").textContent = account ? money(session?.stacks[0] ?? 0) : "—";
    el("profile-invested-group").hidden = !live;
    el("profile-invested").textContent = live ? money(session.hand.players[0].contribution) : "—";
    el("profile-hands").textContent = account ? money(account.hands) : "—";
    el("profile-net").textContent = account ? signed(account.net) : "—";
    el("profile-bb100").textContent = account?.hands
      ? bb100(100 * account.stats.reduce((total, group) => total + group.bbNet, 0) / account.hands) : "—";
    const play = el("profile-play");
    play.href = session ? "../battle/index.html#table" : "../index.html#play";
    play.textContent = session ? "继续对局" : "前往实战";
  }

  async function refreshAccount() {
    if (reading) return;
    reading = true;
    let db;
    try {
      db = await BattleStore.open();
      paintAccount(await db.read());
      accountStatus.textContent = "";
    } catch (error) {
      paintAccount(null);
      accountStatus.textContent = "读取账户失败。重新打开页面可重试。" + error.message;
    } finally {
      reading = false;
      db?.close();
    }
  }

  el("profile-form").addEventListener("submit", event => {
    event.preventDefault();
    try {
      const name = PokerProfile.save(nameInput.value);
      nameInput.value = name;
      el("profile-name").textContent = name;
      saveStatus.textContent = "已保存用户名。";
    } catch (error) { saveStatus.textContent = error.message; }
  });
  const activate = () => { refreshName(); void refreshAccount(); };
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel("poker-battle-v1");
    channel.onmessage = () => void refreshAccount();
  }
  window.addEventListener("pageshow", activate);
  window.addEventListener("focus", activate);
  window.addEventListener("storage", event => {
    if (event.key === PokerProfile.key) refreshName();
  });
  activate();
})();
