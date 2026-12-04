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
  const tabs=(key,values,current)=>`<div class="tabs">${Object.entries(values).map(([v,label])=>
    `<button data-${key}="${h(v)}" aria-pressed="${v===current}">${h(label)}</button>`).join("")}</div>`;
  const select=(id,title,values,current)=>`<label>${title}<select id="${id}" class="product-input">${Object.entries(values)
    .map(([v,label])=>`<option value="${h(v)}" ${v===current?"selected":""}>${h(label)}</option>`).join("")}</select></label>`;
  let state, busy=false, sequence=0;
  const filter={heroView:"IP",pool:"all",source:"custom",mode:"action",street:"river",topic:"",review:"no",count:10};
  const stale=q=>q.familyId!=="PF"&&!P.coverage.some(c=>c.resultIds.includes(q.resultId));
  const describe=q=>[family(q.familyId)?.title,q.heroView,streets[q.street]].filter(Boolean).join(" · ");
  const resume=()=>S.ongoing(state)?`<div class="resume"><div><strong>${h(describe(state.round.questions[0]))}</strong>
    ${note(modes[state.round.mode]+" · 已答 "+state.round.answers.length+" / "+state.round.count)}</div><a id="resume" class="product-button product-button--primary" href="#play">继续练习</a></div>`:"";
  function error(e){$("#error").hidden=false;$("#error").textContent=e.message;$("#error").scrollIntoView();}
  function paint(html,screen,reset=true) {
    document.body.dataset.screen=screen;
    root.innerHTML=html;
    if(reset){root.focus({preventScroll:true});window.scrollTo(0,0);}
  }
  function go(hash) {
    if(location.hash==="#"+hash) render();
    else location.hash=hash;
  }
  async function commit(cmd,after) {
    if(busy)return;
    busy=true;
    $("#error").hidden=true;
    try {state=await S.commit(state,cmd);after();}
    catch(e){if(e.code==="stale"){state=await S.read();render();}error(e);}
    finally {busy=false;}
  }
  function change(key,v) {
    // A street change may need another offline chunk. Never start with the previous pool.
    if($("#start")) $("#start").disabled=true;
    filter[key]=v;
    if(key==="street"||key==="heroView")filter.topic="";
    if(key!=="count")filter.count=10;
    render(false).then(()=>{
      const control=$("#"+key)||root.querySelector("[data-"+key+"][aria-pressed=true]");
      control?.focus({preventScroll:true});
    });
  }
  function bind(...keys) {
    for(const key of keys){
      for(const b of root.querySelectorAll("[data-"+key+"]")) b.onclick=()=>change(key,b.getAttribute("data-"+key));
      const box=$("#"+key);
      if(box) box.onchange=()=>change(key,box.value);
    }
  }
  function stats(cell,mode) {
    const qs=state.events.map(e=>e.question).filter(q=>cell.resultIds.includes(q.resultId)&&q.heroView===cell.heroView&&q.street===cell.street&&q.familyId===cell.familyId);
    return S.progress(state,qs,mode);
  }
  function map(reset) {
    const {source,heroView,pool,mode}=filter, custom=source==="custom";
    const cells=custom?P.coverage:[];
    const den=custom?66:source==="6"?60:6;
    const complete=cells.filter(c=>stats(c,mode).completed).length;
    const stacks=[...new Set(cells.flatMap(c=>c.stackBB))].sort((a,b)=>a-b);
    const chapters=C.families.map((f,i)=>{
      const pf=!i;
      if(!pf&&((pool!=="all"&&!f.id.startsWith(pool))||(!custom&&f.plannedTableSize!==Number(source)))) return "";
      const units=cells.filter(c=>c.familyId===f.id&&c.heroView===heroView&&c.distinctQuestionCount);
      const ps=units.map(c=>stats(c,mode)),last=Math.max(0,...ps.map(p=>p.lastTime));
      const role=f.aggressor===f[heroView]?(f.aggressor===f.opener?"开池方":"3Bet 方"):"跟注方";
      return `<a data-family="${f.id}" href="#chapter=${f.id}" class="chapter ${f.id.split("-")[0]}">
        <span class="num">${String(i+1).padStart(2,"0")}</span><div><strong>${h(f.title)}</strong>
        ${note(pf?"35 个教学节点 · 公开案例":f[heroView]+" · "+role+"　"+(units.length===3?"可练":units.length?"部分覆盖":"缺范围"))}
        <small>${pf?h(f.line):"达标 "+ps.filter(p=>p.completed).length+" / 3 街 · 可练 "+units.length+" 街 · "+(last?new Date(last).toLocaleDateString():"未练")}</small></div><b>›</b></a>`;
    }).join("");
    paint(`<div id="map"><div class="heading"><h1>场景特训地图</h1><a class="navlink" href="#records">练习记录</a></div>
      ${resume()}${panel(select("source","题目来源",{custom:"自定义本地模型",6:"六人标准来源",9:"九人标准来源"},source)+
      note(custom?"参考位置对抗，范围为自定义假设。起始有效筹码 "+stacks.join(" / ")+" BB。":"缺少可核验的标准桌范围，翻后暂不可练。九人中位指 LJ。")+
      tabs("heroView",{IP:"IP · 有位置",OOP:"OOP · 无位置"},heroView)+tabs("pool",{all:"全部",SRP:"单次加注池","3BP":"3Bet 池"},pool)+
      tabs("mode",modes,mode)+note("内容覆盖 "+cells.filter(c=>c.distinctQuestionCount>=12).length+" / "+den+" 单元　我的达标进度 "+complete+" / "+den+" 单元"))}
      <div class="chapters">${chapters}</div>${note("同一单元完成 10 道不同首答即达标。复习不重复计入，动作和频率分别统计。翻前独立记录。")}</div>`,"map",reset);
    bind("source","heroView","pool","mode");
    root.querySelectorAll("[data-family]").forEach(a=>a.onclick=()=>{filter.topic="";filter.review="no";filter.count=10;});
  }
  function examples(){
    return pub.examples.map(e=>{
      const node=pub.nodes.find(n=>n.id===e.nodeId);
      return {familyId:"PF",street:"preflop",originTableSize:6,heroSeat:node.context.hero,hand:e.hand,
        questionId:"academy-v1."+e.id,modelHash:"academy-nl200-"+node.id,resultId:"academy-"+pub.source.updated,
        groupingVersion:"public-v1",nodeId:node.id,sourceKind:"public_example",curriculumNamespace:"public",
        resultVersion:pub.source.updated,syllabusVersion:C.version,status:"ready",gradingEligibility:"frequency_reference",
        topics:[],history:node.label+(node.context.opponent?" 2.5 BB，需跟注 1.5 BB":"，模型省略平跟"),
        actions:Object.entries(e.actions).filter(([,a])=>a.available).map(([action,a])=>({action,frequency:a.frequency,evBB:a.ev}))};
    });
  }
  async function chapter(f,seq,reset){
    const pf=f.id==="PF",{street,topic,heroView,mode,source,review}=filter;
    const all=pf?examples():source==="custom"?await P.listQuestions({familyId:f.id,street,heroView}):[];
    if(seq!==sequence)return;
    const group=pf||!topic?all:all.filter(q=>q.topics.includes(topic));
    const questions=review==="no"?group:S.review(state,group,mode,review==="original");
    const n=questions.length, p=S.progress(state,group,mode);
    const topics=Object.fromEntries(Object.entries(C.topics).filter(([k])=>k[0]===street[0].toUpperCase())
      .map(([k,v])=>[k,k+" · "+v+(!all.some(q=>q.topics.includes(k))?"（缺少对应节点）":"")]));
    const cfg={...filter,familyId:f.id};
    const title=pf?"翻前特训":f.title;
    const intro=pf?`<a class="product-button" href="index.html#map">进入 35 个翻前教学节点 →</a><h2>公开案例小练</h2>${note(pub.source.name+" · "+pub.source.model+" · 仅限公开手牌类别")}`:
      note(f.line+"。你在 "+f[heroView]+" · "+heroView+"。"+f.goal+"。")+
      tabs("heroView",{IP:"IP · "+f.IP,OOP:"OOP · "+f.OOP},heroView)+tabs("street",streets,street)+select("topic","课题",{"":"全部课题",...topics},topic);
    paint(`<div id="chapter"><a class="navlink" href="#map">← 选择章节</a><h1>${h(title)}</h1>${resume()}
      ${panel(intro+tabs("mode",modes,mode)+select("review","选题方式",{no:"常规练习",related:"重点复练 · 优先同主题新题",original:"重点复练 · 仅错题和收藏"},review)+
      (n?note(n+" 道可练 · "+p.distinct+" 道首答 · "+p.rounds+" 轮完成")+
        (n>=20?tabs("count",{"10":"10 题","20":"20 题"},String(filter.count)):"")+
        btn("start",(n<10?"案例小练":"开始练习")+" · "+Math.min(n,filter.count)+" 题",true):
        note(!all.length?"缺少标准桌范围，请切换到自定义本地模型。":!group.length?"当前视角缺少该课题的可达节点。":"当前筛选没有错题或收藏。")+btn("clear","清除筛选")))}
      ${note(p.diagnosis)}${pf?"":note("给定范围的本地解 · 自定义双人模型，不代表标准桌全范围策略。")}</div>`,"chapter",reset);
    bind("street","heroView","topic","mode","review","count");
    on("#clear",()=>{filter.topic="";filter.review="no";go("map");});
    const start=replace=>commit({type:"start",questions,mode,count:Number(filter.count),config:cfg,review:review!=="no",replace},()=>go("play"));
    on("#start",()=>{
      if(!S.ongoing(state))return start(false);
      paint("<h1>当前轮次尚未结束</h1>"+resume()+note("切换将归档已答记录，未答题不计分。")+btn("switch","归档并开始新一轮")+btn("cancel","取消"),"switch");
      on("#switch",()=>start(true));on("#cancel",()=>render());
    });
  }
  function cards(list){
    const suits={s:"♠",h:"♥",d:"♦",c:"♣"};
    return '<span class="cards">'+list.map(([r,s])=>`<span class="card ${s}">${h(r)}<i>${suits[s]}</i></span>`).join("")+"</span>";
  }
  function table(q){
    if(q.familyId==="PF")return panel("<strong>"+h(q.history)+"</strong><h2>"+h(q.hand)+"</h2>"+note(pub.source.model+" · 公开案例"));
    return `<section class="felt">
      <div class="heading"><span>对手 · ${family(q.familyId)[q.heroView==="IP"?"OOP":"IP"]}</span><span>剩余 ${q.otherBB} BB</span></div>
      <div class="board"><strong>底池 ${q.potBB} BB</strong>${cards(q.board)}</div>
      <div class="heading"><div>我 · ${h(q.heroSeat)} · ${q.heroView}<br>剩余 ${q.ownBB} BB</div>${cards(q.heroCards)}</div>
      </section><div class="line">${h(q.preflopLine)}<br>${h(q.history)}</div>
      <strong>${q.callBB?"需跟注 "+q.callBB+" BB":"本街无人下注"}</strong>`;
  }
  function frequency(q){
    const html=q.actions.map(({action})=>`<div class="freq"><span>${names[action]}</span>
      <input aria-label="${names[action]}频率滑条" type="range" min="0" max="100" value="0">
      <input aria-label="${names[action]}频率" type="number" inputmode="numeric" min="0" max="100" step="1" value="0">%</div>`).join("");
    return html+'<p id="total" role="status"></p>'+btn("submit","提交频率",true);
  }
  function bindInputs(){
    const fields=[...root.querySelectorAll("input[type=number]")];
    const values=()=>fields.map(f=>f.valueAsNumber);
    function update(){
      const sum=values().reduce((a,b)=>a+b,0);
      const ok=fields.every(f=>f.value!==""&&f.validity.valid);
      $("#total").textContent=ok?"合计 "+sum+"%"+(sum===100?"":sum>100?" · 超出 "+(sum-100)+"%":" · 还差 "+(100-sum)+"%"):"请输入 0 至 100 的整数";
      $("#submit").disabled=!ok||sum!==100;
    }
    fields.forEach(f=>{
      const slider=f.previousElementSibling;
      slider.oninput=()=>{f.value=slider.value;update();};
      f.oninput=()=>{slider.value=f.value;update();};
    });
    update();on("#submit",()=>submit(values()));
  }
  function submit(answer){commit({type:"submit",answer},()=>render(false));}
  function odds(f){return f==null?"—":f>0&&f<.001?"&lt;0.1%":(f*100).toFixed(1)+"%";}
  function scores(q,event){
    const freq=event?.mode==="frequency";
    return `<table><thead><tr><th>动作</th>${freq?"<th>填写</th>":""}<th>参考</th><th>EV (BB)</th>${freq?"<th>差值</th>":""}</tr></thead><tbody>`+
      q.actions.map((a,i)=>`<tr><th>${names[a.action]}</th>${freq?"<td>"+Math.round(event.answer[i]*100)+"%</td>":""}
        <td>${odds(a.frequency)}</td><td>${Number.isFinite(a.evBB)?a.evBB.toFixed(2):"—"}</td>
        ${freq?"<td>"+event.grade.differences[i].toFixed(1)+"</td>":""}</tr>`).join("")+"</tbody></table>";
  }
  const identity=q=>new URLSearchParams({questionId:q.questionId,resultId:q.resultId,modelHash:q.modelHash,
    nodeId:q.nodeId,heroSeat:q.heroSeat,heroCards:q.heroCards?.join("")||q.hand,groupingVersion:q.groupingVersion}).toString();
  function evidence(q){
    return (q.familyId==="PF"?note(pub.source.name+" · "+pub.source.rake+" 未独立验证源解。"):
      note(q.limitations.join(" "))+note("平均策略 · "+q.quality.iterations+" 次迭代 · 根节点可利用度 "+q.quality.exploitabilityBB.toFixed(5)+" BB/手。当前信息集到达权重 "+q.actualInfosetReach.toPrecision(4)+"。")+
      note("EV 为从当前决定起，按固定后续策略计算的增量价值。动作按方向合并，教学容差 0.02 BB。"))+
      note("频率显示有舍入，合计可能偏离 100%。缺失值以 — 表示。")+note("结果 "+q.resultId.slice(0,12)+" · "+q.groupingVersion);
  }
  function feedback(event,last,archived=false){
    const {grade:g,question:q,mode,answer}=event;
    return `<section class="product-panel" ${archived?"":'id="feedback" aria-live="polite" tabindex="-1"'}><h2>${h(g.label)}</h2>
      ${note((event.review?"复习 · ":"")+(mode==="action"?"你的选择 · "+names[answer]:"接近度 "+g.similarity.toFixed(2)+"% · 差值单位为百分点"))}
      ${scores(q,event)}${note(g.reason)}
      ${archived?"":row(btn("next",last?"查看总结":"下一题",true)+btn("favorite",state.favorites.includes(q.questionId)?"已收藏":"收藏"))}
      <details><summary>查看依据</summary>${evidence(q)}</details>
      ${stale(q)?note("旧模型已不可用，保留原始答题快照。"):`<a class="navlink" ${archived?"":'id="learn"'} href="#learn&${h(identity(q))}">查看策略 →</a>`}</section>`;
  }
  async function learn(seq){
    const key=location.hash.slice(7), params=new URLSearchParams(key), id=params.get("questionId");
    const q=examples().find(x=>x.questionId===id)||await P.getQuestion(id);
    if(seq!==sequence)return;
    paint('<h1>同源策略</h1>'+(q&&identity(q)===key?"<h2>"+h(describe(q))+"</h2>"+table(q)+panel(scores(q)+evidence(q)):note("对应模型或手牌版本不可用。"))+
      btn("back","返回练习",true),"learn");
    on("#back",()=>history.length>1?history.back():go("play"));
  }
  function play(reset){
    const r=state.round;
    if(!r)return map(reset);
    if(!S.ongoing(state))return summary(r);
    const q=r.questions[r.index],e=r.answers[r.index],freq=r.mode==="frequency";
    const intro=`<div class="heading"><a href="#map" class="navlink">← 存档返回</a><b id="progress">第 ${r.index+1} / ${r.count} 题</b></div>
      <h1>${h(describe(q))}</h1>${note((r.review?"重点复练 · ":"")+modes[r.mode]+(q.familyId==="PF"?" · 公开案例":" · 给定范围的本地解"))}`;
    const answer=freq?frequency(q):row(q.actions.map(a=>`<button class="product-button" data-move="${a.action}">${names[a.action]}</button>`).join(""));
    paint(intro+table(q)+(e?feedback(e,r.index===r.count-1):stale(q)?note("旧模型已不可用，请结束本轮，已答记录会保留。"):
      `<div id="answer">${answer}</div>`+(r.index+1<r.count||r.reserve.length?btn("skip","跳过"):""))+
      (!e?btn("end","结束本轮"):""),"play",reset);
    for(const b of root.querySelectorAll("[data-move]")) b.onclick=()=>submit(b.dataset.move);
    if($("#submit"))bindInputs();
    on("#skip",()=>commit({type:"skip"},()=>render()));
    on("#next",()=>commit({type:"next"},()=>render()));
    on("#favorite",()=>commit({type:"favorite"},()=>{$("#favorite").textContent=state.favorites.includes(q.questionId)?"已收藏":"收藏";}));
    on("#end",()=>{
      paint("<h1>结束本轮？</h1>"+note("保留已答记录。本轮未完成，未答题不计分。")+row(btn("end-confirm","结束并归档")+btn("keep","继续练习",true)),"switch");
      on("#end-confirm",()=>commit({type:"end"},()=>go("map")));on("#keep",()=>render());
    });
    if(e){$("#feedback").focus({preventScroll:true});$("#feedback").scrollIntoView({block:"nearest"});}
  }
  function summary(r){
    const s=S.summary(r);
    paint('<h1 id="summary">本轮完成</h1>'+note((r.review?"重点复练 · ":"")+modes[r.mode]+" · 已答 "+s.answered+" 题")+
      panel(r.mode==="action"?`可评分 ${s.gradable} 题 · 策略内 ${s.accepted} · 接近等价 ${s.equivalent} · 需复练 ${s.loss}`:
        "平均接近度 "+s.similarity.toFixed(2)+"% · 精度内匹配 "+s.matched+" 题"+note(s.bias))+
      (s.weakTopic?note("建议复练 · "+C.topics[s.weakTopic]):"")+row(btn("again","再练一轮",true)+btn("return","返回地图")),"summary");
    on("#again",()=>{Object.assign(filter,r.config);go("chapter="+r.questions[0].familyId);});on("#return",()=>go("map"));
  }
  function records(){
    paint('<h1>练习记录</h1>'+resume()+note("已完成 "+state.archives.filter(a=>a.reason==="completed").length+" 轮 · 收藏 "+state.favorites.length+" 题")+
      [...state.events].reverse().map((e,i)=>`<details><summary>${h(describe(e.question))} · ${h(e.question.hand||e.question.heroCards.join(" "))} · ${h(e.grade.label)}</summary>
      ${note(new Date(e.time).toLocaleString())}${feedback(e,false,true)}<button class="product-button" data-retry="${i}">复练这个单元</button></details>`).join(""),"records");
    root.querySelectorAll("[data-retry]").forEach(b=>b.onclick=()=>{
      const e=state.events.at(-1-Number(b.dataset.retry)),q=e.question;
      const review=S.review(state,[q],e.mode,true).length?"related":"no";
      Object.assign(filter,{heroView:q.heroView||"IP",mode:e.mode,street:q.street==="preflop"?"river":q.street,topic:"",review,source:"custom",count:10});
      go("chapter="+q.familyId);
    });
  }
  async function render(reset=true){
    const seq=++sequence,hash=location.hash.slice(1);
    $("#error").hidden=true;
    try{
      if(hash==="play")play(reset);
      else if(hash==="records")records();
      else if(hash.startsWith("learn&"))await learn(seq);
      else if(hash.startsWith("chapter=")&&family(hash.slice(8)))await chapter(family(hash.slice(8)),seq,reset);
      else map(reset);
    }catch(e){error(e);}
  }
  S.read().then(saved=>{
    state=saved;render();
    addEventListener("hashchange",()=>render());
    addEventListener("pageshow",e=>{if(e.persisted) S.read().then(s=>{state=s;render();}).catch(error);});
  }).catch(error);
})();
