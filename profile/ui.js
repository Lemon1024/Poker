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

  let snapshots=null,analysisRevision=0;
  const date=new Intl.DateTimeFormat("zh-CN",{dateStyle:"medium",timeStyle:"short"});
  const paragraph=(value,muted=false)=>{
    const p=document.createElement("p");
    p.textContent=value;
    if(muted)p.className="product-subtle";
    return p;
  };
  function link(label,href,primary=false) {
    const a=document.createElement("a");
    a.className="product-button"+(primary?" product-button--primary":"");
    a.href=href;
    a.textContent=label;
    return a;
  }
  function value(label,number,id) {
    const b=document.createElement("strong");
    b.textContent=String(number);
    if(id)b.id=id;
    const p=paragraph(label+" ");
    p.append(b);
    return p;
  }
  function disclosure(label,...content) {
    const details=document.createElement("details");
    const summary=document.createElement("summary");
    summary.textContent=label;
    details.append(summary,...content);
    return details;
  }
  const teachingLabels={open:"无人开池",vsOpen:"面对开池",vsThreeBet:"面对再加注"};
  const utc=n=>n===null?"日期未知":date.format(n);
  const trainingAvailability=stats=>stats?.rangeVersion&&TrainingSession.spots.open.length>0;
  const unitName=g=>[Scenarios.families.find(f=>f.id===g.familyId)?.title||g.familyId,
    {preflop:"翻前",flop:"翻牌",turn:"转牌",river:"河牌"}[g.street],g.heroView].filter(Boolean).join(" · ");
  const groupLabel=g=>g.label||({solver:"Solver 数据",public_example:"公开案例",heuristic:"项目启发式"}[g.sourceKind]||
    {solver:"Solver 数据",public_reference:"公开案例",heuristic:"项目启发式"}[g.sourceType]||"来源未知");
  const unavailable=()=>paragraph("暂时无法读取本机记录。",true);

  function paintTeaching(stats) {
    const container=el("analysis-teaching");
    if(!stats){container.replaceChildren(unavailable());return;}
    container.replaceChildren(value("首次作答",stats.first,"analysis-teaching-first"),
      paragraph("当前范围 "+(stats.rangeVersion||"版本未知")+" · 待复练 "+stats.due+" 题",true),
      paragraph("首选、备选和不建议是翻前教学档位。",true));
    if(!stats.first)container.append(paragraph("所选时间内暂无首次作答。",true));
    for(const group of stats.groups){
      container.append(disclosure("范围 "+(group.rangeVersion||"未知")+(group.legacy?" · 旧记录":"")+
        " · "+group.first+" 个首答",
        paragraph("首选 "+group.high+" · 备选 "+group.low+" · 不建议 "+group.avoid),
        ...group.breakdown.map(item=>paragraph([
          item.hero,item.opponent?"对 "+item.opponent:null,teachingLabels[item.mode]||item.mode,item.handGroup,
          item.first+" 题","首选 "+item.high+" · 备选 "+item.low+" · 不建议 "+item.avoid
        ].filter(Boolean).join(" · "),true))));
    }
    if(trainingAvailability(stats)){
      container.append(link("进入翻前教学","../training/index.html"));
      if(stats.due)container.append(link("翻前错题本","../training/index.html#review"));
    }
  }
  function knownModel(g) {
    if(g.legacy)return false;
    if(g.sourceKind==="public_example")
      return g.datasetId===StrategyCatalog.datasets.public.datasetId&&
        g.datasetVersion===StrategyCatalog.datasets.public.datasetVersion&&g.resultId==="academy-"+g.datasetVersion;
    const dataset=StrategyCatalog.datasets.sc1,model=StrategyCatalog.models[g.resultId];
    return g.datasetId===dataset.datasetId&&g.datasetVersion===dataset.datasetVersion&&
      model?.modelHash===g.modelHash&&ScenarioProvider.coverage.some(c=>c.file&&c.familyId===g.familyId&&
        c.street===g.street&&c.heroView===g.heroView&&c.resultIds.includes(g.resultId));
  }
  function paintScenario(mode,stats) {
    const container=el("analysis-"+mode),action=mode==="action";
    if(!stats){container.replaceChildren(unavailable());return;}
    container.replaceChildren(value("首次作答",stats.first,"analysis-"+mode+"-first"),
      paragraph((action?"可评分 "+stats.gradable+" 题 · ":"")+"待复练 "+stats.due+" 题",true));
    if(!stats.first)container.append(paragraph("所选时间内暂无首次作答。",true));
    for(const group of stats.groups){
      const sampleText={insufficient:"样本不足",preliminary:"初步观察",enough:"同一单元样本充足"}[group.sample];
      const provenance=[groupLabel(group),group.datasetId,group.datasetVersion,group.gradingVersion,
        group.legacy?"旧记录 · 来源、时间或版本不完整":null].filter(Boolean).join(" · ");
      const table=group.originTableSize===null?(group.legacy?"桌型未知":"自定义双人"):(group.originTableSize+" 人桌");
      const summary=disclosure([unitName(group),table,group.first+" 个首答",sampleText].filter(Boolean).join(" · "),
        paragraph(provenance),
        paragraph("模型 "+(group.modelHash||"未知")+" · 结果 "+(group.resultId||"未知"),true),
        paragraph("最近练习 "+utc(group.lastTime),true));
      if(action){
        summary.append(paragraph("可评分 "+group.gradable+" · 策略内 "+group.accepted+" · 接近等价 "+group.equivalent+
          " · 可确认损失 "+group.loss+" · 仅供参考 "+group.reference));
        if(group.unclassified)summary.append(paragraph("原记录评分状态未知 "+group.unclassified,true));
        summary.append(paragraph("平均 EV 损失 "+(group.averageLossBB===null||group.sample==="insufficient"?
          "—":group.averageLossBB.toFixed(3)+" BB"),true));
      }else{
        summary.append(paragraph("有效评分样本 "+group.samples+" · 精度内匹配 "+group.matched+
          " · 平均频率接近度 "+(group.averageSimilarity===null||group.sample==="insufficient"?
            "—":group.averageSimilarity.toFixed(2)+"%")));
      }
      if(!knownModel(group))summary.append(paragraph("原记录保留，当前模型不可用。",true));
      container.append(summary);
    }
  }
  async function paintNext(result,revision) {
    const next=el("analysis-next");
    const candidates=(result.action?.groups??[]).filter(g=>g.sample==="enough"&&g.gradable>=30&&g.loss>0)
      .sort((a,b)=>b.loss/b.gradable-a.loss/a.gradable);
    next.replaceChildren(paragraph(candidates.length?"正在检查本机可用题包…":
      result.teaching||result.action?"继续积累同类首次作答。":"恢复读取后可查看练习建议。",true));
    for(const g of candidates){
      if(!knownModel(g)||g.sourceKind!=="local_equilibrium")continue;
      const questions=await ScenarioProvider.listQuestions(g).catch(()=>null);
      if(revision!==analysisRevision)return;
      const q=questions?.find(q=>q.modelHash===g.modelHash&&q.resultId===g.resultId&&q.groupingVersion===g.groupingVersion);
      if(!q)continue;
      const unit=[g.familyId,g.heroView,g.street].join("/");
      next.replaceChildren(paragraph(unitName(g)+" · "+g.gradable+" 道同条件可评分首答中有 "+g.loss+" 道可确认损失。"),
        link("练习这个单元","../training/scenario.html#unit="+unit,true));
      return;
    }
    if(revision===analysisRevision&&candidates.length)next.replaceChildren(paragraph("原记录保留，当前模型不可用。",true));
  }
  function paintAnalytics() {
    if(!snapshots)return;
    const revision=++analysisRevision;
    const result=TrainingAnalytics.analyze(...snapshots,{period:el("analysis-period").value});
    el("analysis-last").textContent=result.lastTime===null?
      (result.teaching||result.action?"暂无带有效日期的练习。":"暂时无法读取练习时间。"):
      "最近练习 "+utc(result.lastTime);
    paintTeaching(result.teaching);
    paintScenario("action",result.action);
    paintScenario("frequency",result.frequency);
    void paintNext(result,revision);
  }
  el("analysis-period").onchange=paintAnalytics;
  watchPractice((teaching, scenario) => {
    snapshots=[teaching,scenario];
    paintAnalytics();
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
