(() => {
  "use strict";
  const local = PokerLocalRiver;
  const get = name => document.getElementById(`river-${name}`);
  const actionLabel = {check:"Check · 过牌", bet:"Bet · 下注", fold:"Fold · 弃牌", call:"Call · 跟注", raise:"加注"};
  const suit = {c:"♣", d:"♦", h:"♥", s:"♠"};
  const ended = {iteration_limit:"达到迭代上限", time_limit:"达到时间上限", converged:"达到可利用度目标"};
  const presets = new Map(local.presets.map(preset => [preset.id, preset]));
  const initial = new URLSearchParams(location.hash.slice(1));
  let mode = initial.get("mode") === "drill" ? "drill" : "study";
  let selectedId, record, nodes = [], current, job;
  let lookup = 0, queryInsights, insight;

  function make(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function fillSelect(element, entries) {
    element.replaceChildren(...entries.map(([value, text]) => new Option(text, value)));
  }

  function status(state, text) {
    get("status").dataset.state = state;
    get("status").textContent = text;
  }

  function storageNote(text = "") {
    get("storage-note").textContent = text;
    get("storage-note").hidden = !text;
  }

  function busy(active) {
    for (const field of ["model", "json", "run"]) get(field).disabled = active;
    get("cancel").hidden = !active;
  }

  function saveSelection() {
    const params = new URLSearchParams({model:selectedId});
    if (mode === "drill") params.set("mode", mode);
    if (record && selectedId === "custom") params.set("key", record.modelHash);
    if (current) {
      params.set("history", get("history").value);
      params.set("hand", get("hand").value);
    }
    window.history.replaceState(null, "", `#${params}`);
  }

  function number(value, digits = 2) {
    return Number.isFinite(value) ? value.toFixed(digits).replace(/^-(0\.0+)$/, "$1") : "—";
  }

  function cards(list) {
    return list.map(card => card[0] + suit[card[1]]).join(" ");
  }

  const drawCards = RiverDecision.cards;

  function frequency(value) {
    if (!Number.isFinite(value)) return "—";
    return value > 0 && value < .001 ? "<0.1%" : number(value * 100, 1) + "%";
  }

  function historyName(history, chipsPerBB, showAmounts = true) {
    if (history === "root") return "河牌开始";
    return history.split("/").map((part, index) => {
      const [action, amount] = part.split(":");
      const name = {check:"过牌", bet:"下注", raise:"加注至", call:"跟注", fold:"弃牌"}[action];
      const position = index % 2 ? "IP" : "OOP";
      return `${position} ${name}${amount && showAmounts ? ` ${number(Number(amount) / chipsPerBB)} BB` : ""}`;
    }).join(" → ");
  }

  function selectHand(preferred) {
    const node = nodes.find(entry => entry.history === get("history").value);
    const offered = node.combos.map(entry => {
      const reason = entry.state === "board_blocked" ? " · 被公共牌阻断" : entry.status === "unreachable" ? " · 未到达" : "";
      return [entry.combo, cards(entry.combo.split(" ")) + reason];
    });
    fillSelect(get("hand"), offered);
    get("hand").value = offered.some(([key]) => key === preferred) ? preferred :
      (node.combos.find(entry => entry.status === "available")?.combo ?? offered[0]?.[0] ?? "");
  }

  function scoreable(view) {
    return record?.quality.trainingReady && view?.status === "available" &&
      groups(view).length >= 2 && groups(view).every(choice => Number.isFinite(choice.evBB));
  }

  function label(action) {
    const [kind, amount] = action.split(":");
    const name = {check:"过牌",fold:"弃牌",call:"跟注",bet:"下注",raise:"加到"}[kind];
    return amount ? name+" "+number(Number(amount)/current.context.chipsPerBB,4).replace(/\.?0+$/, "")+" BB" : name;
  }

  function renderReplies() {
    RiverDecision.replies(get("responses"), insight?.responses[get("response-size").value],label,frequency,hand=>cards(hand.split(" ")));
  }

  function renderComparison() {
    const {history} = current.context;
    const ready = scoreable(current);
    const view = RiverDecision.compare(current.choices.map(choice=>({...choice,ev:choice.evBB})),ready);
    RiverDecision.paint(view,{container:get("comparison"),best:get("best"),label,percent:frequency,unit:"BB"});
    get("common").textContent = view.common ? "最常选择 "+label(view.common.action)+" · "+frequency(view.common.frequency) : "";
    const q = record.quality;
    get("quality").textContent = (ready?"可练习":"仅供参考")+" · "+ended[q.stopReason]+" · "+q.iterations+" 次迭代";
    get("breakdown").hidden = current.status !== "available";
    get("odds").textContent = "";
    insight = null;
    if (current.status !== "available") return;
    insight = queryInsights(history,current.combo);
    const {win,tie,loss,equity} = insight.showdown;
    get("odds").textContent = "独赢 "+frequency(win)+" · 平局 "+frequency(tie)+" · 输牌 "+frequency(loss)+
      " · 底池权益 "+frequency(equity)+(insight.toCall ? " · 跟注门槛 "+frequency(insight.threshold) : "");
    const sizes = Object.keys(insight.responses);
    get("response-panel").hidden = sizes.length===0;
    const previous = get("response-size").value;
    fillSelect(get("response-size"),sizes.map(action=>[action,label(action)]));
    if (sizes.includes(previous)) get("response-size").value=previous;
    renderReplies();
    RiverDecision.mix(get("mix"),insight,label,frequency);
    const hands = nodes.find(n=>n.history===history).combos.filter(c=>c.status==="available").map(c=>c.combo);
    const select = hand=>{get("hand").value=hand;renderDecision();};
    RiverDecision.matrix(get("matrix"),hands,matches=>select(matches.includes(current.combo)?current.combo:matches[0]),current.combo);
    get("combos").replaceChildren(...hands.filter(h=>RiverDecision.handClass(h)===RiverDecision.handClass(current.combo)).map(h=>{
      const button = make("button", cards(h.split(" ")));
      button.type="button";
      button.setAttribute("aria-pressed",String(h===current.combo));
      button.onclick=()=>select(h);
      return button;
    }));
  }

  function renderActions() {
    renderComparison();
    const rows = current.actions.map(action => {
      const row = document.createElement("tr");
      row.dataset.action = action.kind;
      for (const value of [actionLabel[action.kind], frequency(action.frequency),
        number(action.evBB), !action.available ? "当前不可选" : current.status !== "available" ? "暂无数值" :
          action.frequency === 0 && action.evBB !== null ? "反事实 EV" : "可选"]) row.append(make("td", value));
      return row;
    });
    get("actions").replaceChildren(...rows);
    get("values-note").textContent = current.reason === "board_blocked" ? "这手牌被公共牌阻断。" : ({unreachable:"这手牌未到达此节点。",
      missing:"此组合暂无数值。", unsupported:"该决策不在模型覆盖内。"})[current.status] ||
      "EV 从当前决策起算，单位为 BB。差值为最高行动 EV 减去该动作 EV。分组 EV 按各尺度频率加权。";
    get("practice").disabled = !scoreable(current);
    if (!record.quality.trainingReady) get("values-note").textContent += " 当前质量状态仅供研究。";
  }

  function renderMetadata() {
    const {model, context, quality, coverageDetail, provenance} = record;
    const chipsPerBB = context.chipsPerBB;
    const bb = chips => `${number(chips / chipsPerBB)} BB`;
    const weights = rows => rows.map(({cards: hand, weight}) => `${cards(hand)} × ${weight}`).join("；");
    const stops = `${ended[quality.stopReason] ?? ended[record.status]} · ${quality.iterations} 次迭代 · ${number(quality.elapsedMs, 1)} ms`;
    const coverageText = `牌面可用 ${coverageDetail.boardLegalCombos} 个物理组合，另有 ${coverageDetail.boardBlockedCombos} 个被阻断。求解使用下列双方范围与合法联合发牌。`;
    const rows = [
      ["模型哈希", record.modelHash], ["版本", record.solverVersion], ["算法", provenance.algorithm], ["筹码换算", chipsPerBB+" 筹码 / BB"], ["条件", "独立的假设河牌局，OOP 先行动，IP 后行动。起点在河牌首个动作之前，无抽水。"],
      ["根底池 / 有效筹码", `${bb(model.root_pot)} / ${bb(model.remaining_stacks.oop)}`],
      ["组合覆盖", coverageText], ["OOP 输入范围", weights(model.oop_range)], ["IP 输入范围", weights(model.ip_range)],
      ["可利用度", `${number(quality.metricValue, 6)} BB/手 · 目标 ≤ ${number(quality.target, 4)}`],
      ["NashConv / 应对增益", `${number(quality.nashConvBB, 6)} BB/手；OOP ${number(quality.gainsBB[0], 6)}，IP ${number(quality.gainsBB[1], 6)} BB/手`],
      ["停止条件", stops], ["计算预算", `${record.config.maxIterations} 次迭代 / ${record.config.maxTimeMs} ms`],
      ["方法", "全树遍历、平均策略与独立最佳应对；精确枚举发牌。动作 EV 固定该动作后沿平均续局策略结算。"],
      ["生成时间", provenance.generatedAt ?? "—"]
    ];
    get("metadata").replaceChildren(...rows.flatMap(([field, text]) => [make("dt", field), make("dd", text)]));
  }

  function groups(view) {
    return view.actions.filter(action => action.available);
  }

  function renderDrill() {
    const answers = get("answers");
    get("feedback").hidden = true;
    get("next").hidden = true;
    answers.replaceChildren(...groups(current).map(choice => {
      const button = make("button", actionLabel[choice.kind]);
      button.type = "button";
      button.className = "product-button";
      button.dataset.action = choice.action;
      button.addEventListener("click", () => answer(choice), {once:true});
      return button;
    }));
  }

  function answer(choice) {
    if (!scoreable(current) || !get("feedback").hidden) return;
    const best = Math.max(...groups(current).map(candidate => candidate.evBB));
    const gap = Math.max(0, best - choice.evBB);
    for (const button of get("answers").children) button.disabled = true;
    const title = make("strong", gap <= 0.02 ? "这个选择与最高 EV 的差距在 0.02 BB 内。" : `这个选择比最高动作 EV 低 ${number(gap)} BB。`);
    const details = make("p", `${actionLabel[choice.kind]} 的 EV 为 ${number(choice.evBB)} BB，求解频率为 ${frequency(choice.frequency)}。`);
    get("feedback").replaceChildren(title, details);
    get("feedback").hidden = false;
    get("next").hidden = trainingQuestions().length < 2;
  }

  function renderDecision() {
    const history = get("history").value;
    const hand = get("hand").value;
    current = local.query(record, history, hand);
    const {context} = current;
    const isDrill = mode === "drill" && scoreable(current);
    document.body.dataset.riverMode = isDrill ? "drill" : "study";
    get("title").textContent = isDrill ? "河牌专题练习" : "河牌策略学习";
    get("back").textContent = isDrill ? "练习大厅" : "翻前学习";
    get("back").href = isDrill ? "../training/index.html" : "../preflop/index.html";
    get("decision-title").textContent = isDrill ? "这手怎么打？" : "查询策略";
    get("editor").hidden = isDrill || selectedId !== "custom";
    get("model-description").hidden = isDrill;
    if (isDrill) get("editor").open = false;
    get("pickers").hidden = isDrill;
    get("drill").hidden = !isDrill;
    get("study").hidden = isDrill;
    drawCards(get("board"), context.board);
    drawCards(get("pocket"), hand ? hand.split(" ") : []);
    const actor = String(context.actor).toUpperCase();
    get("situation").textContent = `${historyName(history, context.chipsPerBB)} · 你是 ${actor} · 底池 ${number(context.potBB)} BB · 剩余 ${number(context.remainingStackBB)} BB · ${
      context.toCallBB > 0 ? `待跟注 ${number(context.toCallBB)} BB` : "无人下注"}`;
    if (isDrill) renderDrill();
    else { renderActions(); renderMetadata(); }
    saveSelection();
  }

  function trainingQuestions() {
    return nodes.flatMap(node => node.combos.filter(hand => hand.status === "available")
      .map(hand => [node.history, hand.combo])).filter(([history, hand]) => scoreable(local.query(record, history, hand)));
  }

  function showRecord(next, cacheType, history, hand) {
    record = next;
    queryInsights = createRiverInsights(record);
    get("editor").open = false;
    nodes = local.decisions(record);
    fillSelect(get("history"), nodes.map(node => [node.history, historyName(node.history, record.context.chipsPerBB)]));
    const preferred = nodes.find(node => node.history === history) ??
      nodes.find(node => node.history.includes("bet:") && node.combos.some(entry => entry.status === "available")) ?? nodes[0];
    get("history").value = preferred.history;
    selectHand(hand);
    get("results").hidden = false;
    get("run").textContent = "重新计算";
    status(record.quality.status === "passed" ? "done" : "budget", `${cacheType} · ${
      record.quality.status === "passed" ? "达到模型目标" : `${ended[record.status]}，尚未达标`} · 可利用度 ${number(record.quality.metricValue, 6)} BB/手`);
    renderDecision();
  }

  async function selectModel(id, request = {}) {
    const token = ++lookup;
    const preset = presets.get(id);
    selectedId = id;
    record = current = null;
    get("results").hidden = true;
    get("editor").hidden = !!preset;
    get("run").textContent = "本地计算";
    document.body.dataset.riverMode = "study";
    get("model-description").textContent = preset?.description ?? "用当前选择的预设为起点，编辑你要学习的模型。";
    get("title").textContent = mode === "drill" ? "河牌专题练习" : "河牌策略学习";
    storageNote();
    if (preset) get("json").value = JSON.stringify(preset.input, null, 2);
    if (!preset && !request.key) {
      get("editor").open = true;
      status("idle", "确认输入后即可开始本地计算。");
      saveSelection();
      return;
    }
    status("loading", "正在读取已完成的模型…");
    try {
      const prepared = preset ? await local.prepare(preset.input) : null;
      const key = prepared?.modelHash ?? request.key;
      let saved = null;
      try { saved = await PokerLocalRiverStore.get(key); }
      catch { if (token === lookup) storageNote("本机缓存不可读。仍可查看随包结果或重新计算。"); }
      if (token !== lookup) return;
      if (!preset && saved) {
        const restored = await local.prepare(saved.input);
        if (token !== lookup) return;
        if (restored.modelHash === key && local.validRecord(restored, saved)) {
          get("json").value = JSON.stringify(saved.input, null, 2);
          showRecord(saved, "命中本机缓存", request.history, request.hand);
          return;
        }
      }
      if (prepared && local.validRecord(prepared, saved)) {
        showRecord(saved, "命中本机缓存", request.history, request.hand);
        return;
      }
      const bundled = prepared && PokerLocalRiverResults.find(result => local.validRecord(prepared, result));
      if (bundled) showRecord(bundled, "随包预计算", request.history, request.hand);
      else { status("missing", "暂无当前版本的模型结果。可以尝试本地计算。"); saveSelection(); }
    } catch (error) {
      if (token === lookup) status("failed", `读取模型失败。${error.message}`);
    }
  }

  function reportProgress(message, options) {
    const completed = message.iterations ?? message.measuredIterations ?? 0;
    const detail = `${completed} / ${options.maxIterations} 次迭代`;
    status(message.phase === "evaluating" ? "evaluating" : "running",
      `${message.phase === "evaluating" ? "独立评估中" : "后台计算中"} · ${detail}`);
  }

  async function compute() {
    if (job) return;
    ++lookup;
    const active = {controller:new AbortController(), worker:null};
    job = active;
    busy(true);
    storageNote();
    status("queued", "已排队，正在校验模型…");
    try {
      const input = presets.get(selectedId)?.input ?? JSON.parse(get("json").value);
      const prepared = await local.prepare(input);
      if (active !== job) return;
      const {config, context} = prepared;
      const options = {targetExploitability:config.targetBB * context.chipsPerBB,
        maxTimeMs:config.maxTimeMs, maxIterations:config.maxIterations};
      status("running", "后台计算中…");
      const result = await new Promise((resolve, reject) => {
        active.worker = RiverRunner.start(prepared.model, options, message => {
          if (message.type === "progress" || message.type === "evaluating") {
            if (active === job) reportProgress(message, options);
          } else if (message.type === "result") resolve(message.result);
          else reject(new Error(message.message ?? "已取消计算。"));
        });
      });
      if (active !== job) return;
      const computed = local.record(prepared, result);
      status("saving", "独立评估已完成，正在保存…");
      try {
        const saved = await PokerLocalRiverStore.save(computed, active.controller.signal, previous => local.validRecord(prepared, previous));
        if (active === job) showRecord(saved, "本机计算已保存", get("history").value, get("hand").value);
      } catch {
        if (active === job) {
          status("failed", "本次结果未进入缓存。可以重新计算后保存。");
          storageNote("原有已完成的结果仍可查询。");
        }
      }
    } catch (error) {
      if (active === job) {
        const empty = ["EMPTY_EFFECTIVE_RANGE", "EMPTY_JOINT_RANGE"].includes(error.code);
        status(empty ? "missing" : "failed", `${empty ? "无可用发牌数据。" : "计算失败。"}${error.message}`);
      }
    } finally {
      if (active === job) { job = null; busy(false); }
    }
  }

  function cancel() {
    if (!job) return;
    job.controller.abort();
    job.worker?.cancel();
    job = null;
    busy(false);
    status("cancelled", record ? "已取消本次计算。仍显示上次完成的结果。" : "已取消本次计算。");
  }

  get("response-size").addEventListener("change",renderReplies);
  get("json").addEventListener("input",()=>{
    ++lookup;
    current = record = insight = queryInsights = null;
    get("results").hidden = true;
    get("run").textContent = "本地计算";
    status("idle","输入已修改，原结果失效，请重新计算。");
  });
  get("model").addEventListener("change", () => selectModel(get("model").value));
  get("run").addEventListener("click", compute);
  get("cancel").addEventListener("click", cancel);
  get("history").addEventListener("change", () => { selectHand(get("hand").value); renderDecision(); });
  get("hand").addEventListener("change", renderDecision);
  for (const [element, nextMode] of [["practice", "drill"], ["return", "study"]]) {
    get(element).addEventListener("click", () => {
      mode = nextMode;
      renderDecision();
      get(nextMode === "drill" ? "answers" : "history").querySelector("button")?.focus();
      if (nextMode === "study") get("history").focus();
    });
  }
  get("next").addEventListener("click", () => {
    const questions = trainingQuestions();
    const index = questions.findIndex(([history, hand]) => history === get("history").value && hand === get("hand").value);
    const [history, hand] = questions[(index + 1) % questions.length];
    get("history").value = history;
    selectHand(hand);
    renderDecision();
    get("answers").firstElementChild?.focus();
  });
  addEventListener("pagehide", cancel);

  fillSelect(get("model"), [...local.presets.map(preset => [preset.id, preset.label]), ["custom", "自定义模型"]]);
  get("json").value = JSON.stringify(local.presets[0].input, null, 2);
  const modelId = initial.get("model");
  get("model").value = modelId === "custom" || presets.has(modelId) ? modelId : local.presets[0].id;
  selectModel(get("model").value, {key:initial.get("key"), history:initial.get("history"), hand:initial.get("hand")});
})();
