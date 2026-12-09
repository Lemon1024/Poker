/* Shared presentation only. Each caller supplies EV in its own reference frame. */
const RiverDecision = (() => {
  "use strict";
  function compare(rows, qualified) {
    const complete = rows.length > 0 && rows.every(row => Number.isFinite(row.ev));
    const known = rows.length > 0 && rows.every(row => Number.isFinite(row.frequency));
    const ranked = complete ? rows.slice().sort((a,b) => b.ev-a.ev) : [];
    const best = qualified && known && complete ? ranked[0] : null;
    const common = best ? rows.slice().sort((a,b) => b.frequency-a.frequency)[0] : null;
    // Only distinguish numbers resolved at the displayed precision. No statistical interval is implied.
    const highlight = !!best && ranked.length > 1 && best.ev-ranked[1].ev >= .01;
    const totals = {};
    const actions = rows.map(row => {
      const kind = row.action.split(":")[0];
      totals[kind] = known ? (totals[kind] || 0) + row.frequency : null;
      return {...row, gap:complete ? Math.max(0, ranked[0].ev-row.ev) : null};
    });
    return {actions,best,common,highlight,totals};
  }
  function element(tag, text, style) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (style) n.className = style;
    return n;
  }
  function bar(action, frequency) {
    const track = element("span", "", "decision-track");
    track.setAttribute("aria-hidden","true");
    track.dataset.kind = action.split(":")[0];
    if (Number.isFinite(frequency)) {
      const fill = element("span");
      fill.style.width = (100*frequency)+"%";
      track.append(fill);
    } else track.hidden = true;
    return track;
  }
  function cards(container, list) {
    const symbols = {s:"♠",h:"♥",c:"♣",d:"♦"};
    container.replaceChildren(...list.map(c => {
      const tile = element("span", (c[0]==="T"?"10":c[0])+symbols[c[1]], "river-card");
      tile.dataset.suit = c[1];
      return tile;
    }));
  }
  function amount(value) {
    if (!Number.isFinite(value)) return "—";
    if (value>0 && value<.005) return "<0.01";
    if (value<0 && value>-.005) return ">−0.01";
    return value.toFixed(2);
  }
  function paint(view, {container, best, label, percent, unit, description}) {
    best.hidden = !view.best;
    best.textContent = !view.best ? "" : view.highlight ?
      "最高行动 EV · "+label(view.best.action)+"  "+amount(view.best.ev)+" "+unit :
      "最高行动 EV "+amount(view.best.ev)+" "+unit+" · 多个动作接近，仅供参考";
    const rows = view.actions.map(move => {
      const row = element("article", "", "decision-row");
      row.dataset.action = move.action;
      if (move.gap===0 && view.highlight) row.classList.add("decision-leading");
      const title = element("header");
      title.append(element("strong",label(move.action)),element("span",percent(move.frequency),"size-frequency"));
      const figures = element("div");
      const gap = move.gap===null ? "差 —" : move.gap===0 && view.highlight ? "最高 · 差 0" : "差 "+amount(move.gap);
      figures.append(element("span","EV "+amount(move.ev)+" "+unit,"size-ev"),element("span",gap,"size-gap"));
      row.append(title,bar(move.action,move.frequency),figures);
      if (description) row.append(element("small",description(move),"size-amount"));
      return row;
    });
    for (const [kind,total] of Object.entries(view.totals)) {
      if (view.actions.filter(a=>a.action.startsWith(kind+":")).length>1)
        rows.push(element("p",label(kind)+"合计 "+percent(total),"decision-total"));
    }
    container.replaceChildren(...rows);
  }
  function mix(container, view, label, percent) {
    container.replaceChildren();
    if (!view.rangePossible) {
      container.textContent="双方范围都走不到这个节点，无法统计行动频率。";
      return;
    }
    for (const [action,frequency] of Object.entries(view.rangeMix)) {
      const item=element("div",label(action)+" "+percent(frequency),"decision-mix");
      item.dataset.action=action;
      item.append(bar(action,frequency));
      container.append(item);
    }
  }
  function replies(panel,branch,label,percent,prettyHand) {
    panel.replaceChildren();
    if (!branch) return;
    if (!branch.reachable) {
      panel.append(element("p","这手牌按当前策略不会走到这条下注分支，无法统计对手的回应。","hint"));
      return;
    }
    for (const reply of branch.replies) {
      const continues=reply.action!=="fold";
      const row=element(continues?"details":"div","","response-row");
      row.dataset.response=reply.action;
      const head=element(continues?"summary":"span",label(reply.action));
      const frequency=reply.possible && reply.frequency===0?"<0.01%":percent(reply.frequency);
      head.append(element("span",frequency,"response-frequency"),bar(reply.action,reply.frequency));
      row.append(head);
      if (continues) {
        if (!reply.possible) row.append(element("p","这个回应的概率为零，没有可统计的对手组合。","hint"));
        else for (const [key,title] of Object.entries({stronger:"比你强",tie:"与你打平",weaker:"比你弱"})) {
          const group=reply.groups[key], item=element("div","","response-group");
          item.append(element("strong",title+"  "+percent(group.fraction)));
          if (group.top.length) item.append(element("small","占这次回应的比重："+group.top.map(
            entry=>prettyHand(entry.hand)+" "+percent(entry.share)).join("、")));
          row.append(item);
        }
      }
      panel.append(row);
    }
  }
  const ranks = "AKQJT98765432";
  function handClass(hand) {
    const [a,b]=hand.split(" "), x=a[0],y=b[0];
    if (x===y) return x+y;
    return (ranks.indexOf(x)<ranks.indexOf(y)?x+y:y+x)+(a[1]===b[1]?"s":"o");
  }
  function matrix(container, hands, pick, selected) {
    const groups=new Map();
    for (const hand of hands) {
      const c=handClass(hand);
      if (!groups.has(c)) groups.set(c,[]);
      groups.get(c).push(hand);
    }
    const cells=document.createDocumentFragment();
    for (const [i,x] of Array.from(ranks).entries()) for (const [j,y] of Array.from(ranks).entries()) {
      const c=i===j?x+y:i<j?x+y+"s":y+x+"o";
      const matches=groups.get(c) || [];
      const button=element("button",c);
      button.type="button";button.dataset.class=c;button.disabled=!matches.length;
      button.setAttribute("aria-label",c+" · "+matches.length+" 个可达组合");
      button.setAttribute("aria-pressed",String(matches.includes(selected)));
      button.onclick=()=>pick(matches);
      cells.append(button);
    }
    container.replaceChildren(cells);
  }
  return {compare,bar,cards,paint,mix,replies,handClass,matrix};
})();
if (typeof module!=="undefined" && module.exports) module.exports=RiverDecision;
