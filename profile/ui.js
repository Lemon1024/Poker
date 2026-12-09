(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const money = new Intl.NumberFormat("zh-CN").format;
  const signed = new Intl.NumberFormat("zh-CN", {signDisplay: "exceptZero"}).format;
  const bb100 = new Intl.NumberFormat("zh-CN", {signDisplay: "exceptZero", maximumFractionDigits: 2}).format;
  const nameInput = el("profile-input");
  const saveStatus = el("profile-save-status");
  const accountStatus = el("profile-account-status");
  let reading = false, dirty = false;

  const picker = el("avatar-dialog"), trigger = el("profile-avatar-edit");
  const options = el("avatar-options"), status = el("avatar-status");
  let choice;
  function selectAvatar(id) {
    choice=id;
    status.textContent="";
    for (const item of options.children) item.setAttribute("aria-pressed",String(item.dataset.avatar===id));
  }
  for (const [id,label] of Object.entries(PokerProfile.avatars)) {
    const item=document.createElement("button"), img=new Image(56,56);
    item.dataset.avatar=id;
    img.alt="";
    item.append(img,label);
    img.onerror=()=>{item.disabled=true;img.hidden=true;item.title="头像加载失败";};
    img.src=PokerProfile.avatarSrc(id,"../");
    item.onclick=()=>selectAvatar(id);
    options.append(item);
  }
  trigger.onclick=()=>{
    selectAvatar(PokerProfile.readAvatar());
    picker.showModal();
    options.querySelector('[aria-pressed="true"]').focus();
  };
  el("avatar-default").onclick=()=>selectAvatar("hero");
  el("avatar-cancel").onclick=()=>picker.close();
  picker.onclose=()=>trigger.focus({preventScroll:true});
  el("avatar-save").onclick=()=>{
    try {
      PokerProfile.saveAvatar(choice);
      PokerProfile.showAvatar(el("profile-avatar"),"../",choice);
      picker.close();
      saveStatus.textContent="头像已保存。";
    } catch(error) { status.textContent=error.message; }
  };
  function refreshName() {
    PokerProfile.showAvatar(el("profile-avatar"),"../");
    const {name, available} = PokerProfile.read();
    el("profile-name").textContent = name;
    if (!dirty && document.activeElement !== nameInput) nameInput.value = name;
    if (!available) saveStatus.textContent = "暂时无法读取用户名，可重新输入并保存。";
  }

  function paintAccount(account) {
    el("account-retry").hidden = !!account;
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
    play.href = session ? "../battle/index.html#table" : "../battle/index.html#lobby";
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

  watchPractice((teaching, scenario) => {
    el("profile-count").textContent = teaching && scenario ? teaching.events.length + scenario.events.length : "—";
    el("profile-stars").textContent = scenario ? ScenarioState.reviewEntries(scenario, true).length : "—";
    el("profile-due").textContent = scenario ? ScenarioState.reviewEntries(scenario).length : "—";
  });
  el("account-retry").onclick = refreshAccount;
  const edit = el("profile-edit");
  function setEditing(open) {
    el("profile-editor").hidden = !open;
    edit.setAttribute("aria-expanded", String(open));
    edit.textContent = open ? "收起" : "编辑";
    (open ? nameInput : edit).focus();
  }
  edit.onclick = () => setEditing(el("profile-editor").hidden);
  nameInput.oninput = () => {
    dirty = true;
    nameInput.removeAttribute("aria-invalid");
    saveStatus.textContent = "";
  };
  nameInput.onkeydown = event => {
    if (event.key === "Escape" && !event.isComposing) setEditing(false);
  };
  el("profile-form").addEventListener("submit", event => {
    event.preventDefault();
    try {
      const name = PokerProfile.save(nameInput.value);
      dirty = false;
      setEditing(false);
      nameInput.value = name;
      el("profile-name").textContent = name;
      saveStatus.textContent = "已保存用户名。";
    } catch (error) {
      dirty = true;
      nameInput.setAttribute("aria-invalid", "true");
      saveStatus.textContent = error.message;
      nameInput.focus();
    }
  });
  const activate = () => { refreshName(); void refreshAccount(); };
  if (typeof BroadcastChannel === "function") {
    const channel = new BroadcastChannel("poker-battle-v1");
    channel.onmessage = () => void refreshAccount();
  }
  window.addEventListener("pageshow", activate);
  window.addEventListener("focus", activate);
  window.addEventListener("storage", event => {
    if (!event.key || event.key === PokerProfile.key || event.key === PokerProfile.avatarKey) refreshName();
  });
  activate();
})();
