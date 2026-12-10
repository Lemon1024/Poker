(() => {
  "use strict";
  const session = TrainingSession, advice = PreflopAdvice;
  const moveName = move => move==="call" ? "跟注" : move==="fold" ? "弃牌" : "加注";
  const situation = spot => spot.mode==="open" ? spot.hero+" 前面全弃，轮到你开池或弃牌（教学模型省略平跟）" :
    advice.describeSpot(spot).replace("加到 ","已加注至 ");
  const $ = id => document.getElementById("training-"+id);
  const modeNames = {open:"无人开池",vsOpen:"面对开池",vsThreeBet:"开池后遇到 3-bet"};
  const verdict = {high:"首选动作",low:"备选动作",avoid:"不建议这样行动"};
  const spotKey = q => [q.mode,q.hero,q.opponent || ""].join("/");
  function storedValue() {
    try {return localStorage.getItem(session.key);} catch {return undefined;}
  }
  let state = session.read();
  let stored = storedValue();
  let pending, busy=false;
  let filter="";
  let mapPhase="open";
  let setup={mode:"open",hero:"BTN"};

  function selectView(view) {
    for (const name of ["hub","map","setup","question","summary","review","switch","history"]) $(name).hidden = name !== view;
    $("count").textContent = session.isUnavailable(state)?"—":String(session.reviewQueue(state).length);
    document.body.dataset.trainingView=view;
  }
  function refresh() {
    const latest = storedValue();
    if (latest === undefined || latest === stored) return false;
    state = session.read();
    stored = storedValue();
    pending = null;
    if (location.hash === "#history") displayHistory();
    else if (location.hash === "#review") displayReview();
    else if (location.hash === "#map") displayMap();
    else if (location.hash === "#setup") displaySetup();
    else if (!location.hash || location.hash === "#lobby") displayHub();
    else if (session.ongoing(state.round)) {markRoute("play");displayQuestion();}
    else if (state.round) {markRoute("summary");displaySummary();}
    else displayHub();
    return true;
  }
  function commit(edit,paint) {
    if (busy) return;
    const expected = stored, shown = state;
    function apply() {
      // A pending tap in an older tab must not answer its replacement round.
      if (refresh() || stored !== expected || state !== shown || !edit()) return;
      const saved = session.write(state);
      if (saved) stored = JSON.stringify(state);
      $("storage-note").hidden = saved;
      paint();
    }
    if (!navigator.locks) {apply();return;}
    busy=true;
    let entered=false;
    navigator.locks.request(session.key,()=>{entered=true;apply();}).catch(error=>{
      if (!entered) apply();
      else console.error(error);
    }).finally(()=>{busy=false;});
  }
  function markRoute(route) {
    // The hash makes returning from the chart restore the same answered hand.
    history.replaceState(null,"","#"+route);
  }
  function spotName(q) { return q.hero+" · "+modeNames[q.mode]+(q.opponent?" · 对手 "+q.opponent:""); }
  function spotParams(q) {
    const params = new URLSearchParams({mode:q.mode,hero:q.hero});
    if (q.opponent) params.set("opponent",q.opponent);
    return params;
  }
  function element(tag,className,text) {
    const node=document.createElement(tag);
    if (className) node.className=className;
    if (text !== undefined) node.textContent=text;
    return node;
  }
  let hubRequest=0;
  async function displayHub() {
    const request=++hubRequest;
    selectView("hub");
    $("more").open=false;
    $("resume-panel").hidden=$("quick-start").hidden=$("read-error").hidden=true;
    const unavailable=session.isUnavailable(state);
    if(unavailable){
      $("storage-note").hidden=false;
      $("storage-note").textContent="翻前教学存档暂不可读，原记录已保留。请重新打开页面后重试。";
    }
    const data=unavailable?null:TrainingMap.progress(state);
    $("total-answers").textContent=data?data.answers.toLocaleString("zh-CN"):"—";
    $("mastered-count").textContent=data?data.mastered+" / "+data.total:"—";
    $("hub-weak").disabled=unavailable||!session.reviewQueue(state).some(session.validQuestion);
    $("hub-weak").textContent=unavailable?"弱项训练（记录暂不可读）":$("hub-weak").disabled?"弱项训练（暂无到期错题）":"弱项训练";
    const rounds=[];
    const lastUpdate=(round,events)=>events.reduce((latest,e)=>e.roundId===round.id&&Number.isFinite(e.time)?
      Math.max(latest,e.time):latest,round.started||0);
    if (!unavailable && session.ongoing(state.round)) {
      const r=state.round;
      const label={mixed:"混合快练",fixed:spotName(r.questions[0]),weak:"弱项训练",review:"错题复练"}[r.type];
      rounds.push({r,label:"翻前教学 · "+label,href:"#play",updated:lastUpdate(r,state.events)});
    }
    let saved;
    try {saved=await ScenarioState.read();} catch {saved=null;}
    if(request!==hubRequest || $("hub").hidden)return;
    $("read-error").hidden=!!saved;
    if(saved && ScenarioState.ongoing(saved)){
      const r=saved.round,q=r.questions[r.index];
      const title=Scenarios.families.find(f=>f.id===q?.familyId)?.title;
      if(q && title && r.answers && ["action","frequency"].includes(r.mode)){
        const street={flop:"翻牌",turn:"转牌",river:"河牌",preflop:"翻前"}[q.street];
        rounds.push({r,label:[r.mode==="frequency"?"场景频率题":"场景动作题",title,q.heroSeat,street].filter(Boolean).join(" · "),href:"scenario.html#play",updated:lastUpdate(r,saved.events)});
      }
    }
    const [latest,other]=rounds.sort((a,b)=>b.updated-a.updated);
    const quick=$("quick-start");
    (latest?$("more").querySelector(".hub-tools"):$("launch")).append(quick);
    quick.classList.toggle("t-primary",!latest);
    quick.hidden=false;
    quick.disabled=unavailable||!session.canStartMixed();
    quick.textContent=unavailable?"快速练习（教学记录暂不可读）":quick.disabled?"快速练习（可用题目不足）":"开始快速练习 · 10 题";
    if(!latest)return;
    const {r,label,href}=latest, count=r.questions.length;
    $("resume-info").textContent=label+" · 已答 "+r.answers.length+" / "+count+
      (latest.updated?" · "+new Date(latest.updated).toLocaleString("zh-CN"):"");
    $("resume-progress").max=count;
    $("resume-progress").value=r.answers.length;
    $("resume").href=href;
    $("other").hidden=!other;
    if(other){
      $("other").href=other.href;
      $("other").textContent="继续另一轮 · "+other.label+" · "+other.r.answers.length+" / "+other.r.questions.length;
    }
    $("resume-panel").hidden=false;
  }
  $("retry").onclick=displayHub;
  function displayMap() {
    selectView("map");
    const data=TrainingMap.progress(state);
    $("map-total").textContent="已练 "+data.attempted+" / "+data.total+" 场景";
    $("map-phases").replaceChildren(...TrainingMap.phases.map(phase=>{
      const tab=element("button","training-phase-tab");tab.type="button";
      tab.id="training-map-tab-"+phase.id;
      tab.setAttribute("role","tab");
      tab.setAttribute("aria-selected",String(mapPhase===phase.id));
      tab.tabIndex=mapPhase===phase.id?0:-1;
      tab.setAttribute("aria-controls","training-map-nodes");
      const rows=[...data.entries.values()].filter(entry=>entry.node.mode===phase.id);
      const info=element("span","training-phase-tab-copy");
      info.append(element("strong","",phase.name),element("small","",rows.filter(entry=>entry.mastered).length+" / "+rows.length+" 掌握"));
      tab.append(element("span","training-phase-tab-number",phase.number),info);
      tab.onclick=()=>{mapPhase=phase.id;displayMap();document.getElementById(tab.id).focus({preventScroll:true});};
      tab.onkeydown=event=>{
        if (!["ArrowRight","ArrowLeft","Home","End"].includes(event.key)) return;
        event.preventDefault();
        const index=TrainingMap.phases.findIndex(item=>item.id===phase.id);
        const next=event.key==="Home"?0:event.key==="End"?2:(index+(event.key==="ArrowRight"?1:2))%3;
        mapPhase=TrainingMap.phases[next].id;displayMap();document.getElementById("training-map-tab-"+mapPhase).focus();
      };
      return tab;
    }));
    const phase=TrainingMap.phases.find(item=>item.id===mapPhase);
    $("map-chapter-number").textContent=phase.number;
    $("map-chapter-title").textContent=phase.caption;
    $("map-chapter-description").textContent=phase.description;
    $("map-nodes").setAttribute("aria-labelledby","training-map-tab-"+mapPhase);
    $("map-nodes").replaceChildren(...TrainingMap.nodes.filter(node=>node.mode===mapPhase).map((node,index)=>{
      const stats=data.entries.get(node.id), button=element("button","training-map-node");
      button.type="button";button.dataset.trainingNode=node.id;
      button.dataset.attempts=String(stats.attempts);button.dataset.rounds=String(stats.completedRounds);
      button.dataset.mastery=String(stats.mastered);button.dataset.started=String(stats.attempts>0);
      const orbit=element("span","training-node-orbit");orbit.style.setProperty("--node-percent",stats.progress+"%");
      orbit.setAttribute("aria-hidden","true");orbit.append(element("span","",stats.mastered?"✓":String(index+1).padStart(2,"0")));
      const copy=element("span","training-node-copy");
      copy.append(element("strong","",node.title),element("span","training-node-detail","已练 "+stats.attempts+" 手 · 完成 "+stats.completedRounds+" 轮"),
        element("span","training-node-recent",stats.recentCount?"最近 "+stats.recentCount+" 手可接受 "+stats.recentAccepted+" / "+stats.recentCount:"一轮 10 手 · 点击开始练习"));
      const status=stats.mastered?"已掌握":stats.completedRounds?"已完成 "+stats.completedRounds+" 轮":stats.attempts?"练习中":"开始练习";
      button.append(orbit,copy,element("span","training-node-status",status),element("span","training-node-arrow","→"));
      button.setAttribute("aria-label",node.title+"，"+status+"，已练 "+stats.attempts+" 手，点击练习");
      button.onclick=()=>requestRound("fixed",session.spots[node.mode].find(spot=>session.sameSpot(spot,node)));
      return button;
    }));
  }
  function displaySetup() {
    selectView("setup");
    const list=session.spots[setup.mode];
    const heroes=[...new Set(list.map(spot=>spot.hero))];
    if (!heroes.includes(setup.hero)) setup.hero=heroes[0];
    const opponents=list.filter(spot=>spot.hero===setup.hero).map(spot=>spot.opponent).filter(Boolean);
    if (!opponents.includes(setup.opponent)) setup.opponent=opponents[0];
    $("setup-mode").value=setup.mode;
    $("setup-hero").replaceChildren(...heroes.map(hero=>new Option(hero,hero)));$("setup-hero").value=setup.hero;
    $("setup-opponent-field").hidden=!opponents.length;
    $("setup-opponent").replaceChildren(...opponents.map(opponent=>new Option(opponent,opponent)));
    if (setup.opponent) $("setup-opponent").value=setup.opponent;
    const spec=list.find(spot=>session.sameSpot(spot,setup));
    $("setup-start").disabled=!spec;
    if (!spec) return;
    const spot=session.getSpot(spec),heroIndex=PreflopRanges.positions.indexOf(spec.hero);
    $("setup-description").textContent=situation(spot);
    $("setup-actions").textContent="练习选择："+spot.actions.map(moveName).join(" / ");
    $("setup-chart").href="../preflop/index.html#"+spotParams(spec).toString();
    $("setup-seats").replaceChildren(...PreflopRanges.positions.map((position,index)=>{
      const seat=element("li","");seat.dataset.seat=String((index-heroIndex+6)%6);
      const mine=position===spec.hero,opponent=position===spec.opponent;
      seat.dataset.role=mine?"hero":opponent?"opponent":"other";
      seat.append(element("b","",position),element("small","",mine?"我":opponent?(spec.mode==="vsOpen"?"开池":"3-bet"):""));
      return seat;
    }));
  }
  function displayQuestion(focus=false) {
    const r = state.round, q = r.questions[r.index], spot = session.getSpot(q);
    const answered = r.answers.length > r.index;
    const chosen = r.answers[r.index];
    selectView("question");
    Object.assign($("question").dataset,{mode:q.mode,hero:q.hero,opponent:q.opponent || "",hand:q.hand});
    $("title").textContent = {mixed:"翻前混合训练",fixed:"局面专项训练",weak:"弱项训练",review:"错题复练"}[r.type];
    $("progress").textContent = "第 "+(r.index+1)+" / "+r.questions.length+" 手";
    $("meter").max = r.questions.length;
    $("meter").value = r.index+1;
    const heroIndex = PreflopRanges.positions.indexOf(q.hero);
    $("seats").replaceChildren(...PreflopRanges.positions.map((position,index)=>{
      const seat = document.createElement("li");
      seat.dataset.seat = (index-heroIndex+6)%6;
      const isHero = position === q.hero, isOpponent = position === q.opponent;
      const tag = document.createElement("small");
      const role = isHero ? "我" : isOpponent ? (q.mode === "vsOpen" ? "开池" : "3-bet") :
        q.mode === "vsThreeBet" || index < heroIndex ? "已弃" : "待行动";
      tag.textContent = role;
      seat.dataset.role = isHero ? "hero" : isOpponent ? "opponent" : "other";
      seat.append(position,tag);
      return seat;
    }));
    // The teaching chart treats each suit combination in a class identically.
    const suited = q.hand.endsWith("s");
    for (const [index,id] of ["card-one","card-two"].entries()) {
      const card = $(id), red = index === 1 && !suited;
      const rank = document.createElement("b"), suit = document.createElement("i");
      rank.textContent = q.hand[index];
      suit.textContent = red ? "♥" : "♠";
      card.classList.toggle("red",red);
      card.replaceChildren(rank,suit);
    }
    $("pocket").setAttribute("aria-label","我的手牌 "+q.hand);
    $("hand-name").textContent = q.hand;
    $("context").textContent = modeNames[q.mode]+" · 我在 "+q.hero;
    $("situation").textContent = situation(spot);
    $("actions").replaceChildren(...spot.actions.map(move=>{
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.move = move;
      button.textContent = moveName(move);
      button.disabled = answered;
      if (chosen === move) button.className = "chosen";
      button.onclick = () => commit(()=>state.round === r && r.questions[r.index] === q && session.submit(state,move),()=>{
        displayQuestion();
        $("verdict").focus({preventScroll:true});
      });
      return button;
    }));
    $("feedback").hidden = !answered;
    if (answered) {
      const result = PreflopRanges.recommend(spot,q.hand);
      const tier = result.tiers[chosen];
      $("feedback").dataset.tier = tier;
      $("verdict").textContent = verdict[tier]+" · "+moveName(chosen);
      const best = moveName(result.primary);
      const low = result.low.map(moveName);
      $("recommended").textContent = "首选 "+best+(low.length ? "。备选 "+low.join("、")+"。" : "。");
      const source=r.strategySource||q;
      $("reason").textContent = advice.explain(spot,q.hand,result).replace("低频再加注","备选的再加注")+
        (source.datasetId?" 项目启发式 · "+source.datasetId+" / "+source.datasetVersion:"");
      $("next").textContent = r.index === r.questions.length-1 ? "查看本轮总结" : "下一手";
      const params = spotParams(q);
      params.set("hand",q.hand);
      params.set("from","training");
      $("chart").href = "../preflop/index.html#"+params.toString();
    } else {
      delete $("feedback").dataset.tier;
      if (focus) $("actions").querySelector("button").focus({preventScroll:true});
    }
  }
  function displaySummary() {
    selectView("summary");
    const r = state.round;
    const totals = {high:0,low:0,avoid:0};
    const grades=new Map(state.events.filter(e=>e.roundId===r.id).map(e=>[e.id,e.tier]));
    let unknown=0;
    for(let i=0;i<r.answers.length;i++){
      const tier=grades.get(r.id+"/"+i);
      if(Object.hasOwn(totals,tier))totals[tier]++;
      else unknown++;
    }
    $("summary-source").textContent="翻前教学档位 · 范围 "+state.rangeVersion+" · 首选、备选和不建议。";
    $("summary-unknown").hidden=unknown===0;
    $("summary-unknown").textContent="旧记录有 "+unknown+" 手未保存教学档位。";
    const q=r.questions[0],spot=$("summary-spot");
    spot.hidden=!session.validQuestion(q);
    if(!spot.hidden){
      const params=new URLSearchParams({mode:q.mode,hero:q.hero});
      if(q.opponent)params.set("opponent",q.opponent);
      spot.href="#"+params.toString();
      spot.textContent=q.hero+" 位置专项";
    }
    for (const [tier,count] of Object.entries(totals)) $("score-"+tier).textContent = count;
    $("summary-count").textContent = "已完成 "+r.questions.length+" 手"+(r.type === "fixed"?" · "+spotName(r.questions[0]):"");
    $("again").textContent = r.type === "fixed" ? "再练这个局面" : "再练一轮";
  }
  function displayReview() {
    selectView("review");
    const queue=session.reviewQueue(state), learned=session.learning(state);
    const choices = new Map(queue.map(q=>[spotKey(q),q]));
    if (!choices.has(filter)) filter="";
    const items = queue.filter(q=>!filter || filter === spotKey(q));
    $("filter-field").hidden = !choices.size;
    $("filter").replaceChildren(new Option("全部局面",""),...Array.from(choices,([key,q])=>new Option(spotName(q),key)));
    $("filter").value = filter;
    $("review-note").textContent = items.length ? "当前待复习 "+items.length+" 手。连续答对后按 1、3、7、14 天安排下次复习，答错重新开始。" : "当前没有待复习的手牌。";
    $("start-review").disabled = !items.length;
    $("return").textContent = "返回练习大厅";
    $("review-list").replaceChildren(...items.map(q=>{
      const li = document.createElement("li"), button = document.createElement("button");
      const hand = document.createElement("b"), info = document.createElement("span");
      Object.assign(button.dataset,{mode:q.mode,hero:q.hero,opponent:q.opponent || "",hand:q.hand});
      button.type = "button";
      hand.textContent = q.hand;
      const record=learned.get(session.questionKey(q));
      info.textContent = spotName(q)+(record?" · 错 "+record.misses+" 次":" · 旧版错题")+
        (record?.lastReview?" · 最近复习 "+new Date(record.lastReview).toLocaleDateString():"")+
        (state.rechecks.includes(session.questionKey(q))?" · 范围更新待重评":"");
      button.append(hand,info);
      button.onclick = () => requestRound("review",choices.get(filter),q);
      li.append(button);
      return li;
    }));
  }
  function displayHistory() {
    selectView("history");
    const versions=[...new Set([state.rangeVersion,...state.events.map(e=>e.rangeVersion),...state.archives.map(a=>a.rangeVersion)])];
    const version=versions.includes($("history-version").value)?$("history-version").value:state.rangeVersion;
    $("history-version").replaceChildren(...versions.map(v=>new Option(v,v)));
    $("history-version").value=version;
    const groups=new Map(),rounds=new Map();
    for (const a of state.archives) if (a.rangeVersion===version)
      rounds.set(a.id,{time:a.ended,total:0,correct:0,legacy:a.answered,legacyAnswers:a.legacyAnswers,reason:a.reason});
    for (const e of state.events) if (e.rangeVersion===version) {
      const round=rounds.get(e.roundId) || {time:e.time,total:0,correct:0,reason:"active"};
      round.total++; round.correct+=Number(e.tier!=="avoid"); round.time=Math.max(round.time,e.time);
      rounds.set(e.roundId,round);
      for (const label of [e.question.hero,modeNames[e.question.mode],session.handGroup(e.question.hand)]) {
        const count=groups.get(label)||[0,0];count[0]+=Number(e.tier==="avoid");count[1]++;groups.set(label,count);
      }
    }
    const li=s=>{const n=document.createElement("li");n.textContent=s;return n;};
    $("weakness").replaceChildren(...Array.from(groups).sort((a,b)=>b[1][0]/b[1][1]-a[1][0]/a[1][1])
      .map(([name,[miss,total]])=>li(name+" · "+total+" 手，答错 "+miss+" 手")));
    const reasons={completed:"完成",switched:"切换训练",active:"进行中",imported:"导入归档","range-upgrade":"范围升级归档","invalid-round":"旧轮次无法继续"};
    $("trend").replaceChildren(...Array.from(rounds.values()).reverse().sort((a,b)=>b.time-a.time).map(r=>
      li((r.time?new Date(r.time).toLocaleString():"旧轮次")+" · "+reasons[r.reason]+" · "+
        (r.total?"可接受行动 "+r.correct+"/"+r.total:"旧版已答 "+(r.legacy||0)+" 手")+
        (r.legacyAnswers?.length?" · "+r.legacyAnswers.map(a=>a.question.hero+" "+a.question.hand+" "+a.action).join("、"):""))));
    $("weak").disabled=!session.reviewQueue(state).some(session.validQuestion);
    $("weak").textContent=$("weak").disabled?"弱项训练（暂无到期错题）":"弱项训练";
    $("history-status").textContent=state.rechecks.length?"范围已更新，"+state.rechecks.length+" 道旧题待重新评定。":rounds.size?"":"尚无答题记录。";
  }
  function begin(type,spot,first) {
    commit(()=>session.start(state,type,spot,first),()=>{
      markRoute("play");
      displayQuestion();
    });
  }
  function requestRound(type,spot,first) {
    const r = state.round;
    if (!session.ongoing(r)) {begin(type,spot,first);return;}
    const sameScope = type === "review" ? (spot && r.reviewSpot ? session.sameSpot(spot,r.reviewSpot) : !spot && !r.reviewSpot)
      : !spot || session.sameSpot(r.questions[0],spot);
    if (r.type === type && sameScope &&
        (!first || session.questionKey(r.questions[r.index]) === session.questionKey(first))) {
      markRoute("play");
      displayQuestion();
      return;
    }
    pending = {type,spot,first};
    selectView("switch");
    const target = type === "fixed" ? spotName(spot) : type==="mixed"?"均衡训练":type==="weak"?"弱项训练":"错题复练"+(spot ? " · "+spotName(spot) : "");
    $("switch-info").textContent = "当前在第 "+(r.index+1)+" / "+r.questions.length+" 手。切换到「"+target+"」会结束本轮，已收录的错题会保留。";
  }
  function route() {
    pending = null;
    const hash = location.hash.slice(1), params = new URLSearchParams(hash);
    if (hash === "review") {displayReview();return;}
    if (hash === "history") {displayHistory();return;}
    if (hash === "map") {displayMap();return;}
    if (hash === "setup") {displaySetup();return;}
    if (hash === "quick") {requestRound("mixed");return;}
    if (Object.hasOwn(session.spots,params.get("mode"))) {
      const spec = session.spots[params.get("mode")].find(s=>s.hero === params.get("hero") && (s.opponent || null) === params.get("opponent"));
      if (spec) {requestRound("fixed",spec);return;}
    }
    if ((hash === "play" || hash === "summary") && session.ongoing(state.round)) {markRoute("play");displayQuestion();return;}
    if ((hash === "summary" || hash === "play") && state.round) {displaySummary();return;}
    displayHub();
  }
  $("next").onclick = () => commit(()=>session.next(state),()=>{
    if (session.ongoing(state.round)) displayQuestion(true);
    else {markRoute("summary");displaySummary();}
    window.scrollTo(0,0);
  });
  $("again").onclick = () => {
    const r = state.round;
    if (r.type === "fixed") {
      const q = r.questions[0];
      begin("fixed",session.spots[q.mode].find(s=>session.sameSpot(s,q)));
    } else if (r.type === "review" && state.mistakes.some(q=>!r.reviewSpot || session.sameSpot(q,r.reviewSpot))) begin("review",r.reviewSpot);
    else begin("mixed");
  };
  $("quick-start").onclick=()=>requestRound("mixed");
  $("hub-weak").onclick=()=>requestRound("weak");
  $("setup-mode").onchange=()=>{setup.mode=$("setup-mode").value;displaySetup();};
  $("setup-hero").onchange=()=>{setup.hero=$("setup-hero").value;displaySetup();};
  $("setup-opponent").onchange=()=>{setup.opponent=$("setup-opponent").value;displaySetup();};
  $("setup-form").onsubmit=event=>{event.preventDefault();const spot=session.spots[setup.mode].find(item=>session.sameSpot(item,setup));if(spot)requestRound("fixed",spot);};
  $("filter").onchange = () => {filter=$("filter").value;displayReview();};
  $("start-review").onclick = () => requestRound("review",session.reviewQueue(state).find(q=>spotKey(q)===filter));
  $("balanced").onclick = () => requestRound("mixed");
  $("weak").onclick = () => requestRound("weak");
  $("history-version").onchange = displayHistory;
  $("keep").onclick = () => {pending=null;markRoute("play");displayQuestion();};
  $("confirm-switch").onclick = () => {
    if (!pending) return;
    const {type,spot,first} = pending;
    pending = null;
    begin(type,spot,first);
  };
  window.addEventListener("hashchange",route);
  window.addEventListener("storage",event=>{
    if (event.key === session.key || event.key === null) refresh();
  });
  window.addEventListener("pageshow",event=>{
    if (event.persisted && !refresh() && !$("hub").hidden) displayHub();
  });
  $("storage-note").textContent = "本机存储暂不可用，本次训练可继续，离开后可能无法恢复。";
  $("verdict").tabIndex = -1;
  $("version").textContent = PreflopRanges.version;
  route();
})();
