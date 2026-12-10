(() => {
  "use strict";
  const S=ScenarioState, P=ScenarioProvider, C=Scenarios, pub=PreflopPublicExamples;
  const $=s=>document.querySelector(s), root=$("#scene");
  const streets={flop:"翻牌",turn:"转牌",river:"河牌"}, modes={action:"动作练习",frequency:"频率练习"};
  const names={fold:"弃牌",call:"跟注",raise:"加注",bet:"下注",check:"过牌"};
  const h=s=>String(s).replace(/[<>&"']/g,c=>"&#"+c.charCodeAt(0)+";");
  const family=id=>C.families.find(f=>f.id===id);
  const btn=(id,text,primary=false)=>`<button id="${id}" class="product-button ${primary?"product-button--primary":""}">${h(text)}</button>`;
  const note=text=>`<p class="note">${h(text)}</p>`;
  const row=html=>`<div class="row">${html}</div>`;
  const panel=html=>`<section class="product-panel">${html}</section>`;
  const on=(sel,fn)=>{if($(sel)) $(sel).onclick=fn;};
  const tabs=(key,values,current)=>`<div class="tabs" role="radiogroup" aria-label="${({heroView:"英雄视角",street:"街道",pool:"底池类型",mode:"练习方式",count:"题数"})[key]}">${Object.entries(values).map(([v,label])=>
    `<button role="radio" data-${key}="${h(v)}" aria-checked="${v===current}" tabindex="${v===current?0:-1}">${h(label)}</button>`).join("")}</div>`;
  const select=(id,title,values,current)=>`<label>${title}<select id="${id}" class="product-input">${Object.entries(values)
    .map(([v,label])=>`<option value="${h(v)}" ${v===current?"selected":""}>${h(label)}</option>`).join("")}</select></label>`;
  let state, busy=false, sequence=0;
  const filter={heroView:"IP",pool:"all",source:"custom",mode:"action",street:"river",topic:"",review:"no",count:10};
  const stale=q=>q.familyId!=="PF"&&!P.coverage.some(c=>c.resultIds.includes(q.resultId));
  const describe=q=>[family(q.familyId)?.title,q.heroView,streets[q.street]].filter(Boolean).join(" · ");
  const resume=()=>S.ongoing(state)?`<div class="resume"><div><strong>${h(describe(state.round.questions[0]))}</strong>
    ${note(modes[state.round.mode]+" · 已答 "+state.round.answers.length+" / "+state.round.count)}
    <progress aria-label="已答题数" value="${state.round.answers.length}" max="${state.round.count}"></progress></div><a id="resume" class="product-button" href="#play">继续练习</a></div>`:"";
  const dockObserver=new ResizeObserver(([entry])=>{
    if(entry.target.isConnected)document.body.style.setProperty("--dock",entry.target.offsetHeight+"px");
  });
  const returns=new Map();
  root.addEventListener("click",event=>{
    const link=event.target.closest("a[href^='#']");
    if(link)returns.set(location.hash||"#map",{y:scrollY,href:link.getAttribute("href")});
  });
  function error(e){$("#error").hidden=false;$("#error").textContent=e.message;$("#error").scrollIntoView();}
  function paint(html,screen,reset=true) {
    dockObserver.disconnect();
    document.body.style.removeProperty("--dock");
    document.body.dataset.screen=screen;
    root.innerHTML=html;
    const dock=root.querySelector(".dock");
    if(dock)dockObserver.observe(dock);
    if(reset){
      const title=root.querySelector("h1")||root;
      title.tabIndex=-1;
      title.focus({preventScroll:true});
      window.scrollTo(0,0);
    }
  }
  function go(hash) {
    if(location.hash==="#"+hash) render();
    else location.hash=hash;
  }
  async function commit(cmd,after) {
    if(busy)return;
    busy=true;
    $("#error").hidden=true;
    root.setAttribute("aria-busy","true");
    $("#notice").textContent="正在保存…";
    try {state=await S.commit(state,cmd);after();}
    catch(e){
      if(e.code==="stale"){state=await S.read();render();error(e);}
      else error(Error("本次操作尚未保存，请重试。"+e.message));
    }
    finally {busy=false;root.removeAttribute("aria-busy");$("#notice").textContent="";}
  }
  function change(key,v) {
    // A street change may need another offline chunk. Never start with the previous pool.
    if($("#start")) $("#start").disabled=true;
    filter[key]=v;
    if(key==="street"||key==="heroView")filter.topic="";
    if(key!=="count")filter.count=10;
    render(false).then(()=>{
      const control=root.querySelector("[data-"+key+"][aria-checked=true]")||$("#"+key);
      control?.focus({preventScroll:true});
    });
  }
  function bind(...keys) {
    for(const key of keys){
      const group=[...root.querySelectorAll("[data-"+key+"]")];
      group.forEach((b,i)=>{
        b.onclick=()=>change(key,b.getAttribute("data-"+key));
        b.onkeydown=e=>{
          const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
          if(d){e.preventDefault();group[(i+d+group.length)%group.length].click();}
        };
      });
      const box=$("#"+key);
      if(box) box.onchange=()=>change(key,box.value);
    }
  }
  function stats(cell,mode) {
    const qs=state.events.map(e=>e.question).filter(q=>cell.resultIds.includes(q.resultId)&&q.heroView===cell.heroView&&q.street===cell.street&&q.familyId===cell.familyId);
    return S.progress(state,qs,mode);
  }
  const pools={SRP:"单次加注池","3BP":"3Bet 池"};
  function map(reset) {
    const types=[["PF","翻前教学","起手牌与位置"],["SRP",pools.SRP,"开池后，一位对手跟注"],["3BP",pools["3BP"],"翻前再加注后进入翻牌"]];
    paint(`<div id="map"><div class="heading"><h1>场景特训</h1><a class="navlink" href="#records">练习记录</a></div>
      ${resume()}<div class="chapters">${types.map(([id,title,desc])=>
        `<a class="chapter ${id}" data-category="${id}" href="#${id==="PF"?"chapter=PF":"pool="+id}"><div><strong>${title}</strong>${note(desc)}</div><b aria-hidden="true">›</b></a>`).join("")}</div>
      <a class="navlink" href="#review">重点复练与收藏</a></div>`,"map",reset);
    on("[data-category=PF]",resetUnit);
  }
  function resetUnit(){
    Object.assign(filter,{topic:"",review:"no",mode:"action",count:10,source:"custom"});
  }
  function chapters(pool,reset){
    const rows=C.families.filter(f=>f.id.startsWith(pool+"-")).map(f=>{
      const cells=P.coverage.filter(c=>c.familyId===f.id && c.distinctQuestionCount);
      const completed=cells.filter(c=>stats(c,"action").completed).length;
      return `<a class="chapter" data-family="${f.id}" href="#chapter=${f.id}">
        <div><strong>${h(f.title.split(" · ")[0])}</strong>${note(f.goal)}</div>
        <span class="chapter-progress">动作 ${completed} / ${cells.length}</span><b aria-hidden="true">›</b></a>`;
    });
    paint(`<div id="chapters"><a class="navlink" href="#map">← 训练类型</a><h1>${pools[pool]}</h1><div class="chapters">${rows.join("")}</div></div>`,"chapters",reset);
    root.querySelectorAll("[data-family]").forEach(a=>a.onclick=()=>{resetUnit();filter.heroView="IP";});
  }
  function unitPath(familyId,heroView,street){
    return familyId==="PF"?"chapter=PF":"unit="+[familyId,heroView,street].join("/");
  }
  function chapter(f,reset){
    const pool=f.id.split("-")[0], {heroView}=filter;
    const links=Object.entries(streets).map(([street,label])=>{
      const cell=P.coverage.find(c=>c.familyId===f.id && c.heroView===heroView && c.street===street);
      if(!cell?.file||!cell.distinctQuestionCount)
        return `<button class="chapter" data-street="${street}" disabled>${label} · 暂无已验证题目</button>`;
      return `<a class="chapter" data-street="${street}" href="#${unitPath(f.id,heroView,street)}"><strong>${label}</strong><b aria-hidden="true">›</b></a>`;
    });
    paint(`<div id="chapter"><a class="navlink" href="#pool=${pool}">← ${pools[pool]}</a>
      <h1>${h(f.title)}</h1>${note(f.line)}
      ${tabs("heroView",{IP:"IP · "+f.IP,OOP:"OOP · "+f.OOP},heroView)}
      ${note("你在 "+f[heroView]+" · "+(heroView==="IP"?"有位置":"无位置"))}
      <div class="chapters">${links.join("")}</div>
      <details><summary>了解本章</summary>${note(f.goal)}${note("本章采用内置双人参考模型，范围为自定义假设。同一单元完成 10 道不同首答即达标，动作和频率分别记录。复练不重复计入。")}</details></div>`,"chapter",reset);
    bind("heroView");
    root.querySelectorAll("a[data-street]").forEach(a=>a.onclick=resetUnit);
  }
  function examples(){
    return pub.examples.map(e=>{
      const node=pub.nodes.find(n=>n.id===e.nodeId);
      return {familyId:"PF",street:"preflop",originTableSize:6,heroSeat:node.context.hero,hand:e.hand,
        questionId:"academy-v1."+e.id,modelHash:"academy-nl200-"+node.id,resultId:"academy-"+pub.source.updated,
        groupingVersion:"public-v1",nodeId:node.id,sourceKind:"public_example",curriculumNamespace:"public",
        resultVersion:pub.source.updated,syllabusVersion:C.version,status:"ready",gradingEligibility:"frequency_reference",
        topics:[],history:node.label+(node.context.opponent?" "+node.openToBB+" BB，需跟注 "+(node.openToBB-1)+" BB":"，模型省略平跟"),
        actions:Object.entries(e.actions).filter(([,a])=>a.available).map(([action,a])=>({action,frequency:a.frequency,evBB:a.ev}))};
    });
  }
  async function unit(f,seq,reset){
    const pf=f.id==="PF",{street,topic,heroView,mode,source,review}=filter;
    const all=pf?examples():source==="custom"?await P.listQuestions({familyId:f.id,street,heroView}):[];
    if(seq!==sequence)return;
    const group=pf||!topic?all:all.filter(q=>q.topics.includes(topic));
    const questions=review==="no"?group:S.review(state,group,mode,review==="original");
    const n=questions.length, p=S.progress(state,group,mode);
    const topics=Object.fromEntries(Object.entries(C.topics).filter(([k])=>k[0]===street[0].toUpperCase())
      .map(([k,v])=>[k,k+" · "+v+(!all.some(q=>q.topics.includes(k))?"（缺少对应节点）":"")]));
    const title=pf?"翻前特训":f.title;
    const role=f.aggressor!==f[heroView]?"跟注方":f.opener===f.aggressor?"开池方":"3Bet 方";
    const previews=Object.keys(topics).map(k=>{
      const sample=all.find(q=>q.topics.includes(k));
      return !sample?"":`<label class="topic-row"><input name="texture" value="${k}" type="radio" ${topic===k?"checked":""}>${h(C.topics[k])}${cards(sample.board)}</label>`;
    }).join("");
    const intro=pf?`<a class="navlink" href="index.html#map">查看翻前教学地图 →</a>${note(pub.source.name+" · "+pub.source.model+" · 公开案例")}`:
      note("你在 "+f[heroView]+" · "+heroView+" · "+role);
    const pick=pf?"":select("topic","课题",{"":"全部课题",...topics},topic)+
      (previews?`<details><summary>按牌面选择课题</summary>${previews}</details>`:"");
    if(n<20) filter.count=10;
    const cfg={...filter,familyId:f.id};
    paint(`<div id="unit"><a class="navlink" href="#${pf?"map":"chapter="+f.id}">← ${pf?"训练类型":"选择街道"}</a>
      <h1>${h(pf?"翻前公开案例":title.split(" · ")[0]+" · "+streets[street])}</h1>${intro}
      ${tabs("mode",modes,mode)}
      ${n>=20?tabs("count",{"10":"10 题","20":"20 题"},String(filter.count)):""}
      ${n?btn("start","开始 "+Math.min(n,filter.count)+" 题",true):
        note(!all.length?"暂无可用题目。":!group.length?"当前课题暂无可练题目。":"当前筛选没有错题或收藏。")+btn("clear","清除筛选")}
      <details id="unit-settings" ${topic||review!=="no"?"open":""}><summary>选题与复练</summary>${pick}
        ${select("review","选题方式",{no:"常规练习",related:"重点复练 · 优先同主题新题",original:"重点复练 · 仅错题和收藏"},review)}
        ${note(n+" 道可练 · "+p.distinct+" 道首答 · "+p.rounds+" 轮完成")}${note(p.diagnosis)}</details></div>`,"unit",reset);
    bind("topic","mode","review","count");
    root.querySelectorAll("[name=texture]").forEach(input=>input.onchange=()=>change("topic",input.value));
    on("#clear",()=>{filter.topic="";filter.review="no";filter.count=10;render(false);});
    const start=replace=>commit({type:"start",questions,mode,count:Number(filter.count),config:cfg,review:review!=="no",replace},()=>go("play"));
    on("#start",()=>{
      if(!S.ongoing(state))return start(false);
      paint("<h1>当前轮次尚未结束</h1>"+resume()+note("切换将归档已答记录，未答题不计分。")+btn("switch","归档并开始新一轮")+btn("cancel","取消"),"switch");
      on("#switch",()=>start(true));on("#cancel",()=>render());
    });
  }
  function cards(list){
    const suits={s:"♠",h:"♥",d:"♦",c:"♣"};
    return '<span class="cards">'+list.map(([r,s])=>`<span role="img" aria-label="${({s:"黑桃",h:"红桃",d:"方块",c:"梅花"})[s]}${h(r)}" class="card ${s}">${h(r)}<i>${suits[s]}</i></span>`).join("")+"</span>";
  }
  function table(q){
    if(q.familyId==="PF")return panel("<strong>"+h(q.history)+"</strong><h2>"+h(q.hand)+"</h2>"+note(pub.source.model+" · 公开案例"));
    return `<section class="felt">
      <div class="heading"><span>对手 · ${family(q.familyId)[q.heroView==="IP"?"OOP":"IP"]}</span><span>剩余 ${q.otherBB} BB</span></div>
      <div class="board"><strong>底池 ${q.potBB} BB</strong>${cards(q.board)}</div>
      <div class="heading"><div>我 · ${h(q.heroSeat)} · ${q.heroView}<br>剩余 ${q.ownBB} BB</div>${cards(q.heroCards)}</div>
      </section><details class="line"><summary>历史动作</summary><p>${h(q.preflopLine)}<br>${h(q.history)}</p></details>
      <strong>${q.callBB?"需跟注 "+q.callBB+" BB":"本街无人下注"}</strong>`;
  }
  function frequency(q){
    const html=q.actions.map(({action})=>`<div class="freq"><span>${names[action]}</span>
      <input aria-label="${names[action]}频率滑条" type="range" min="0" max="100" value="0">
      <input aria-label="${names[action]}频率" aria-describedby="total" type="number" inputmode="numeric" min="0" max="100" step="1" required>%</div>`).join("");
    return html+'<div class="dock"><p id="total" role="status"></p>'+btn("submit","提交频率",true)+'</div>';
  }
  const draftKey=()=>["scenario.draft",state.round.id,state.round.questions[state.round.index].questionId].join("/");
  function bindInputs(){
    const fields=[...root.querySelectorAll("input[type=number]")];
    const values=()=>fields.map(f=>f.valueAsNumber);
    let draft;
    try {draft=JSON.parse(sessionStorage.getItem(draftKey()));} catch { /* Draft storage is optional. */ }
    function update(){
      const sum=values().reduce((a,b)=>a+(Number.isFinite(b)?b:0),0);
      const ok=fields.every(f=>f.validity.valid);
      $("#total").textContent="合计 "+sum+"%"+(sum===100?"":sum>100?" · 超出 "+(sum-100)+"%":" · 还差 "+(100-sum)+"%")+
        (ok?"":" · 请逐项填 0 至 100 的整数");
      $("#submit").disabled=!ok||sum!==100;
      try {sessionStorage.setItem(draftKey(),JSON.stringify(fields.map(f=>f.value)));} catch { /* Preserve visible inputs. */ }
    }
    fields.forEach((f,i)=>{
      const slider=f.previousElementSibling;
      if(Array.isArray(draft)&&draft[i]){f.value=draft[i];slider.value=f.value;}
      slider.oninput=()=>{f.value=slider.value;update();};
      f.oninput=()=>{slider.value=f.value||"0";update();};
    });
    update();on("#submit",()=>submit(values()));
  }
  function submit(answer){
    const key=draftKey();
    commit({type:"submit",answer},()=>{
      if(Array.isArray(answer))try{sessionStorage.removeItem(key);}catch{}
      render(false);
    });
  }
  function odds(f){return f==null?"—":f>0&&f<.001?"&lt;0.1%":(f*100).toFixed(1)+"%";}
  function scores(q,event){
    const freq=event?.mode==="frequency";
    return `<table><thead><tr><th>动作</th>${freq?"<th>填写</th>":""}<th>参考</th><th>EV (BB)</th>${freq?"<th>差值</th>":""}</tr></thead><tbody>`+
      q.actions.map((a,i)=>`<tr class="strategy-${a.action}"><th>${names[a.action]}</th>${freq?"<td>"+Math.round(event.answer[i]*100)+"%</td>":""}
        <td title="${a.frequency==null?"未提供":h(a.frequency*100+"%")}">${odds(a.frequency)}</td><td>${Number.isFinite(a.evBB)?(a.evBB>0?"+":"")+a.evBB.toFixed(2):"—"}</td>
        ${freq?"<td>"+event.grade.differences[i].toFixed(1)+"</td>":""}</tr>`).join("")+"</tbody></table>";
  }
  const identity=S.identity;
  function evidence(q){
    const source=q.datasetId?q:StrategyData.provenance(q);
    const badge=source?(source.label||"数据来源")+" · "+source.datasetId+" / "+source.datasetVersion:"尚无适用数据";
    return note(badge)+(q.familyId==="PF"?note(pub.source.name+" · "+pub.source.rake+" 未独立验证源解。"):
      note(q.limitations.join(" "))+note("平均策略 · "+q.quality.iterations+" 次迭代 · 根节点可利用度 "+q.quality.exploitabilityBB.toFixed(5)+" BB/手。当前信息集到达权重 "+q.actualInfosetReach.toPrecision(4)+"。")+
      note("限本题的双人范围、20 BB 起始筹码及指定行动线。EV 为按固定后续策略计算的增量价值。动作按方向合并，教学容差 0.02 BB。")+
      note("动作 EV 误差界（BB） · "+q.actions.map(a=>names[a.action]+" "+(Number.isFinite(a.deltaBB)?a.deltaBB.toPrecision(3):"未提供")).join("，")))+
      note("频率显示有舍入，合计可能偏离 100%。缺失值以 — 表示。")+note("结果 "+q.resultId.slice(0,12)+" · "+q.groupingVersion);
  }
  function feedback(event,last,archived=false){
    const {grade:g,question:q,mode,answer}=event;
    return `<section class="product-panel" ${archived?"":'id="feedback" aria-live="polite" tabindex="-1"'}><h2>${h(g.label)}</h2>
      ${note((event.review?"复习 · ":"")+(mode==="action"?"你的选择 · "+names[answer]:"接近度 "+g.similarity.toFixed(2)+"% · 差值单位为百分点"))}
      ${scores(q,event)}${note(g.reason)}
      ${archived?"":'<div class="dock">'+row(btn("favorite",state.favorites.includes(q.questionId)?"已收藏":"收藏")+btn("next",last?"查看总结":"下一题",true))+'</div>'}
      <details><summary>查看依据</summary>${evidence(q)}</details>
      ${stale(q)?note("旧模型已不可用，保留原始答题快照。"):`<a class="navlink" ${archived?"":'id="learn"'} href="#learn&${h(identity(q))}">查看策略 →</a>`}</section>`;
  }
  async function learn(seq){
    const key=location.hash.slice(7), params=new URLSearchParams(key), id=params.get("questionId");
    const q=examples().find(x=>x.questionId===id)||await P.getQuestion(id);
    if(seq!==sequence)return;
    const event=[...state.events].reverse().find(e=>identity(e.question)===key);
    const frozen=event?.question;
    const snapshot=frozen||q;
    paint('<h1>同源策略</h1>'+(q&&identity(q)===key?"<h2>"+h(describe(snapshot))+"</h2>"+table(snapshot)+panel(scores(snapshot)+"<details><summary>来源与完整条件</summary>"+evidence(snapshot)+"</details>"):note("对应模型或手牌版本不可用。"))+
      (frozen&&q&&identity(q)===key?note("回看已答题不会重复计分。相近新题只选同一模型、同一节点下未见过的手牌。")+
        row(btn("repeat","复练原题")+btn("similar","相近新题"))+'<p id="review-status" role="status"></p>':"")+
      btn("back","返回练习",true),"learn");
    if($("#repeat"))bindReview(()=>event);
    on("#back",()=>history.length>1?history.back():go("play"));
  }
  function play(reset){
    const r=state.round;
    if(!r)return map(reset);
    if(!S.ongoing(state))return summary(r);
    const q=r.questions[r.index],e=r.answers[r.index],freq=r.mode==="frequency";
    const intro=`<div class="heading"><a href="#map" class="navlink">← 存档返回</a><b id="progress">第 ${r.index+1} / ${r.count} 题</b></div>
      <h1>${e?"本题反馈":freq?"你会如何分配频率？":"你会怎么选？"}</h1>
      ${note(describe(q))}${note((r.review?"重点复练 · ":"")+modes[r.mode]+(q.familyId==="PF"?" · 公开案例":" · 给定范围的本地解"))}`;
    const answer=freq?frequency(q):'<div class="dock">'+row(q.actions.map(a=>`<button class="product-button" data-move="${a.action}">${names[a.action]}</button>`).join(""))+'</div>';
    paint(intro+table(q)+(e?feedback(e,r.index===r.count-1):stale(q)?note("旧模型已不可用，请结束本轮，已答记录会保留。"):
      `<div id="answer">${answer}</div>`+(r.index+1<r.count||r.reserve.length?btn("skip","跳过"):""))+
      (!e?btn("end","结束本轮"):""),"play",reset);
    for(const b of root.querySelectorAll("[data-move]")) b.onclick=()=>submit(b.dataset.move);
    if($("#submit"))bindInputs();
    on("#skip",()=>commit({type:"skip"},()=>render()));
    on("#next",()=>commit({type:"next"},()=>render()));
    function updateFavorite(){
      const selected=state.favorites.includes(q.questionId);
      $("#favorite").textContent=selected?"已收藏":"收藏";
      $("#favorite").setAttribute("aria-pressed",String(selected));
    }
    if(e)updateFavorite();
    on("#favorite",()=>commit({type:"favorite"},updateFavorite));
    on("#end",()=>{
      paint("<h1>结束本轮？</h1>"+note("保留已答记录。本轮未完成，未答题不计分。")+row(btn("end-confirm","结束并归档")+btn("keep","继续练习",true)),"switch");
      on("#end-confirm",()=>commit({type:"end"},()=>go("map")));on("#keep",()=>render());
    });
    if(e){$("#feedback").focus({preventScroll:true});$("#feedback").scrollIntoView({block:"nearest"});}
  }
  function summary(r){
    const s=S.summary(r);
    const missed=r.answers.filter(S.needsReview).length;
    paint('<h1 id="summary">本轮完成</h1><strong class="metric">'+s.answered+' / '+r.count+'</strong>'+note((r.review?"重点复练 · ":"")+modes[r.mode]+" · 已答 "+s.answered+" 题")+
      panel(r.mode==="action"?`可评分 ${s.gradable} 题 · 策略内 ${s.accepted} · 接近等价 ${s.equivalent} · 需复练 ${s.loss}`:
        "平均接近度 "+s.similarity.toFixed(2)+"% · 精度内匹配 "+s.matched+" 题"+note(s.bias))+
      (s.weakTopic?note("下次重点 · "+C.topics[s.weakTopic]):note(missed?"回看本轮与参考分布差异较大的题目。":"继续练习其他局面。"))+
      '<details><summary>本轮记录</summary>'+r.answers.map(e=>'<details><summary>'+h(describe(e.question))+' · '+h(e.grade.label)+'</summary>'+feedback(e,false,true)+'</details>').join("")+'</details>'+
      (missed?'<a class="product-button product-button--primary" href="#review">复练重点 · '+missed+' 题</a>':"")+
      row(btn("again","再练一轮",!missed)+btn("return","返回地图")),"summary");
    on("#again",()=>{Object.assign(filter,r.config);const q=r.questions[0];go(unitPath(q.familyId,q.heroView,q.street));});on("#return",()=>go("map"));
  }
  function reviewList(favorites){
    const entries=S.reviewEntries(state,favorites);
    const rows=entries.map((e,i)=>{
      const q=e.question;
      return `<article class="review-item"><label><input type="radio" name="picked" value="${i}" ${stale(q)?"disabled":""}>
        <span><strong>${h(describe(q))} · ${h(q.heroSeat)}</strong>
        ${note(modes[e.mode]+" · "+e.grade.label+" · "+(stale(q)?"旧模型不可用":q.familyId==="PF"?"公开案例":"本地模型"))}
        ${q.heroCards?cards(q.heroCards)+cards(q.board):h(q.hand)}</span></label>
        <details><summary>回看记录</summary>${feedback(e,false,true)}</details></article>`;
    }).join("");
    paint('<h1>重点复练</h1><nav class="tabs" aria-label="复练列表"><a href="#review" '+(!favorites?'aria-current="page"':'')+'>待复练</a><a href="#favorites" '+(favorites?'aria-current="page"':'')+'>已收藏</a></nav>'+
      (rows?rows+note("原题只记为复习，不增加首答或独特覆盖。")+row(btn("repeat","复练原题",true)+btn("similar","相近新题"))+'<p id="review-status" role="status"></p>':
        note(favorites?"还没有收藏的题目。":"目前没有待复练题。")+'<a href="#map" class="product-button product-button--primary">开始新练习</a>'),"review");
    if(!rows)return;
    const pick=()=>entries[$("[name=picked]:checked")?.value];
    const first=$("[name=picked]:enabled");
    if(first)first.checked=true;
    else {
      $("#repeat").disabled=$("#similar").disabled=true;
      $("#review-status").textContent="旧模型已不可用，仍可回看记录。";
      return;
    }
    root.querySelectorAll("[name=picked]").forEach(input=>input.onchange=()=>{$("#review-status").textContent="";});
    bindReview(pick);
  }
  function bindReview(pick){
    const seq=sequence;
    async function begin(related){
      const selected=pick(),q=selected.question;
      const all=q.familyId==="PF"?examples():await P.listQuestions(q);
      if(seq!==sequence||selected!==pick())return;
      const questions=all.filter(candidate=>related?
        candidate.questionId!==q.questionId&&candidate.modelHash===q.modelHash&&candidate.resultId===q.resultId&&candidate.nodeId===q.nodeId&&
        candidate.resultVersion===q.resultVersion&&candidate.groupingVersion===q.groupingVersion&&candidate.history===q.history&&
        !state.events.some(e=>identity(e.question)===identity(candidate)):identity(candidate)===identity(q));
      if(!questions.length){
        $("#review-status").textContent=related?"同一局面暂无未看过的新题，可复练原题。":"原模型已失效，可回看原记录。";
        return;
      }
      const config={...filter,street:q.street==="preflop"?"river":q.street,heroView:q.heroView||"IP",source:"custom",topic:"",mode:selected.mode,review:"no",count:10};
      const start=replace=>commit({type:"start",mode:selected.mode,questions:related?questions:[q],review:!related,replace,config},()=>go("play"));
      if(!S.ongoing(state))return start(false);
      paint("<h1>当前轮次尚未结束</h1>"+resume()+note("切换将归档已答记录，未答题不计分。")+btn("switch","归档并切换")+btn("cancel","取消"),"switch");
      on("#switch",()=>start(true));on("#cancel",()=>render());
    }
    on("#repeat",()=>begin(false).catch(error));
    on("#similar",()=>begin(true).catch(error));
  }
  function records(){
    paint('<h1>练习记录</h1>'+resume()+note("已完成 "+state.archives.filter(a=>a.reason==="completed").length+" 轮 · 收藏 "+state.favorites.length+" 题")+
      (state.events.length?"":note("还没有练习记录。")+'<a class="product-button" href="#map">开始场景练习</a>')+
      [...state.events].reverse().map((e,i)=>`<details><summary>${h(describe(e.question))} · ${h(e.question.hand||e.question.heroCards.join(" "))} · ${h(e.grade.label)}</summary>
      ${note(new Date(e.time).toLocaleString())}${feedback(e,false,true)}<button class="product-button" data-retry="${i}">复练这个单元</button></details>`).join(""),"records");
    root.querySelectorAll("[data-retry]").forEach(b=>b.onclick=()=>{
      const e=state.events.at(-1-Number(b.dataset.retry)),q=e.question;
      const review=S.review(state,[q],e.mode,true).length?"related":"no";
      Object.assign(filter,{heroView:q.heroView||"IP",mode:e.mode,street:q.street==="preflop"?"river":q.street,topic:"",review,source:"custom",count:10});
      go(unitPath(q.familyId,q.heroView,q.street));
    });
  }
  async function render(reset=true){
    const seq=++sequence,hash=location.hash.slice(1);
    const cell=hash.startsWith("unit=")&&P.coverage.find(c=>c.id===hash.slice(5)&&c.file&&c.distinctQuestionCount);
    const selected=hash.startsWith("chapter=")&&family(hash.slice(8));
    $("#error").hidden=true;
    try{
      if(hash==="play")play(reset);
      else if(hash==="review"||hash==="favorites")reviewList(hash==="favorites");
      else if(hash==="records")records();
      else if(hash==="pool=SRP"||hash==="pool=3BP")chapters(hash.slice(5),reset);
      else if(selected&&selected.id!=="PF")chapter(selected,reset);
      else if(hash.startsWith("learn&")||cell||selected){
        const timer=setTimeout(()=>{if(seq===sequence)paint('<p role="status">正在读取本机题包…</p>',"loading",false);},120);
        try{
          if(hash.startsWith("learn&"))await learn(seq);
          else {
            if(cell)Object.assign(filter,{heroView:cell.heroView,street:cell.street,source:"custom"});
            await unit(selected||family(cell.familyId),seq,reset);
          }
        }finally{clearTimeout(timer);}
      }
      else map(reset);
      const saved=returns.get(location.hash||"#map");
      if(seq===sequence&&reset&&saved){
        returns.delete(location.hash||"#map");
        const trigger=[...root.querySelectorAll("a")].find(a=>a.getAttribute("href")===saved.href);
        if(trigger){
          for(let d=trigger.closest("details");d;d=d.parentElement.closest("details"))d.open=true;
          trigger.focus({preventScroll:true});window.scrollTo(0,saved.y);
        }
      }
    }catch(e){
      if(seq!==sequence)return;
      paint('<h1>无法读取题包</h1>'+note(e.message)+btn("retry","重试",true),"error");
      on("#retry",()=>render());
    }
  }
  S.read().then(saved=>{
    state=saved;render();
    addEventListener("hashchange",()=>render());
    addEventListener("pageshow",e=>{if(e.persisted) S.read().then(s=>{state=s;render();}).catch(error);});
  }).catch(e=>{
    paint('<h1>无法读取本机进度</h1>'+note(e.message)+btn("retry","重新读取",true),"error");
    on("#retry",()=>location.reload());
  });
})();
