(() => {
  "use strict";
  const {hands,modes}=PreflopRanges;
  const {positions,heroOptions,opponentOptions,recommend}=PreflopLibrary;
  const {getSpot}=StrategyData;
  const byId=id=>document.getElementById(id);
  const $=id=>byId("preflop-"+id);
  const hero=$("hero"),opponent=$("opponent"),grid=$("matrix"),table=$("table");
  const names={
    UTG:["枪口位","翻前第一个行动，身后玩家最多"],
    "UTG+1":["枪口后第一位","紧随 UTG 行动"],
    "UTG+2":["枪口后第二位","在 UTG 后第二个行动"],
    LJ:["中间位","在 HJ 前行动"],HJ:["劫位","在 CO 前行动"],
    CO:["关煞位","庄家右侧，在 BTN 前行动"],BTN:["庄家位","翻后通常最后行动"],
    SB:["小盲位","已投入半个大盲，翻后通常先行动"],
    BB:["大盲位","已投入一个大盲，翻前首轮最后行动"]
  };
  const labels={raise:"加注",threeBet:"再加注",fourBet:"再加注",call:"跟注",fold:"弃牌"};
  const cells=hands.map((hand,i)=>{
    if(i%13===0) grid.append(Object.assign(document.createElement("div"),{role:"row"}));
    const n=document.createElement("button");
    n.className="preflop-cell";
    n.setAttribute("role","gridcell");
    n.dataset.hand=n.textContent=hand;
    grid.lastChild.append(n);
    n.onclick=()=>choose(i);
    n.onkeydown=e=>{
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowDown:13,ArrowUp:-13}[e.key];
      if(!delta)return;
      e.preventDefault();
      if(cells[i+delta]){choose(i+delta);cells[i+delta].focus();}
    };
    return n;
  });
  let size,mode,spot,range,selected;
  const search=$("search"), choices=byId("hand-options");
  const options=hands.map((hand,i)=>{
    const button=document.createElement("button");
    button.textContent=hand;
    button.onclick=()=>choose(i);
    choices.append(button);
    return button;
  });
  function filterHands(){
    const query=search.value.trim().toUpperCase().replace(/10/g,"T");
    let count=0;
    options.forEach((button,i)=>{
      button.hidden=!hands[i].toUpperCase().includes(query);
      if(!button.hidden)count++;
    });
    byId("hand-count").textContent=count?count+" 种手牌 · s 同花，o 不同花":"没有匹配手牌，请清空搜索或更换点数。";
  }
  search.oninput=filterHands;
  filterHands();
  function describe(a){
    if(!a)return "暂无教学参考";
    if(!a.reachable)return "未开池 · 此处不适用";
    return "首选 "+labels[a.primary]+"　可选 "+(a.low.map(m=>labels[m]).join("、")||"无");
  }
  function choose(i){
    selected=i;
    const hand=hands[i],a=range[i];
    cells.forEach((n,j)=>{
      n.tabIndex=j===i?0:-1;
      options[j].setAttribute("aria-pressed",String(j===i));
      n.setAttribute("aria-selected",String(j===i));
    });
    byId("hand-selection").textContent=hand+" · "+describe(a);
    $("identity").textContent=hand+" · "+(hand.length===2?"口袋对子":hand[0]+"、"+hand[1]+(hand.endsWith("s")?" 同花":" 不同花"));
    $("summary").textContent=hand+"　"+describe(a);
    $("reason").textContent=a?PreflopAdvice.explain(spot,hand,a).replace("低频再加注","选择再加注").replace("偶尔可","可").replace("偶尔","可"):"该局面尚无可用数据。";
    history.replaceState({...history.state,campChart:{size,mode,hand,hero:hero.value,opponent:opponent.value}},"");
  }
  function set(select,options,wanted){
    select.replaceChildren(...options.map(p=>new Option(p+" "+names[p][0],p)));
    if(options.includes(wanted))select.value=wanted;
  }
  function drawSeats(legal){
    const order=positions[size],start=order.indexOf("BTN");
    table.dataset.size=size;
    table.replaceChildren(...[...order.slice(start),...order.slice(0,start)].map((p,i)=>{
      const n=document.createElement("button"),angle=2*Math.PI*i/size;
      n.style.left=50+39*Math.sin(angle)+"%";
      n.style.top=50-41*Math.cos(angle)+"%";
      n.disabled=!legal.includes(p);
      n.dataset.position=p;
      n.dataset.role=p===hero.value?"hero":p===opponent.value?"villain":"";
      n.textContent=(n.dataset.role==="hero"?"我 ":n.dataset.role?"对 ":"")+(p==="BTN"?"D ":"")+p+"\n"+names[p][0];
      n.title=names[p][1]+(n.disabled?"。"+byId("seat-rule").textContent:"");
      n.onclick=()=>{hero.value=p;refresh();table.querySelector('[data-position="'+p+'"]').focus({preventScroll:true});};
      return n;
    }));
  }
  function refresh(h=hero.value,v=opponent.value){
    const legal=heroOptions(size,mode);
    set(hero,legal,legal.includes(h)?h:"BTN");
    h=hero.value;
    const others=opponentOptions(size,mode,h);
    set(opponent,others,others.includes(v)?v:mode==="vsOpen"?others.at(-1):"BB");
    v=opponent.value;
    $("opponent-field").hidden=mode==="open";
    document.querySelectorAll("[data-mode],[data-size]:is(button)").forEach(n=>
      n.setAttribute("aria-pressed",String(n.dataset.mode===mode||Number(n.dataset.size)===size)));
    byId("seat-rule").textContent={open:"前面全弃时 BB 已赢得盲注，无需开池。",vsOpen:"UTG 前面无人可以开池。",vsThreeBet:"BB 无人入池时不能开池后再面对加注。"}[mode];
    drawSeats(legal);
    spot=getSpot(size,mode,h,v);
    const source=StrategyData.teachingSource(spot);
    grid.dataset.datasetId=source.datasetId;
    grid.dataset.datasetVersion=source.datasetVersion;
    grid.dataset.quality=source.qualityStatus;
    $("line").textContent=(mode==="open"?"前面全弃 → "+h:mode==="vsOpen"?v+" 开池 → "+h:h+" 开池 → "+v+" 再加注")+" · 100 BB · 位置图";
    byId("role-note").textContent=h+" "+names[h][1]+(v?"。"+v+" "+names[v][1]+"。翻后我"+(spot.inPosition?"有位置，后行动":"先行动"):"");
    range=hands.map(hand=>recommend(spot,hand));
    cells.forEach((n,i)=>{
      const a=range[i];
      n.dataset.mark=!a?"missing":a.reachable?a.primary:"outside";
      n.classList.toggle("alternative",!!a?.low?.length);
      n.setAttribute("aria-label",hands[i]+" "+describe(a));
      options[i].setAttribute("aria-label",n.getAttribute("aria-label"));
    });
    $("practice").hidden=!spot.training;
    $("practice-note").hidden=spot.training;
    if(spot.training)$("practice").href="../training/index.html#"+new URLSearchParams({mode,hero:h,...(v?{opponent:v}:{})});
    else $("practice").removeAttribute("href");
    choose(selected);
  }
  function load(){
    const params=new URLSearchParams(location.hash.slice(1));
    const state=history.state?.campChart||Object.fromEntries(params);
    size=Number(state.size)===9?9:6;
    mode=Object.hasOwn(modes,state.mode)?state.mode:"open";
    selected=hands.indexOf(hands.includes(state.hand)?state.hand:"AKs");
    byId("legacy-note").hidden=!(state.datasetId||state.nodeId||[...params.keys()].some(k=>/dataset|source|node|public|import|example/i.test(k)));
    const training=params.get("from")==="training";
    $("home").textContent=training?"返回训练":"返回首页";
    $("home").href=training?"../training/index.html":"../index.html";
    refresh(state.hero||"BTN",state.opponent||"");
  }
  hero.onchange=opponent.onchange=()=>refresh();
  document.querySelectorAll("button[data-size]").forEach(n=>n.onclick=()=>{size=Number(n.dataset.size);refresh();});
  document.querySelectorAll("[data-mode]").forEach(n=>n.onclick=()=>{mode=n.dataset.mode;refresh();});
  window.addEventListener("hashchange",load);
  load();
})();
