(() => {
  "use strict";
  const {version,hands,modes}=PreflopRanges;
  const {positions,heroOptions,opponentOptions,getSpot,recommend,coverage}=PreflopLibrary;
  const numeric=PreflopStrategyData, published=PreflopPublicExamples;
  const $=id=>document.getElementById("preflop-"+id);
  const mode=$("mode"),hero=$("hero"),opponent=$("opponent"),hand=$("hand"),action=$("action"),frequency=$("frequency");
  const compare=$("compare-opponent"),table=$("table"),search=$("search"),sourceSelect=$("source-select"),nodeSelect=$("node-select");
  const route=new URLSearchParams(location.hash.slice(1)),saved=history.state?.campChart||{};
  const explicitRoute=["mode","hero","opponent","hand","size"].some(key=>route.has(key));
  const firstPublic=!Object.hasOwn(saved,"datasetId")&&!explicitRoute;
  const sizes=[...document.querySelectorAll(".preflop-size button")];
  const labels={raise:"加注",threeBet:"加注",fourBet:"加注",call:"跟注",fold:"弃牌"};
  const bands={high:"首选",low:"备选",avoid:"不建议"};
  const colors={fold:"#306e95",call:"#278574",raise:"#b85c65"};
  const outside="此牌不在该位置此前开池范围。";
  const repository=numeric.createRepository();
  let size=firstPublic?6:Number(saved.size||route.get("size"))===9?9:6;
  let datasetId=saved.datasetId??(firstPublic?"@public":"");
  let nodeId=saved.nodeId||(firstPublic?"bb-vs-btn":"");
  let preferredRules=saved.datasetRules||null;
  let datasets=[],selectedDataset=null,selectedNode=null,details=new Map(),spot=null,range=[],previousMode;
  let importing=false,storageReady=false,datasetRevision=0,uiRevision=0;
  function setOptions(select,values,preferred) {
    select.replaceChildren(...values.map(([value,label])=>new Option(label,value)));
    if(values.some(([value])=>value===preferred))select.value=preferred;
  }
  const selectedOr=(legal,value,fallback)=>legal.includes(value)?value:fallback;
  const normalMove=move=>["raise","threeBet","fourBet"].includes(move)?"raise":move;
  function contextText(context) {
    return context.tableSize+" 人桌 · "+context.hero+(context.opponent?" 对 "+context.opponent:"")+" · "+
      ({open:"主动开池",vsOpen:"面对开池",vsThreeBet:"面对 3-bet"}[context.mode]);
  }
  function rulesKey(node) {
    const c=node.context;
    return JSON.stringify([c.tableSize,c.effectiveStackBB,c.smallBlindBB,c.bigBlindBB,c.anteBB,c.straddleBB,
      c.rake?.type,c.rake?.percent,c.rake?.capBB,c.rake?.noFlopNoDrop,c.openingPolicy]);
  }
  function remember() {
    uiRevision++;
    history.replaceState({...history.state,campChart:{size,mode:mode.value,hero:hero.value,opponent:opponent.value,
      compare:compare.value,hand:hand.value,action:action.value,frequency:frequency.value,search:search.value,
      datasetId,nodeId,datasetRules:preferredRules}},"");
  }
  function updateSources() {
    const options=[["","内置教学参考 · 暂无频率 / EV"],["@public","公开案例 · 5 个手牌实例"],...datasets.map(data=>[data.id,data.label])];
    setOptions(sourceSelect,options,datasetId);
    if(!options.some(([id])=>id===datasetId)&&storageReady){datasetId="";nodeId="";preferredRules=null;sourceSelect.value="";}
    $("remove-data").disabled=!datasets.some(data=>data.id===datasetId)||importing;
  }
  function resolveData(wanted={}) {
    selectedDataset=datasets.find(data=>data.id===datasetId)||null;
    const query={tableSize:size,mode:mode.value,hero:hero.value,opponent:opponent.value||null};
    const candidates=datasetId==="@public"?published.matchingNodes(query):selectedDataset?numeric.matchingNodes(selectedDataset,query):[];
    const requested=wanted.nodeId??nodeId;
    let next=candidates.find(node=>node.id===requested);
    if(!next&&candidates.length===1&&(datasetId==="@public"||!preferredRules||rulesKey(candidates[0])===preferredRules))next=candidates[0];
    selectedNode=next||null;nodeId=selectedNode?.id||"";
    if(selectedNode&&selectedDataset)preferredRules=rulesKey(selectedNode);
    const options=candidates.map(node=>[node.id,node.label+" · "+node.context.effectiveStackBB+" BB"]);
    if(!selectedNode)options.unshift(["",candidates.length?"选择具体节点与条件":"当前位置暂无匹配节点"]);
    setOptions(nodeSelect,options,nodeId);nodeSelect.disabled=candidates.length===0;
    $("node-field").hidden=!datasetId;
    details=new Map();
    if(selectedNode)for(const card of hands)details.set(card,datasetId==="@public"?published.handDetail(nodeId,card):numeric.handDetail(selectedDataset,nodeId,card));
    $("data-label").textContent=datasetId==="@public"?"公开案例 · 部分覆盖":datasetId?"已导入策略":"教学参考";
    $("public-quick").hidden=datasetId!=="@public";
    $("remove-data").disabled=!selectedDataset||importing;
  }
  function changeHand(card,clearSearch=true) {
    hand.value=card;
    if(clearSearch){search.value="";search.removeAttribute("aria-invalid");}
    selectHand();remember();
  }
  const cells=hands.map((card,index)=>{
    const button=document.createElement("button");button.type="button";button.className="preflop-cell";button.dataset.hand=card;
    const name=document.createElement("span"),marker=document.createElement("b");name.textContent=card;marker.setAttribute("aria-hidden","true");button.append(name,marker);
    button.onclick=()=>changeHand(card);
    button.onkeydown=event=>{
      const offset={ArrowUp:-13,ArrowDown:13,ArrowLeft:-1,ArrowRight:1}[event.key];
      if(offset===undefined)return;event.preventDefault();const next=cells[index+offset];
      if(next){changeHand(next.dataset.hand);next.focus();}
    };
    $("matrix").append(button);return button;
  });
  function explanation(selected,card,advice) {
    if(!advice.reachable)return outside;
    return PreflopAdvice.explain(selected,card,advice).replaceAll("低频再加注","备选再加注")
      .replaceAll("偶尔可加注","也可考虑加注").replaceAll("偶尔跟注","也可考虑跟注").replaceAll("偶尔再加注","也可考虑再加注");
  }
  function drawValues() {
    const detail=details.get(hand.value);
    for(const row of $("numeric-actions").children) {
      const kind=row.dataset.action;
      const result=detail?.actions[kind]||{available:datasetId?true:!(mode.value==="open"&&kind==="call"),frequency:null,ev:null};
      const frequencyCell=row.querySelector('[data-field="frequency"]'),evCell=row.querySelector('[data-field="ev"]');
      frequencyCell.textContent=result.frequency===null?"—":(result.frequency*100).toFixed(1)+"%";
      evCell.textContent=result.ev===null?"—":result.ev.toFixed(2);
      frequencyCell.title=result.frequency===null?"暂无数值":String(result.frequency*100)+"%";
      evCell.title=result.ev===null?"暂无数值":String(result.ev)+" BB";
      row.dataset.available=String(result.available);
      row.querySelector('[data-field="availability"]').textContent=!result.available?"当前不可选":detail?.status==="unreachable"?"未到达此节点":
        result.frequency===null?"暂无数据":result.ev===null?"EV 暂缺":"";
    }
    let note;
    if(datasetId==="@public")note=!selectedNode?"公开案例未覆盖当前节点。可使用上方的案例快捷入口。":
      detail?.status==="available"?"公开案例 · 沿用原文频率与 EV，其他未收录手牌显示 —。":
      "原文未公布这手牌在此节点的频率与 EV；— 不代表 0%。";
    else if(datasetId)note=!selectedNode?"尚未选中条件匹配的数据节点；不会使用其他位置的数值。":
      detail?.status==="unreachable"?"导入数据中，这类手牌的到达权重为 0，频率和 EV 不适用。":
      "已导入策略 · 频率按该手牌的节点到达权重聚合，EV 单位为 BB。";
    else note="内置教学范围只有首选与备选，尚无求解频率和 EV；下方教学参考与数值分开显示。";
    $("value-status").textContent=note;
  }
  function selectHand() {
    const index=hands.indexOf(hand.value),advice=range[index];
    for(const [cellIndex,button] of cells.entries()){const selected=cellIndex===index;button.setAttribute("aria-pressed",String(selected));button.tabIndex=selected?0:-1;}
    $("summary").firstElementChild.textContent=hand.value;
    $("summary").lastElementChild.textContent=datasetId?(details.get(hand.value)?.status==="available"?"频率与 EV 见下方动作面板":"当前手牌暂无数值"):
      advice?.reachable?["首选 "+labels[advice.primary],...advice.low.map(move=>"备选 "+labels[move])].join("　"):spot?outside:"此节点暂无教学范围";
    $("tiers").replaceChildren();$("reason").textContent="";
    if(spot&&advice){
      $("reason").textContent=explanation(spot,hand.value,advice);
      if(advice.reachable)for(const move of [advice.primary,...advice.low,...spot.actions.filter(move=>advice.tiers[move]==="avoid")]){
        const item=document.createElement("li");item.dataset.action=move;item.dataset.tier=advice.tiers[move];item.textContent=bands[advice.tiers[move]]+" "+labels[move];$("tiers").append(item);
      }
    }
    drawValues();renderComparison();
    for(const button of $("public-quick").children)button.setAttribute("aria-pressed",String(button.dataset.hand===hand.value&&button.dataset.node===nodeId));
  }
  function trainingLink(selected) {const params=new URLSearchParams({mode:selected.mode,hero:selected.hero});if(selected.opponent)params.set("opponent",selected.opponent);return "../training/index.html#"+params;}
  function renderComparison() {
    const cards=$("compare-cards");cards.replaceChildren();if($("compare").hidden||!spot)return;
    const other=getSpot(size,spot.mode,spot.hero,compare.value);
    for(const side of [spot,other]){
      const advice=recommend(side,hand.value),card=document.createElement("article"),title=document.createElement("h3"),line=document.createElement("p"),move=document.createElement("strong"),reason=document.createElement("p"),link=document.createElement("a");
      title.textContent=hand.value+" · 对 "+side.opponent;line.className="compare-line";line.textContent=contextText({tableSize:size,...side});
      move.textContent=advice.reachable?labels[advice.primary]:"未开池";reason.textContent=explanation(side,hand.value,advice);link.href=trainingLink(side);link.textContent="练对 "+side.opponent+" →";
      card.append(title,line,move,reason,link);cards.append(card);
    }
  }
  function paintCoverage() {
    $("coverage").replaceChildren();if(!spot)return;
    const {counts,total}=coverage(spot,range),heading=document.createElement("p");
    heading.textContent="首选覆盖率 · "+(spot.mode==="vsThreeBet"?"此前开池范围 ":"完整起手牌 ")+total+" 组合";
    const items=spot.actions.map(move=>{const item=document.createElement("span");item.dataset.move=normalMove(move);item.textContent=labels[move]+" "+(100*counts[move]/total).toFixed(1)+"%";item.title=counts[move]+" / "+total+" 组合";return item;});
    $("coverage").append(heading,...items);
  }
  function paintMatrix() {
    const all=action.value==="all";frequency.disabled=all||!!datasetId;
    document.querySelector(".preflop-filters").hidden=!!datasetId||!spot;
    $("key").textContent=datasetId?(selectedNode?"蓝 Fold · 绿 Call · 红 Raise；色块按所选数据频率分配，灰色表示尚无数据。":"当前节点暂无数值。灰色不表示弃牌，也不表示 0%。"):
      all?"加＝加注 · 跟＝跟注 · 弃＝弃牌 · —＝此前未开池。细条标示备选，不表示求解概率。":"● 首选 · ◐ 备选 · —＝此前未开池";
    for(const [index,button] of cells.entries()) {
      button.style.removeProperty("background");button.dataset.alt="";
      let mark="missing",symbol="",description="暂无策略数据";
      if(datasetId){
        const detail=details.get(hands[index]);
        if(detail?.status==="available"){
          mark="numeric";let from=0;const stops=[];
          for(const kind of ["fold","call","raise"]){const percent=(detail.actions[kind].frequency||0)*100;if(percent>0){stops.push(colors[kind]+" "+from+"% "+(from+percent)+"%");from+=percent;}}
          if(stops.length)button.style.background="linear-gradient(to right,"+stops.join(",")+")";
          description=["fold","call","raise"].filter(kind=>detail.actions[kind].available).map(kind=>kind+" "+(detail.actions[kind].frequency*100).toFixed(1)+"%").join("，");
        }else if(detail?.status==="unreachable"){mark="outside";symbol="—";description="此节点到达权重为 0";}
      }else if(spot){
        const advice=range[index];mark="unmatched";
        if(!advice.reachable){mark="outside";symbol="—";}
        else if(all){mark=normalMove(advice.primary);symbol={raise:"加",call:"跟",fold:"弃"}[mark];button.dataset.alt=normalMove(advice.low[0])||"";}
        else {const tier=advice.tiers[action.value];if(tier!=="avoid"&&(frequency.value==="both"||frequency.value===tier)){mark=tier;symbol=tier==="high"?"●":"◐";}}
        description=advice.reachable?"首选"+labels[advice.primary]+advice.low.map(move=>"，备选"+labels[move]).join(""):outside;
      }
      button.dataset.mark=mark;button.lastElementChild.textContent=symbol;button.setAttribute("aria-label",hands[index]+" "+description);
    }
  }
  function paintTable() {
    if(table.dataset.size!==String(size)){
      table.dataset.size=size;table.replaceChildren(...positions[size].map(position=>{
        const seat=document.createElement("button");seat.type="button";seat.dataset.position=position;seat.textContent=position;
        seat.onclick=()=>{if(!heroOptions(size,mode.value).includes(position))mode.value=position==="BB"?"vsOpen":"open";changeSpot({hero:position,opponent:position==="BB"?"SB":opponent.value});remember();};return seat;
      }));
    }
    for(const seat of table.children){const position=seat.dataset.position;seat.setAttribute("aria-pressed",String(position===hero.value));seat.dataset.role=position===hero.value?"hero":position===opponent.value?"opponent":"";seat.setAttribute("aria-label",position+(seat.dataset.role==="opponent"?"，对手位置":""));}
    for(const button of sizes)button.setAttribute("aria-pressed",String(Number(button.dataset.size)===size));
  }
  function paintMetadata() {
    const fields=[];
    if(datasetId==="@public"){
      fields.push(["类型","公开案例，非完整范围；只展示原文明确公布的数值"],["来源",published.source.name+" · 更新 "+published.source.updated],["原文",published.source.url],["模型",published.source.model],["抽水",published.source.rake],["EV",published.source.ev],["覆盖",published.source.scope],["位置映射",published.source.note]);
      if(selectedNode)fields.push(["当前节点",contextText(selectedNode.context)],["原模型尺度","开池累计 "+selectedNode.openToBB+" BB；加注累计 "+selectedNode.raiseToBB+" BB。仅描述数据条件，不是加注建议。"]);
    }else if(selectedDataset){
      const data=selectedDataset;
      fields.push(["来源",data.source.name+" · "+data.source.solver+" "+data.source.solverVersion],["出处",data.source.origin],["许可",data.source.license],["生成时间",data.source.generatedAt],["导入检查","已检查结构与节点条件；未独立验证求解器结果的正确性"]);
      if(selectedNode){
        const c=selectedNode.context;
        fields.unshift(["当前节点",contextText(c)],["筹码与盲注",c.effectiveStackBB+" BB；0.5 / 1 BB，无前注、无 straddle"],["抽水",c.rake.type==="none"?"无抽水":c.rake.percent+"%，封顶 "+c.rake.capBB+" BB；"+(c.rake.noFlopNoDrop?"未见翻牌不抽水":"按所列模型抽水")]);
        fields.push(["此前行动",c.history.map(item=>item.position+" "+(item.action==="fold"?"弃牌":"加注累计 "+item.toBB+" BB")).join(" → ")||"尚无人行动"],["行动树",selectedNode.actions.map(item=>item.kind+(item.toBB===null?"":"（累计 "+item.toBB+" BB）")).join("；")],["到达权重","每个节点显式包含 1326 个物理组合；同类手牌按到达该节点的权重聚合"],["EV 定义","以 BB 表示当前决策后的增量收益；已投入筹码为沉没成本，Fold EV 为 0"],["EV 聚合","有正频率时按到达权重 × 动作频率计算条件 EV；多种 Raise 尺寸合并。正权重贡献的 EV 缺失则显示 —，不重新归一化剩余值"],["零频动作","单一动作有完整 EV 时按到达权重展示；多尺度 Raise 总频率为 0 时无唯一混合 EV，显示 —。不同动作的条件 EV 不用于自动判定最优动作"]);
      }else fields.push(["当前节点","未匹配；尚无可显示的频率或 EV"]);
    }else if(spot){
      const data=spot.metadata,sizing=["开池累计 "+spot.openTo+" BB"];
      if(spot.threeBetTo)sizing.push("3-bet 累计 "+spot.threeBetTo+" BB");if(spot.mode==="vsThreeBet")sizing.push("4-bet 累计 "+spot.raiseTo+" BB");
      fields.push(["当前场景",contextText({tableSize:size,...spot})],["规则",data.effectiveStack+" · "+data.forcedBets+" · "+data.rake],["模型尺度",sizing.join(" · ")+"（仅为数据条件）"],["来源",data.source+" · "+data.version],["许可",data.license],["模型条件",data.limitations],["数值边界","教学首选/备选不是动作概率，组合覆盖率不是单手牌频率。当前未提供 EV。"]);
    }else fields.push(["当前场景","该位置的教学节点尚未收录"],["数值边界","尚无匹配的频率或 EV，不使用其他节点代替"]);
    $("metadata").replaceChildren(...fields.flatMap(([key,value])=>{const term=document.createElement("dt"),description=document.createElement("dd");term.textContent=key;description.textContent=value;return [term,description];}));
  }
  function changeSpot(wanted={}) {
    const open=mode.value==="open",facing=mode.value==="vsOpen",heroSeats=heroOptions(size,mode.value);
    setOptions(hero,heroSeats.map(position=>[position,position]),selectedOr(heroSeats,wanted.hero??hero.value,"BTN"));
    const rivals=opponentOptions(size,mode.value,hero.value);
    setOptions(opponent,rivals.map(position=>[position,position]),selectedOr(rivals,wanted.opponent??opponent.value,facing&&hero.value!=="BB"?"UTG":rivals.at(-1)));
    $("opponent-field").hidden=open;$("opponent-label").textContent=facing?"开池者":"3-bet 者";
    const previousRaise=modes[previousMode]?.[0],filter=action.value===previousRaise?modes[mode.value][0]:action.value;
    setOptions(action,[["all","全部首选"],...modes[mode.value].map(move=>[move,labels[move]])],wanted.action??filter);previousMode=mode.value;
    spot=getSpot(size,mode.value,hero.value,opponent.value);range=spot?hands.map(card=>recommend(spot,card)):[];
    resolveData(wanted);paintTable();
    $("line").textContent=contextText({tableSize:size,mode:mode.value,hero:hero.value,opponent:open?null:opponent.value});
    $("current-conditions").textContent=datasetId==="@public"?"公开案例 · NL200 GG · 100 BB · 具体抽水参数未公布":selectedNode?
      selectedNode.context.effectiveStackBB+" BB · "+(selectedNode.context.rake.type==="none"?"无抽水":"含抽水模型"):datasetId?"请核对所选节点条件":"100 BB · 无前注 · 抽水未建模";
    const practice=$("practice");practice.removeAttribute("href");practice.hidden=!!datasetId||!spot?.training;
    if(!practice.hidden)practice.href=trainingLink(spot);
    $("practice-note").hidden=size!==9||!!datasetId;$("teaching").hidden=!!datasetId||!spot;
    $("range-content").hidden=$("detail").hidden=$("search-field").hidden=false;
    if("inert" in $("range-content"))$("range-content").inert=false;
    $("unavailable").hidden=datasetId?!!selectedNode:!!spot;
    $("unavailable").textContent=datasetId?"当前条件没有匹配节点。可以选择其他位置、公开案例，或导入对应数据。":"该场景暂未收录。矩阵与动作面板保留，暂无数值的地方显示 —。";
    $("version").textContent=spot?.metadata.version||(size===6?version:"—");
    const alternatives=rivals.filter(position=>position!==opponent.value&&getSpot(size,mode.value,hero.value,position));
    $("compare").hidden=!!datasetId||!spot||alternatives.length===0;
    setOptions(compare,alternatives.map(position=>[position,position]),selectedOr(alternatives,wanted.compare??compare.value,alternatives.at(-1)));
    paintCoverage();paintMetadata();paintMatrix();selectHand();
  }
  function showImportStatus(message,error=false) {
    $("import-status").textContent=message;$("import-status").dataset.error=String(error);$("import-manager").open=true;
  }
  async function importFile() {
    if(importing)return;const file=$("import-file").files[0];if(!file)return;
    importing=true;$("import-trigger").disabled=true;$("import-file").disabled=true;$("remove-data").disabled=true;
    try{
      if(file.size>numeric.maxFileBytes)throw Error("文件超过 8 MB，请按节点拆分后导入。");
      showImportStatus("正在检查节点、频率与 EV…");
      let input;try{input=JSON.parse(await file.text());}catch(error){throw Error("文件不是有效 JSON，原数据已保留。");}
      const data=await repository.save(input);
      datasetRevision++;
      datasets=[...datasets.filter(item=>item.id!==data.id),data];datasetId=data.id;selectedDataset=data;preferredRules=null;
      const first=data.nodes[0];size=first.context.tableSize;mode.value=first.context.mode;nodeId=first.id;
      updateSources();changeSpot({hero:first.context.hero,opponent:first.context.opponent,nodeId:first.id});remember();
      showImportStatus("已保存「"+data.label+"」的 "+data.nodes.length+" 个完整节点。来源与条件可在下方展开查看。");
    }catch(error){showImportStatus(error.message||"导入失败，原数据已保留。",true);}
    finally{importing=false;$("import-trigger").disabled=false;$("import-file").disabled=false;$("import-file").value="";$("remove-data").disabled=!datasets.some(data=>data.id===datasetId);}
  }
  for(const example of published.examples){
    const button=document.createElement("button");button.type="button";button.textContent=example.label;button.dataset.example=example.id;button.dataset.hand=example.hand;button.dataset.node=example.nodeId;
    button.onclick=()=>{const node=published.nodes.find(item=>item.id===example.nodeId);datasetId="@public";size=node.context.tableSize;mode.value=node.context.mode;nodeId=node.id;preferredRules=null;hand.value=example.hand;updateSources();changeSpot({hero:node.context.hero,opponent:node.context.opponent,nodeId:node.id});remember();};$("public-quick").append(button);
  }
  hand.replaceChildren(...hands.map(card=>new Option(card,card)));
  hand.value=firstPublic?"KQs":selectedOr(hands,saved.hand||route.get("hand"),"99");
  mode.value=firstPublic?"vsOpen":selectedOr(Object.keys(modes),saved.mode||route.get("mode"),"open");
  frequency.value=selectedOr(["both","high","low"],saved.frequency,"both");search.value=saved.search||"";
  if(route.get("from")==="training"){
    const back=$("home");back.textContent="返回训练";back.href="../training/index.html";
    if(document.referrer.split("#")[0]===new URL(back.href).href)back.onclick=event=>{event.preventDefault();history.back();};
  }
  for(const button of sizes)button.onclick=()=>{size=Number(button.dataset.size);changeSpot();remember();};
  mode.onchange=opponent.onchange=()=>{changeSpot();remember();};
  hero.onchange=()=>{changeSpot({opponent:size===9&&mode.value==="vsOpen"&&hero.value==="BB"?"SB":opponent.value});remember();};
  action.onchange=frequency.onchange=()=>{paintMatrix();remember();};hand.onchange=()=>changeHand(hand.value);compare.onchange=()=>{renderComparison();remember();};
  sourceSelect.onchange=()=>{datasetId=sourceSelect.value;nodeId="";preferredRules=null;changeSpot();updateSources();remember();};
  nodeSelect.onchange=()=>{nodeId=nodeSelect.value;preferredRules=null;changeSpot({nodeId});remember();};
  search.oninput=event=>{const input=event.target.value.trim().toUpperCase(),card=hands.find(value=>value.toUpperCase()===input);event.target.setAttribute("aria-invalid",String(!!input&&!hands.some(value=>value.toUpperCase().startsWith(input))));if(card)changeHand(card,false);};
  $("import-trigger").onclick=()=>{$("import-manager").open=true;$("import-file").click();};$("import-file").onchange=importFile;
  $("remove-data").onclick=async()=>{
    if(!selectedDataset||importing)return;const removing=selectedDataset;
    try{await repository.remove(removing.id);datasetRevision++;datasets=datasets.filter(data=>data.id!==removing.id);datasetId="";nodeId="";preferredRules=null;updateSources();changeSpot();remember();showImportStatus("已移除本机导入的「"+removing.label+"」。内置教学与公开案例仍可使用。");}
    catch(error){showImportStatus(error.message,true);}
  };
  updateSources();changeSpot({hero:firstPublic?"BB":saved.hero||route.get("hero"),opponent:firstPublic?"BTN":saved.opponent||route.get("opponent"),compare:saved.compare,action:saved.action,nodeId});
  repository.list().then(items=>{if(datasetRevision===0)datasets=items;storageReady=true;updateSources();changeSpot({nodeId:uiRevision===0?saved.nodeId||nodeId:nodeId});})
    .catch(error=>{storageReady=true;showImportStatus(error.message,true);});
})();
