/* Both analysis pages edit the same concrete numeric rows in a temporary draft. */
function openNumericRange({rows,known,limit=1326,apply}) {
  const model = NumericRange;
  let draft = model.fromRows(rows);
  let focus = "AA";
  const selected = new Set();
  const dialog = document.createElement("dialog");
  dialog.className = "numeric-editor";
  dialog.setAttribute("aria-labelledby","numeric-heading");
  dialog.innerHTML = `<div class="dialog-head"><h2 id="numeric-heading">数值范围</h2><button type="button" data-close aria-label="关闭范围编辑">×</button></div>
    <p class="hint">点选牌类后批量赋权。格内数字是有正权重的组合数。花色组合可单独调整。</p>
    <div class="numeric-scroll"><div class="numeric-grid" aria-label="169 种起手牌"></div></div>
    <div class="numeric-tools"><button type="button" data-all>全选牌类</button><button type="button" data-none>取消选择</button><label>相对权重<input data-weight type="number" value="1" min="0" max="1" step="any"></label><button type="button" data-set>赋权所选</button><button type="button" data-remove>移除所选</button></div>
    <p data-selected class="hint"></p><details class="numeric-details"><summary></summary><div class="numeric-combos"></div></details>
    <details><summary>用文本替换范围</summary><p class="hint">如 QQ+, AJs+@0.5, AsJs@0.25。对子向上展开，非对子固定高牌和同花类型。具体组合覆盖牌类，重复牌类或重复具体组合将报错。</p>
    <label>范围表达式<textarea data-expression rows="2"></textarea></label><button type="button" data-parse>解析并替换草稿</button></details>
    <label>载入命名范围<select data-saved><option value="">选择范围</option></select></label>
    <p data-count role="status"></p><p data-error role="alert"></p><button type="button" class="primary" data-apply>应用范围</button>`;
  const get = sel => dialog.querySelector(sel);
  const buttons = new Map();
  const blocked = new Set(known);
  function action(selector,fn) {
    get(selector).onclick = () => {
      get("[data-error]").textContent = "";
      try {fn();} catch (error) {get("[data-error]").textContent = error.message;}
    };
  }
  function paint() {
    for (const [hand,button] of buttons) {
      const n = model.combos.get(hand).filter(cards => draft.get(model.key(cards)) > 0).length;
      button.lastChild.textContent = n || "·";
      button.classList.toggle("in-range",n > 0);
      button.setAttribute("aria-pressed",String(selected.has(hand)));
    }
    get("[data-selected]").textContent = "已选 "+selected.size+" 个牌类";
    const counts = model.counts(draft,known);
    get("[data-count]").textContent = "输入 "+counts.input+" 组 · 阻挡 "+counts.blocked+" 组 · 有效 "+counts.active+" 组";
    get(".numeric-details summary").textContent = focus+" 的花色组合";
  }
  function paintDetails() {
    get(".numeric-combos").replaceChildren(...model.combos.get(focus).map(cards => {
      const id = model.key(cards);
      const label = document.createElement("label");
      label.textContent = cards.join(" ")+(cards.some(card => blocked.has(card)) ? "（阻挡）" : "");
      const input = document.createElement("input");
      input.type = "number"; input.min = 0; input.max = 1; input.step = "any";
      input.value = draft.get(id) ?? "";
      input.placeholder = "未加入";
      input.oninput = () => {
        try {
          if (input.validity.badInput) throw Error("请输入数值");
          if (!input.value) draft.delete(id);
          else draft.set(id,model.weight(input.value));
          input.setCustomValidity("");
          paint();
        } catch (error) {input.setCustomValidity(error.message);input.reportValidity();}
      };
      label.append(input);
      return label;
    }));
  }
  function refresh() {paint();paintDetails();}
  for (const hand of model.classes) {
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex=hand===focus?0:-1;
    button.append(hand,document.createElement("small"));
    button.onclick = () => {
      focusHand(hand);
      if (selected.has(hand)) selected.delete(hand); else selected.add(hand);
      refresh();
    };
    buttons.set(hand,button);
    get(".numeric-grid").append(button);
  }
  function focusHand(hand) {
    buttons.get(focus).tabIndex=-1;
    focus=hand;
    buttons.get(focus).tabIndex=0;
  }
  get(".numeric-grid").addEventListener("keydown",event=>{
    const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-13,ArrowDown:13}[event.key];
    if(step===undefined||event.target!==buttons.get(focus))return;
    event.preventDefault();
    const index=model.classes.indexOf(focus);
    const next=Math.max(0,Math.min(model.classes.length-1,index+step));
    focusHand(model.classes[next]);
    buttons.get(focus).focus();
    refresh();
  });
  action("[data-set]",() => {
    const w = model.weight(get("[data-weight]").value);
    for (const hand of selected) for (const cards of model.combos.get(hand)) draft.set(model.key(cards),w);
    refresh();
  });
  action("[data-remove]",() => {
    for (const hand of selected) for (const cards of model.combos.get(hand)) draft.delete(model.key(cards));
    refresh();
  });
  action("[data-all]",() => {model.classes.forEach(h => selected.add(h));paint();});
  action("[data-none]",() => {selected.clear();paint();});
  action("[data-parse]",() => {draft = model.parse(get("[data-expression]").value);refresh();});
  const savedSelect = get("[data-saved]");
  try {
    const raw = window.RiverHistory ? window.RiverHistory.readRanges() : localStorage.getItem("river-notes.ranges.v1");
    const saved = new Map(Object.entries(JSON.parse(raw || "{}")));
    for (const name of saved.keys()) savedSelect.add(new Option(name,name));
    savedSelect.onchange = () => {
      if (!saved.has(savedSelect.value)) return;
      try {
        const items = saved.get(savedSelect.value).trim().split(/\r?\n/).map(line => {
          const [a,b,weight="1"] = line.trim().split(/\s+/);
          return {cards:[a,b],weight};
        });
        draft = model.fromRows(items);refresh();get("[data-error]").textContent = "";
      } catch (error) {get("[data-error]").textContent = error.message;}
    };
  } catch {get("[data-error]").textContent = "无法读取命名范围。";}
  action("[data-apply]",() => {
    if ([...dialog.querySelectorAll(".numeric-combos input")].some(n => !n.reportValidity())) return;
    const {active} = model.counts(draft,known);
    if (active > limit) throw Error("有效组合 "+active+" 组，当前每方最多 "+limit+" 组，请缩小范围。");
    apply(model.entries(draft));dialog.close();
  });
  action("[data-close]",() => dialog.close());
  dialog.addEventListener("close",() => dialog.remove(),{once:true});
  document.body.append(dialog);refresh();dialog.showModal();
}
