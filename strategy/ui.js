(() => {
  "use strict";
  const $ = name => document.getElementById("gto-"+name);
  const ranks = "AKQJT98765432", suits = {s:"♠",h:"♥",c:"♣",d:"♦"};
  const oop = ["As Qs","Ah Qh","Qc Jc","8c 8d","7c 7d","Kc Jd","Ac Kd","6c 5c"];
  const ip = ["Kh Qh","Ad Qc","8h 7s","2c 2d","Ah Kh","Jc Tc","9d 6d","Ks Js"];
  const target = .001;
  let battleStudy = null;
  let job = null, timer = null, pausing = "", saved = null, result = null, editing = null;
  let savedForm = null;
  let queryInsights = null, currentInsight = null;
  let selection = {board:[],oop:[],ip:[]};
  function node(tag,text) {const n=document.createElement(tag);n.textContent=text;return n;}
  function tokens(value) {return value.trim().split(/[\s,，、]+/u).filter(Boolean);}
  function card(value) {
    if (!/^[2-9TJQKA][cdhs]$/i.test(value)) throw Error("牌码格式有误，请使用 As、Td 等两字符记法。");
    return value[0].toUpperCase()+value[1].toLowerCase();
  }
  function number(value, label, minimum, maximum = Number.MAX_SAFE_INTEGER) {
    const n=Number(value);
    if (!value.trim() || !Number.isSafeInteger(n) || n<minimum || n>maximum) throw Error(label+"超出合法整数范围。");
    return n;
  }
  function weightOf(value) {
    const n=Number(value);
    if (!String(value).trim() || !Number.isFinite(n) || n<0 || n>1) throw Error("权重应为 0 至 1 的数值。");
    return n;
  }
  function copyRange(rows) {
    return rows.map(row=>({cards:row.cards.map(card),weight:weightOf(row.weight)}));
  }
  function modelFromForm() {
    const board=selection.board.slice();
    if (board.length!==5 || new Set(board).size!==5) throw Error("河牌需要五张各不相同的公共牌。");
    const pot=number($("pot").value,"底池",1), stack=number($("stack").value,"筹码",1);
    const opens=tokens($("opens").value).map(x=>number(x,"首注",1,stack));
    if (battleStudy) {
      if (!selection.oop.length || !selection.ip.length) throw Error("请先设置双方各自的研究范围。");
      if (opens.some(x=>x<Math.min(stack,battleStudy.bb))) throw Error("首注须达到大盲，短筹码可全下。");
    }
    const raises={};
    for (const entry of tokens($("raises").value)) {
      const pair=entry.split(/[:：]/);
      if (pair.length!==2) throw Error("加注格式应为「首注:加到」。");
      const from=number(pair[0],"首注",1,stack), to=number(pair[1],"加到金额",1,stack);
      if (Object.prototype.hasOwnProperty.call(raises,from)) throw Error("每种首注只允许一个加到金额。");
      raises[from]=[to];
    }
    return {board,root_pot:pot,remaining_stacks:{oop:stack,ip:stack},
      oop_range:copyRange(selection.oop),ip_range:copyRange(selection.ip),
      betting_model:{first_player:"oop",open_bets:opens,raise_to_after_open:raises,
        max_raises_per_path:1,check_check:"showdown",facing_all_in:["fold","call"],
        uncalled_amounts:"returned",rake:0}};
  }
  function setModel(model) {
    selection={board:model.board.map(card),oop:copyRange(model.oop_range),ip:copyRange(model.ip_range)};
    paintSelection();
    $("pot").value=model.root_pot;$("stack").value=model.remaining_stacks.oop;
    const bets=model.betting_model;
    $("opens").value=bets.open_bets.join(" ");
    const raises=bets.raise_to_after_open ?? (bets.raise_to_after_bet_50===undefined?{}:{50:bets.raise_to_after_bet_50});
    $("raises").value=Object.entries(raises).flatMap(([open,values])=>values.map(to=>open+":"+to)).join(" ");
  }
  function loadPreset(which) {
    const weighted=which==="weighted";
    const range=(source,first)=>source.map((hand,i)=>({cards:hand.split(" "),weight:i===0&&weighted?first:1}));
    setModel({board:["Qd","8s","2s","7h","3c"],root_pot:100,remaining_stacks:{oop:100,ip:100},
      oop_range:range(oop,.25),ip_range:range(ip,.5),betting_model:{open_bets:[50,100],raise_to_after_open:{50:[100]}}});
    showPreset(which);
  }
  function showPreset(which) {
    // No synthetic third choice in the native Android picker.
    $("preset").value=which;
    $("custom").hidden=!!$("preset").value;
  }
  function note(text="") { $("feedback").textContent=text;$("feedback").hidden=!text; }
  const pct = n=>n>0 && n*100<.00005?"<0.0001%":Number.isFinite(n)?(n*100).toFixed(4)+"%":"—";
  const chips = n=>Number.isFinite(n)?n.toFixed(4):"—";
  function message(status,badge) {
    $("solve").hidden=badge==="待求解" && !sameModel();
    $("status").textContent=status;
    $("badge").textContent=badge;
  }
  function sameModel() {
    if (!saved) return false;
    try {return savedForm===JSON.stringify(modelFromForm());} catch {return false;}
  }
  function controls() {
    const running=!!job, matches=sameModel();
    $("run").hidden=running;$("run").disabled=running;$("pause").hidden=!running;$("pause").disabled=!!pausing;
    $("cancel").hidden=!running;$("resume").hidden=running || !matches;
    $("load").hidden=running || !saved || matches;
  }
  function stop() {
    const previous=job;job=null;pausing="";clearTimeout(timer);
    if (previous) previous.cancel();
  }
  function clearResult(text="选择基准或编辑局面后开始求解。") {
    stop();result=null;queryInsights=null;currentInsight=null;$("results").hidden=true;
    $("analysis").open=false;$("technical").open=false;
    $("hand").replaceChildren();$("recommendation").hidden=true;
    $("responses").replaceChildren();$("response-size").replaceChildren();
    $("readout").removeAttribute("data-state");
    for (const name of ["error","chips","algorithm","iterations","root-ev"]) $(name).textContent="—";
    message(text,"待求解");note();controls();
  }
  function edited() {showPreset("custom");clearResult("局面已变更，请重新求解。");}
  function actionText(action) {
    const [kind,amount]=action.split(":");
    const labels={check:"过牌",fold:"弃牌",call:"跟注",bet:"下注",raise:"加到"};
    return (labels[kind] || kind)+(amount===undefined?"":" "+amount);
  }
  function historyText(history) {
    if (history==="root") return "河牌开始 · 先行动方先表态";
    return history.split("/").map((move,i)=>(i%2?"后行动方":"先行动方")+actionText(move)).join(" → ");
  }
  const classFor=RiverDecision.handClass;
  const rankFace = c => c[0] === "T" ? "10" : c[0];
  function prettyHand(hand) {return hand.split(" ").map(c=>rankFace(c)+suits[c[1]]).join(" ");}
  const compactNumber=new Intl.NumberFormat("zh-CN",{maximumFractionDigits:2});
  function quantity(n) {
    if (!Number.isFinite(n)) return "—";
    return n>0 && n<.005?"<0.01":compactNumber.format(n);
  }
  function percent(n) {return Number.isFinite(n)?quantity(n*100)+"%":"—";}
  function paintEquities(stats) {
    const labels={win:"独赢",tie:"平局",loss:"输牌",equity:"底池权益"};
    $("equity-breakdown").replaceChildren(...Object.entries(labels).map(([key,label])=>{
      const item=document.createElement("div");
      item.dataset.stat=key;item.append(node("dt",label),node("dd",percent(stats?.[key])));
      return item;
    }));
  }
  function paintReplies() {
    RiverDecision.replies($("responses"),currentInsight.responses[$("response-size").value],actionText,percent,prettyHand);
  }
  function paintReadout(view) {
    const final=result.status==="converged" && result.evaluation.pot_fraction<=result.target;
    const comparison=RiverDecision.compare(view.actions,final && view.reachable);
    const ready=!!comparison.best;
    RiverDecision.cards($("cards"),result.model.board);
    $("pocket-side").textContent=view.actor.toUpperCase()+" 行动方手牌";
    $("pocket").replaceChildren(...$("hand").value.split(" ").map((c,i)=>{
      const b=cardButton(c,"更换第 "+(i+1)+" 张手牌 · "+prettyHand(c),()=>editPocket(i));
      b.dataset.card=c;return b;
    }));
    $("quality").textContent=final?"已达标":"仅供参考";
    $("readout").dataset.state=view.reachable?(final?"ready":"approximate"):"unreachable";
    $("actor").textContent=(view.actor==="oop"?"先行动方（OOP）":"后行动方（IP）")+"行动";
    $("recommendation").hidden=!ready;
    $("recommendation").textContent=ready?"最高频率动作 · "+actionText(comparison.common.action)+" · "+percent(comparison.common.frequency):"";
    const notices=[];
    if (view.reachable && !ready && final) notices.push("行动评估不完整，仅供参考。");
    if (!final) notices.push("当前是阶段估计，实测模型误差为起始底池的 "+pct(result.evaluation.pot_fraction)+"，目标为 "+percent(result.target)+"。");
    if (!view.reachable) notices.push(view.blocked?
      "这手牌没有可达的对手组合。排除与公共牌、这手牌冲突的牌后，对手范围里没有剩余组合。":
      "这手牌无法到达当前节点。此前行动中至少有一步，使这手牌与所有相容对手组合走到这里的概率为零。");
    $("interpretation-note").textContent=notices.join(" ");
    $("interpretation-note").hidden=!notices.length;
    $("decision-context").textContent="当前底池有 "+quantity(view.pot)+" 筹码，行动方剩余 "+quantity(result.model.remaining_stacks[view.actor]-(view.pot-result.model.root_pot-view.toCall)/2)+" 筹码。"+
      (view.toCall?"":"你可以免费过牌。");
    $("pot-odds").textContent=view.toCall?
      "跟注还需补 "+quantity(view.toCall)+"，跟注后底池共 "+quantity(view.finalPot)+"。打平需要 "+
      percent(view.threshold)+" 权益（"+quantity(view.toCall)+" ÷ "+quantity(view.finalPot)+"）。":"";
    paintEquities(view.showdown);
    RiverDecision.paint(comparison,{container:$("size-comparison"),best:$("best"),label:actionText,percent,unit:"筹码",
      description:move=>"本次投入 "+quantity(move.amount)+" 筹码 · 底池的 "+percent(move.potFraction)});
    if (ready) {
      const label=actionText(comparison.best.action);
      $("best").textContent="最高 EV 动作 · "+label+"  /  EV "+quantity(comparison.best.ev)+" 筹码"+
        (comparison.highlight?"":" · 多个动作接近，仅供参考");
    }
    RiverDecision.mix($("range-mix"),view,actionText,percent);
    const choose=$("response-size"), previous=choose.value, sizes=Object.keys(view.responses);
    choose.replaceChildren(...sizes.map(a=>new Option(actionText(a),a)));
    if (sizes.includes(previous)) choose.value=previous;
    $("response-panel").hidden=sizes.length===0;
    paintReplies();
  }
  function paintActions() {
    const history=$("history").value, hand=$("hand").value;
    for (const button of $("matrix").children)
      button.setAttribute("aria-pressed",String(!button.disabled && button.dataset.class===classFor(hand)));
    const matches=Object.entries(result.evaluation.infos[history]).filter(([key,info])=>
      classFor(key)===classFor(hand) && (info.reach>0 || Number.isFinite(info.log_reach)));
    $("combos").replaceChildren(...matches.map(([key])=>{
      const button=node("button",prettyHand(key));
      button.type="button";button.setAttribute("aria-pressed",String(hand===key));
      button.onclick=()=>{$("hand").value=key;paintActions();};
      return button;
    }));
    currentInsight=queryInsights(history,hand);
    paintReadout(currentInsight);
    const info=result.evaluation.infos[history]?.[hand];
    const actions=result.policy[history]?.[hand] || {};
    const weights=currentInsight.reachable;
    $("reach").textContent=weights?"该信息集到达概率 "+(info.reach===0?"<0.0001%":pct(info.reach)):
      "该信息集的到达概率为零，行动值未定义。";
    $("actions").replaceChildren(...Object.entries(actions).map(([action,frequency])=>{
      const row=document.createElement("tr");
      row.dataset.action=action;
      row.append(node("td",actionText(action)),node("td",weights?pct(frequency):"—"),
        node("td",weights?chips(info.action_ev?.[action]):"—"));
      return row;
    }));
  }
  function paintHistory() {
    const history=$("history").value;
    const previous=$("hand").value;
    const hands=Object.keys(result.policy[history]);
    const reached=hand=>{
      const info=result.evaluation.infos[history][hand];
      return info.reach>0 || Number.isFinite(info.log_reach);
    };
    $("hand").replaceChildren(...hands.map(hand=>new Option(prettyHand(hand),hand)));
    $("hand").value=hands.includes(previous)?previous:(hands.find(reached)||hands[0]);
    RiverDecision.matrix($("matrix"),hands.filter(reached),matches=>{
      if (!matches.includes($("hand").value)) $("hand").value=matches[0];
      paintActions();
    },$("hand").value);
    paintActions();
  }
  function display(value, status, badge) {
    result=value;queryInsights=createRiverInsights(value);
    $("settings").open=false;
    const evaluation=value.evaluation;
    $("error").textContent=pct(evaluation.pot_fraction);$("chips").textContent=chips(evaluation.exploitability)+" 筹码";
    $("algorithm").textContent=value.algorithm;$("iterations").textContent=value.iterations.toLocaleString("zh-CN");
    $("root-ev").textContent=evaluation.root_ev.map(chips).join(" / ");
    const paths=Object.keys(value.policy).sort((a,b)=>{
      const depth=x=>x==="root"?0:x.split("/").length;
      return depth(a)-depth(b) || a.localeCompare(b);
    });
    $("history").replaceChildren(...paths.map(path=>new Option(historyText(path),path)));
    $("history").value="root";$("results").hidden=false;paintHistory();message(status,badge);
  }
  function pause(reason) {
    if (!job || pausing) return;
    pausing=reason;clearTimeout(timer);controls();message("正在记录当前迭代与独立误差…","保存中");job.pause();
  }
  function discardSavedIfMatched() {
    if (!sameModel()) return;
    const completedCheckpoint=saved;
    saved=null;
    savedForm=null;
    if (!battleStudy) {
      try {PokerCheckpoint.clearIfCurrent(localStorage,window.RiverHistory,completedCheckpoint);} catch {note("无法移除已完成局面的旧检查点。");}
    }
  }
  function start(resume) {
    let model,limit,time;
    try {
      model=modelFromForm();
      limit=number($("limit").value,"迭代上限",1,10000000);time=number($("seconds").value,"时限（秒）",1,86400);
      if (resume && !sameModel()) throw Error("请先载入对应的暂停局面。");
    } catch (e) {$("settings").open=true;note(e.message);return;}
    clearResult();
    message(resume?"正在从检查点继续计算。":"正在计算当前局面的策略。","计算中");
    try {
      job=RiverRunner.start(model,{target,maxIterations:limit,checkpoint:resume?saved.checkpoint:undefined},msg=>{
        if (!job || msg.requestId!==job.requestId) return;
        if (msg.type==="progress") {
          $("iterations").textContent=msg.iterations.toLocaleString("zh-CN");
          $("error").textContent=pct(msg.pot_fraction);
          if (!pausing && msg.phase==="evaluating") message("独立评估当前策略…","评估中");
          else if (!pausing) message("正在计算当前局面的策略。","计算中");
          return;
        }
        const reason=pausing;job=null;pausing="";clearTimeout(timer);
        if (msg.type==="paused") {
          saved={model,checkpoint:msg.checkpoint,maxIterations:limit,seconds:time,preset:$("preset").value||"custom"};
          savedForm=JSON.stringify(model);
          let notice="暂停点保留在当前研究页，关闭本页后结束。";
          if (!battleStudy) {
            notice="";
            try {
              if (!PokerCheckpoint.save(localStorage,window.RiverHistory,saved)) notice="已保留同一局面更高轮数的检查点。";
            } catch {notice="本机未能保存检查点。本页仍可继续，关闭后将丢失。";}
          }
          const timed=reason==="timeout";
          display(msg.result,timed?"达到时限，结果仅供参考。":"阶段结果仅供参考，可从检查点继续。",timed?"超时未达标":"已暂停");
          if (notice) note(notice);
          paintSavedInputs();
        } else if (msg.type==="result") {
          const converged=msg.result.status==="converged";
          display(msg.result,converged?"本次计算已达到误差目标。":"达到迭代上限，结果仅供参考。",converged?"已达标":"迭代未达标");
          if (converged) discardSavedIfMatched();
        } else if (msg.type==="error") {
          const messages={EMPTY_JOINT_RANGE:"双方没有互不冲突的有效组合。",EMPTY_EFFECTIVE_RANGE:"至少一方没有可用的正权重组合。"};
          $("settings").open=true;message("求解失败，请检查输入。","失败");note(messages[msg.message]||msg.message);
        } else message("已取消本次求解。","已取消");
        controls();
      });
      timer=setTimeout(()=>pause("timeout"),time*1000);controls();
    } catch(e) {clearResult();message("无法启动本地求解。","失败");note(e.message);}
  }

  function loadCheckpoint() {
    if (!saved) return;
    setModel(saved.model);showPreset(saved.preset);
    $("limit").value=saved.maxIterations;$("seconds").value=saved.seconds;
    try {
      const form=modelFromForm();
      createRiverSolver(form,saved.checkpoint);
      savedForm=JSON.stringify(form);
    } catch (error) {
      saved=null;savedForm=null;
      clearResult("已载入局面，可重新求解。");note(error.message);
      return;
    }
    clearResult("已载入检查点，可继续上次求解。");$("iterations").textContent=String(saved.checkpoint.iterations);
  }
  function cardButton(c, label, handler) {
    const b=node("button","");b.type="button";b.className="card";
    if(c) {b.append(node("b",rankFace(c)),node("span",suits[c[1]]));if ("hd".includes(c[1])) b.classList.add("red");}
    else {b.textContent="+";b.classList.add("blank");}
    b.setAttribute("aria-label",label);b.onclick=handler;return b;
  }
  function paintSelection() {
    $("board").replaceChildren(...selection.board.map((c,i)=>{
      const button=cardButton(c,"更换第 "+(i+1)+" 张公共牌 "+c,()=>edit("board",i));
      if (battleStudy) button.disabled=true;
      button.dataset.card=c;
      if (i===0) button.id="gto-board-pick";
      return button;
    }));
    for (const side of ["oop","ip"]) {
      const buttons=selection[side].map((row,i)=>{
        const hand=row.cards.join(" ");
        const button=node("button","");button.type="button";button.className="hand-chip";
        button.dataset.hand=hand;button.dataset.weight=row.weight;
        row.cards.forEach(c=>{
          const face=node("span",rankFace(c)+suits[c[1]]);
          if ("hd".includes(c[1])) face.className="red";
          button.append(face);
        });
        const blocked=row.cards.some(c=>selection.board.includes(c));
        button.append(node("small",blocked?"已阻挡":"×"+row.weight));
        button.setAttribute("aria-label","编辑 "+side.toUpperCase()+" "+prettyHand(hand)+"，权重 "+row.weight+(blocked?"，已阻挡":""));
        button.onclick=()=>edit(side,i);
        return button;
      });
      $(side).replaceChildren(...buttons);
    }
  }
  function paintEditor() {
    const e=editing;
    const slots=document.createDocumentFragment();
    for (let i=0;i<e.limit;i++) {
      const b=cardButton(e.cards[i],"编辑第 "+(i+1)+" 张",()=>{e.slot=i;paintEditor();});
      b.disabled=i>e.cards.length;b.setAttribute("aria-pressed",String(i===e.slot));slots.append(b);
    }
    $("picker-slots").replaceChildren(slots);
    const deck=document.createDocumentFragment();
    for(const s of Object.keys(suits)) for(const r of ranks) {
      const c=r+s,b=cardButton(c,prettyHand(c),()=>{e.cards[e.slot]=c;e.slot=Math.min(e.slot+1,e.limit-1);paintEditor();});
      b.dataset.card=c;b.disabled=e.cards.includes(c)||e.blocked.has(c);
      b.setAttribute("aria-pressed",String(c===e.cards[e.slot]));deck.append(b);
    }
    $("deck").replaceChildren(deck);$("delete-row").hidden=e.pocket||e.group==="board"||e.row<0;
  }
  function selectEditorRow() {
    const e=editing;e.row=Number($("edit-row").value);e.slot=0;
    e.cards=e.row<0?[]:e.rows[e.row].cards.slice();$("edit-weight").value=e.row<0?1:e.rows[e.row].weight;
    paintEditor();
  }
  function editPocket(slot=0) {
    if (!result || !currentInsight) return;
    const group=currentInsight.actor,cards=$("hand").value.split(" ");
    const index=selection[group].findIndex(row=>cards.every(c=>row.cards.includes(c)));
    edit(group,index,{slot,cards});
  }
  function edit(group,index=-1,pocket=null) {
    const board=group==="board";
    try {
      const cards=selection.board;
      editing={group,row:-1,slot:board?index:0,cards:board?cards.slice():[],limit:board?5:2,blocked:new Set(board?[]:cards)};
      if (!board) {
        editing.rows=copyRange(selection[group]);
        $("edit-row").replaceChildren(new Option("新增组合","-1"),...editing.rows.map((x,i)=>new Option(prettyHand(x.cards.join(" ")),i)));
        $("edit-row").value=String(index);
        selectEditorRow();
      }
      editing.pocket=!!pocket;
      if (pocket) {
        editing.slot=pocket.slot;
        editing.cards=pocket.cards.slice();
      }
      $("picker-title").textContent=pocket?"更换 "+group.toUpperCase()+" 行动方手牌":board?"选择河牌公共牌":"编辑 "+group.toUpperCase()+" 范围";
      $("picker-cancel").hidden=!pocket;
      $("picker-apply").textContent=pocket && index<0?"新增为行动方范围组合（权重 1）":"应用选牌";
      $("picker-range").hidden=board||!!pocket;$("picker-error").textContent="";paintEditor();$("picker").showModal();
    } catch(e) {note(e.message);}
  }
  function applyEdit(remove=false) {
    const e=editing;
    try {
      if (remove) e.rows.splice(e.row,1);
      else {
        if (e.cards.length!==e.limit) throw Error("请补全选中的牌。");
        if (e.group==="board") selection.board=e.cards.slice();
        else {
          if (new Set(e.cards).size!==2 || e.cards.some(c=>e.blocked.has(c))) throw Error("手牌不能重复或与公共牌冲突。");
          const next={cards:e.cards.slice(),weight:e.pocket?(e.rows[e.row]?.weight??1):weightOf($("edit-weight").value)};
          if (e.row<0 && e.rows.length>=64) throw Error("每方最多 64 个组合。");
          if (e.rows.some((row,i)=>i!==e.row && next.cards.every(c=>row.cards.includes(c)))) throw Error("范围中已有这个组合。");
          if (e.row<0) e.rows.push(next);
          else e.rows[e.row]=next;
        }
      }
      if (e.group!=="board") selection[e.group]=e.rows;
      $("picker").close();paintSelection();edited();
      if (e.pocket) {
        $("settings").open=true;
        const free=rows=>rows.filter(row=>row.weight>0 && !row.cards.some(c=>selection.board.includes(c)));
        const opponents=free(selection.ip);
        const overlap=!free(selection.oop).some(row=>opponents.some(o=>row.cards.every(c=>!o.cards.includes(c))));
        note("行动方手牌已修改，请重新求解。"+(overlap?"双方没有互不冲突的有效组合。":""));
      }
      const next=e.group==="board"?$("board").children[e.slot]:$(e.group).children[Math.min(e.row, e.rows.length-1)];
      (next||$(e.group+"-pick")).focus();
    } catch(error) {$("picker-error").textContent=error.message;}
  }

  $("form").addEventListener("invalid",event=>{
    if ($("settings").contains(event.target)) $("settings").open=true;
  },true);
  $("form").onsubmit=event=>{event.preventDefault();start(false);};
  for (const name of ["pot","stack","opens","raises"]) $(name).oninput=edited;
  for (const side of ["oop","ip"]) {
    $(side+"-matrix").onclick = () => openNumericRange({
      rows:selection[side],known:selection.board,limit:64,
      apply:rows => {selection[side]=rows;paintSelection();edited();}
    });
  }
  $("preset").onchange=()=>{loadPreset($("preset").value);clearResult();};
  $("limit").oninput=$("seconds").oninput=()=>clearResult("求解预算已变更。");
  $("pause").onclick=()=>pause("manual");
  $("cancel").onclick=()=>{clearResult();message("已取消本次求解。","已取消");};
  $("resume").onclick=()=>start(true);$("load").onclick=loadCheckpoint;
  $("history").onchange=paintHistory;$("hand").onchange=paintActions;
  $("edit-pocket").onclick=()=>editPocket();
  $("picker-cancel").onclick=()=>$("picker").close();
  $("response-size").onchange=paintReplies;
  for (const group of ["oop","ip"]) $(group+"-pick").onclick=()=>edit(group);
  for (const w of [0,.25,.5,.75,1]) {
    const button=node("button",w*100+"%");button.type="button";button.className="secondary";
    button.onclick=()=>{$("edit-weight").value=w;};
    $("weights").append(button);
  }
  $("edit-row").onchange=selectEditorRow;$("picker-close").onclick=()=>$("picker").close();
  $("picker-apply").onclick=()=>applyEdit();$("delete-row").onclick=()=>applyEdit(true);
  function paintSavedInputs() {
    if (battleStudy) return;
    const select=$("imports");
    try {
      const entries=JSON.parse(PokerCheckpoint.readLibrary(localStorage,window.RiverHistory) ?? "[]");
      select.replaceChildren(new Option("选择局面",""),...entries.map((entry,i)=>new Option(
        entry.model.board.join(" ")+" · 底池 "+entry.model.root_pot+" · "+
        (entry.checkpoint?entry.checkpoint.iterations+" 轮":"仅局面 · "+entry.sourceAlgorithm),String(i))));
      $("imports-field").hidden=!entries.length;
      select.onchange=()=>{
        if (select.value==="") return;
        const entry=entries[Number(select.value)];
        stop();setModel(entry.model);showPreset("custom");
        $("limit").value=entry.maxIterations;$("seconds").value=entry.seconds;
        if (entry.checkpoint) {saved=entry;loadCheckpoint();}
        else clearResult("已恢复备份中的局面输入，请重新开始求解。");
        select.value="";
      };
    } catch {note("已保留的局面读取失败。");}
  }
  try {battleStudy=BattleRiver.parse(location.hash);} catch(error) {
    note(error.message);$("run").disabled=true;return;
  }
  if (battleStudy) {
    const s=battleStudy;
    setModel({board:s.board,root_pot:s.pot,remaining_stacks:{oop:s.stack,ip:s.stack},
      oop_range:s.actor==="oop"?[{cards:s.hand,weight:1}]:[],
      ip_range:s.actor==="ip"?[{cards:s.hand,weight:1}]:[],betting_model:{open_bets:[]}});
    showPreset("custom");$("preset").disabled=true;
    $("pot").readOnly=$("stack").readOnly=true;
    $("pause").textContent="暂停本页求解";
    $("battle-context").hidden=false;
    $("battle-context").textContent="来自已结算牌局的河牌起点。"+s.oop+" 号位先行动，"+s.ip+
      " 号位后行动，大盲 "+s.bb+"。双方范围与允许的首注、加注由你设定。结果仅适用于这些范围和行动，暂停点仅在本页保留。";
    $("settings").open=true;
    if (s.hand) $("battle-context").textContent+=" 已从本手牌带入行动方底牌（"+s.actor.toUpperCase()+"）。";
    clearResult("请填写双方研究范围与首注金额，再开始求解。");
    return;
  }
  loadPreset("equal");
  paintSavedInputs();
  try {
    const text=PokerCheckpoint.read(localStorage,window.RiverHistory);
    if (text) {
      const entry=JSON.parse(text);
      if (!entry || !entry.model || !entry.checkpoint || !Number.isSafeInteger(entry.checkpoint.iterations)) throw Error();
      saved=entry;loadCheckpoint();
    }
  } catch {saved=null;loadPreset("equal");note("未能读取本机检查点，当前仍可开始新求解。");}
  controls();
})();
