/* The panel edits amounts in street totals and sends only existing engine actions. */
const BattleActionPanel = (() => {
  "use strict";
  const money = value => value.toLocaleString("zh-CN");
  const ratio = (base, numerator, denominator) =>
    (base * numerator + denominator / 2n) / denominator;

  function amount(view, raw) {
    const {legal} = view;
    if (!legal.canRaise) return {error:"当前不能下注或加注。"};
    const input = String(raw).trim();
    const target = Number(input);
    if (!/^\d+$/.test(input) || !Number.isSafeInteger(target)) return {error:"请输入整数筹码。"};
    if (target < legal.minRaiseTo || target > legal.maxRaiseTo)
      return {error:`请输入 ${money(legal.minRaiseTo)} 至 ${money(legal.maxRaiseTo)}。`};
    const hero = view.players[view.seat];
    const additional = target - hero.streetBet;
    return {target,additional,remaining:hero.stack-additional,error:""};
  }

  function presets(view,family=view.street) {
    const {legal} = view;
    if (!legal.canRaise) return [];
    const min = BigInt(legal.minRaiseTo), max = BigInt(legal.maxRaiseTo);
    const bet = BigInt(view.currentBet);
    let candidates;
    if (view.street === "preflop" && family === "preflop") {
      if (view.history.some(item => item.street === "preflop" && item.type === "raise")) {
        candidates = [["最小",min],["2.5 倍",ratio(bet,5n,2n)],["3 倍",bet*3n],["4 倍",bet*4n]];
      } else {
        const blind = BigInt(view.bb);
        candidates = [["2 BB",blind*2n],["2.5 BB",ratio(blind,5n,2n)],["3 BB",blind*3n],["4 BB",blind*4n]];
      }
    } else {
      const afterCall = BigInt(view.pot) + BigInt(legal.callAmount);
      candidates = [["1/3 池",bet+ratio(afterCall,1n,3n)],["1/2 池",bet+ratio(afterCall,1n,2n)],
        ["满池",bet+afterCall]];
    }
    const choices = new Map();
    for (const [label, candidate] of candidates) {
      const target = Number(candidate < min ? min : candidate > max ? max : candidate);
      if (!choices.has(target)) choices.set(target,{label,target,allIn:target === legal.maxRaiseTo});
    }
    return [...choices.values()];
  }

  let nextId = 0;
  function create({act}) {
    const id = `battle-amount-${++nextId}`;
    const node = (tag,cls,text) => {
      const element = document.createElement(tag);
      if (cls) element.className = cls;
      if (text !== undefined) element.textContent = text;
      return element;
    };
    const button = (cls,label,testId) => {
      const element = node("button",cls,label);
      element.type = "button";
      if (testId) element.dataset.testid = testId;
      return element;
    };
    const element = node("section","battle-action-panel");
    element.setAttribute("aria-label","牌局操作");
    const row = node("div","battle-action-row");
    const fold = button("battle-action battle-action-fold","弃牌","battle-fold");
    fold.dataset.focus = "fold";
    const passive = button("battle-action battle-action-passive","过牌 / 跟注","battle-passive");
    const raise = button("battle-action battle-action-raise","加注","battle-raise");
    row.append(fold,passive,raise);

    const editor = node("div","battle-raise-editor");
    editor.dataset.testid = "battle-raise-editor";
    editor.id = `${id}-editor`;
    raise.setAttribute("aria-controls",editor.id);
    const choices = node("div","battle-raise-presets");
    choices.setAttribute("role","group");
    choices.setAttribute("aria-label","快捷尺度");
    const sizing = node("div","battle-raise-sizing");
    const range = node("input","battle-raise-range");
    range.type = "range";
    // An exact typed or preset value need not fall on the drag grid.
    range.step = "any";
    range.dataset.testid = "battle-raise-range";
    range.setAttribute("aria-label","本街累计投入");
    const label = node("label","battle-raise-input-label","本街累计");
    const input = node("input","battle-raise-input");
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.dataset.testid = "battle-raise-input";
    input.setAttribute("aria-describedby",`${id}-preview ${id}-error`);
    label.append(input);
    sizing.append(range,label);
    const feedback = node("div","battle-raise-feedback");
    const preview = node("div","battle-raise-preview");
    preview.id = `${id}-preview`;
    const error = node("div","battle-raise-error");
    error.id = `${id}-error`;
    error.setAttribute("role","status");
    feedback.append(preview,error);
    const secondary = node("div","battle-raise-secondary");
    const allIn = button("battle-all-in","全下","battle-all-in");
    const collapse = button("battle-raise-collapse","取消","battle-raise-close");
    secondary.append(allIn,collapse);
    editor.append(choices,sizing,feedback,secondary);

    const dialog = node("dialog","battle-action-dialog");
    const heading = node("h2","","确认操作");
    heading.id = `${id}-dialog`;
    const detail = node("p");
    detail.id = `${id}-detail`;
    dialog.setAttribute("aria-labelledby",heading.id);
    dialog.setAttribute("aria-describedby",detail.id);
    const dialogButtons = node("div","battle-dialog-buttons");
    const back = button("battle-action-cancel","取消","battle-cancel-action");
    back.autofocus = true;
    const confirm = button("battle-action-confirm","确认","battle-confirm-action");
    dialogButtons.append(back,confirm);
    dialog.append(heading,detail,dialogButtons);
    element.append(row,editor,dialog);

    let context = {}, decision, draft, opened = false, intent, submitting = false, submitError = "";

    const blocked = () => !context.view || context.disabled || submitting || context.view.actor !== context.view.seat;
    const canRaise = () => !blocked() && context.view?.legal.canRaise;
    const closeIntent = (restoreFocus=false) => {
      const opener = intent?.opener;
      intent = null;
      if (dialog.open) dialog.close();
      if (restoreFocus && opener?.isConnected && !opener.disabled) opener.focus({preventScroll:true});
    };

    function render() {
      const {view} = context;
      element.hidden = !view || view.finished;
      if (!view) {
        fold.disabled = passive.disabled = raise.disabled = true;
        return;
      }
      const {legal} = view;
      const hero = view.players[view.seat];
      const editable = legal.canRaise && opened;
      const allowed = canRaise();
      const result = draft?.result || {};
      const allInCall = legal.call && legal.callAmount === hero.stack;
      fold.disabled = blocked() || !legal.fold;
      passive.disabled = blocked() || !(legal.check || legal.call);
      passive.textContent = legal.call ? `跟注 ${money(legal.callAmount)}${allInCall ? "（全下）" : ""}` :
        legal.check ? "过牌" : "过牌 / 跟注";
      passive.classList.toggle("is-all-in",allInCall);
      const openBet = view.currentBet === 0;
      raise.textContent = editable && !result.error ?
        (result.remaining === 0 ? `全下 · ${money(result.additional)}` : `${openBet ? "下注" : "加注至"} ${money(result.target)}`) :
        openBet ? "下注" : "加注";
      raise.setAttribute("aria-expanded",String(editable));
      raise.disabled = !allowed || Boolean(editable && result.error);
      raise.classList.toggle("is-all-in",editable && result.remaining === 0);
      editor.hidden = !editable;
      if (!editable) return;

      const min = legal.minRaiseTo, max = legal.maxRaiseTo;
      range.dataset.step = String(Math.max(1,Math.round((max-min)/200)));
      range.min = String(min);
      range.max = String(max);
      if (result.target !== undefined && range.value !== String(result.target)) range.value = String(result.target);
      range.setAttribute("aria-valuetext",`本街累计 ${money(Number(range.value))}`);
      range.setAttribute("aria-disabled",String(min === max));
      range.disabled = !allowed || min === max;
      for (const item of choices.children) {
        item.disabled = !allowed;
        item.setAttribute("aria-pressed",String(Number(item.dataset.target)===result.target));
      }
      input.disabled = !allowed;
      input.setAttribute("aria-invalid",String(Boolean(result.error)));
      label.firstChild.textContent = openBet ? "下注至" : "加注至";
      allIn.disabled = !allowed;
      allIn.textContent = `全下 ${money(hero.stack)}`;
      collapse.disabled = Boolean(context.disabled || submitting);
      preview.textContent = result.error ? "—" :
        `本次投入 ${money(result.additional)} · 剩余 ${money(result.remaining)}${result.remaining === 0 ? " · 全下" : ""}`;
      const errorText = submitError || result.error || "";
      if (error.textContent !== errorText) error.textContent = errorText;
      confirm.disabled = blocked();
    }

    function edit(raw,source,opener,offerConfirmation=false) {
      if (!canRaise() || !opened) return;
      const value = String(raw);
      draft = {version:context.accountVersion,raw:value,source,result:amount(context.view,value)};
      if (input.value !== value) input.value = value;
      submitError = "";
      render();
      if (offerConfirmation && draft.result.remaining === 0) {
        openIntent({type:"raise",raiseTo:draft.result.target},opener);
      }
    }

    function openIntent(action,opener) {
      const {view} = context;
      const legal = view.legal;
      if (blocked() || dialog.open) return;
      const hero = view.players[view.seat];
      if (action.type === "raise") {
        if (!legal.canRaise || action.raiseTo !== legal.maxRaiseTo) return;
        heading.textContent = "确认全下";
        detail.textContent = `本次投入 ${money(hero.stack)}，本街累计到 ${money(action.raiseTo)}，剩余 0。`;
        confirm.textContent = `确认全下 ${money(hero.stack)}`;
      } else if (action.type === "call") {
        if (!legal.call || legal.callAmount !== hero.stack) return;
        heading.textContent = "确认全下跟注";
        detail.textContent = `本次投入 ${money(legal.callAmount)}，本街累计到 ${money(hero.streetBet+legal.callAmount)}，剩余 0。`;
        confirm.textContent = `确认全下跟注 ${money(legal.callAmount)}`;
      } else {
        if (!legal.fold || !legal.check) return;
        heading.textContent = "可以免费过牌";
        detail.textContent = "弃牌会放弃争夺本手底池的机会。";
        confirm.textContent = "继续弃牌";
      }
      confirm.classList.toggle("is-all-in",action.type !== "fold");
      confirm.disabled = false;
      intent = {action,opener,decision,accountVersion:context.accountVersion};
      dialog.showModal();
      back.focus({preventScroll:true});
    }

    async function submit(action,confirmed=false) {
      if (blocked()) return;
      const {view} = context;
      const legal = view.legal;
      if (action.type === "raise") {
        const value = amount(view,action.raiseTo);
        if (!opened || value.error || (value.remaining === 0 && !confirmed)) return;
      } else if (!legal[action.type] || (action.type === "call" &&
        legal.callAmount === view.players[view.seat].stack && !confirmed)) return;
      submitting = true;
      closeIntent();
      render();
      try { await act(action); }
      catch (failure) { submitError = failure.message; }
      finally { submitting = false; render(); }
    }

    fold.onclick = event => {
      if (event.detail > 1) return;
      if (context.view.legal.check) openIntent({type:"fold"},fold);
      else submit({type:"fold"});
    };
    passive.onclick = event => {
      if (event.detail > 1) return;
      const {view} = context;
      if (view.legal.check) submit({type:"check"});
      else if (view.legal.callAmount === view.players[view.seat].stack) openIntent({type:"call"},passive);
      else submit({type:"call"});
    };
    raise.onclick = event => {
      if (event.detail > 1 || !canRaise()) return;
      if (!opened) {
        opened = true;
        edit(draft.raw,draft.source,raise);
        requestAnimationFrame(()=>{
          if (opened) element.scrollIntoView({block:"nearest",behavior:"instant"});
        });
      } else if (draft.result.remaining === 0) {
        openIntent({type:"raise",raiseTo:draft.result.target},raise);
      } else if (!draft.result.error) submit({type:"raise",raiseTo:draft.result.target});
    };
    for (const action of [fold,passive,raise]) action.onkeydown = event => {
      if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
    };
    range.oninput = () => {
      const min=Number(range.min), max=Number(range.max), step=Number(range.dataset.step);
      const raw=Number(range.value);
      const snapped=raw===max ? max : Math.min(max,min+Math.round((raw-min)/step)*step);
      edit(snapped,"slider",range);
    };
    range.onkeydown = event => {
      const min=Number(range.min), max=Number(range.max), step=Number(range.dataset.step);
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowDown:-1,ArrowUp:1,PageDown:-10,PageUp:10}[event.key];
      if (!delta && !["Home","End"].includes(event.key)) return;
      event.preventDefault();
      const target=event.key==="Home" ? min : event.key==="End" ? max : Number(range.value)+delta*step;
      edit(Math.min(max,Math.max(min,target)),"slider",range);
    };
    input.oninput = () => edit(input.value,"precision",input);
    input.onkeydown = event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) edit(input.value,"precision",input,true);
    };
    allIn.onclick = () => edit(context.view.legal.maxRaiseTo,"all-in",allIn,true);
    collapse.onclick = () => { opened = false; closeIntent(); render(); raise.focus({preventScroll:true}); };
    element.addEventListener("keydown",event => {
      if (event.key === "Escape" && opened && !dialog.open) collapse.click();
    });
    back.onclick = () => closeIntent(true);
    confirm.onkeydown = event => { if (event.repeat) event.preventDefault(); };
    confirm.onclick = event => {
      if (event.detail > 1 || !dialog.open || intent?.decision !== decision ||
        intent?.accountVersion !== context.accountVersion) return;
      submit(intent.action,true);
    };
    dialog.addEventListener("cancel",event => { event.preventDefault(); closeIntent(true); });
    dialog.addEventListener("close",() => { if (!dialog.open && intent) closeIntent(true); });

    function update(next) {
      const {view,sessionId,accountVersion} = next;
      const nextDecision = view && JSON.stringify([sessionId,view.id,view.version,view.actor]);
      if (decision !== nextDecision || context.accountVersion !== accountVersion || next.disabled) closeIntent();
      context = next;
      if (decision !== nextDecision || draft?.version !== accountVersion) {
        decision = nextDecision;
        const target = view?.legal.minRaiseTo;
        opened = false;

        submitError = "";
        draft = target == null ? null : {raw:String(target),source:"minimum",result:amount(view,target)};
        if (draft) draft.version = accountVersion;
        input.value = draft?.raw ?? "";
        choices.replaceChildren(...(target==null ? [] : presets(view)).map(option=>{
          const item=button("battle-preset",option.label);
          item.dataset.target=String(option.target);
          item.setAttribute("aria-label",option.label+"，"+money(option.target)+(option.allIn?"，全下":""));
          item.onclick=()=>edit(option.target,"preset",item);
          return item;
        }));

      }
      render();
    }

    render();
    return {element,update,cancel:closeIntent,destroy() { closeIntent(); element.remove(); }};
  }

  return {amount,presets,create};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BattleActionPanel;
