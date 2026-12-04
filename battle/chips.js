const BattleChips = (() => {
  "use strict";

  const denominations = Object.freeze([
    {value:25000, face:"#363C48", stripe:"#E5BF87", text:"#FFF4D5", groups:12, pattern:"double", label:"25K"},
    {value:5000, face:"#278EA1", stripe:"#F3E4C7", text:"#071D24", groups:8, pattern:"block", label:"5K"},
    {value:1000, face:"#D2A14B", stripe:"#282326", text:"#201B17", groups:6, pattern:"square", label:"1K"},
    {value:500, face:"#7D60A8", stripe:"#F1DDF7", text:"#FFFFFF", groups:12, pattern:"fine", label:"500"},
    {value:100, face:"#3158A5", stripe:"#C8E9FC", text:"#FFFFFF", groups:8, pattern:"double", label:"100"},
    {value:25, face:"#248E77", stripe:"#F5E2B8", text:"#051E1A", groups:6, pattern:"block", label:"25"},
    {value:5, face:"#CA5452", stripe:"#F4E6C6", text:"#201116", groups:8, pattern:"fine", label:"5"},
    {value:1, face:"#E8DFC9", stripe:"#247267", text:"#142F29", groups:6, pattern:"cut", label:"1"}
  ].map(Object.freeze));

  const edge = Object.freeze({
    double:"M18.6 3.8v4.1m2.8-4.1v4.1",
    block:"M17.2 4.1H22.8L22 8.9H18Z",
    square:"M17.9 4.2h4.2v4.2h-4.2z",
    fine:"M20 3.7v5.5",
    cut:"M18.5 4.2h3l-.8 3.9h-1.4z"
  });
  const exact = new Intl.NumberFormat("zh-CN");
  const short = new Intl.NumberFormat("zh-CN",{notation:"compact",maximumFractionDigits:1});

  function model(amount,{maxGroups=3,maxLayers=4}={}) {
    if (!Number.isSafeInteger(amount) || amount<0) throw RangeError("筹码必须是非负安全整数。");
    const breakdown = [];
    let rest = amount;
    for (const denomination of denominations) {
      const count = Math.floor(rest/denomination.value);
      if (!count) continue;
      const total = count*denomination.value;
      breakdown.push({denomination,count,total});
      rest -= total;
    }
    const shown = breakdown.slice(0,maxGroups);
    const groups = shown.map(group => ({...group,layers:Math.min(group.count,maxLayers)}));
    return {amount,breakdown,groups,hiddenAmount:amount-shown.reduce((sum,group)=>sum+group.total,0)};
  }

  function svg(tag,attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [name,value] of Object.entries(attrs)) el.setAttribute(name,value);
    return el;
  }

  function disc(denomination) {
    const {value,face,stripe,text,groups,pattern,label} = denomination;
    const chip = svg("svg",{class:"battle-chip-disc",viewBox:"0 0 40 43","data-denomination":value,focusable:"false"});
    chip.append(
      svg("circle",{cx:20,cy:22,r:17,fill:face,stroke:"#08171A","stroke-width":1}),
      svg("path",{d:"M3 21a17 17 0 0 0 34 0v2a17 17 0 0 1-34 0z",fill:"#071014","fill-opacity":.5}),
      svg("circle",{cx:20,cy:20,r:17,fill:face,stroke:"#08171A","stroke-width":1}),
      svg("circle",{cx:20,cy:20,r:11.4,fill:"#0A151A","fill-opacity":.14,stroke:stripe,"stroke-width":.8,"stroke-opacity":.85}),
      svg("circle",{cx:20,cy:20,r:9.8,fill:"none",stroke:stripe,"stroke-width":.45,"stroke-opacity":.6}));
    for (let index=0;index<groups;index++) {
      const line = pattern==="double" || pattern==="fine";
      chip.append(svg("path",{d:edge[pattern],transform:`rotate(${index*360/groups} 20 20)`,
        fill:line?"none":stripe,stroke:line?stripe:"none","stroke-width":pattern==="double"?1.15:1.65}));
    }
    const mark = svg("text",{x:20,y:20.5,"dominant-baseline":"central","text-anchor":"middle",
      "font-family":"system-ui, sans-serif","font-weight":900,"font-size":label.length>2?8.4:10.5,fill:text});
    mark.textContent = label;
    chip.append(mark);
    return chip;
  }

  function node(amount,{compact=false,maxGroups=3,maxLayers=4}={}) {
    const wrap = document.createElement("span");
    wrap.className = "battle-chips"+(compact?" battle-chips-compact":"");
    wrap.setAttribute("aria-hidden","true");
    if (!amount) return wrap;
    const {groups,hiddenAmount} = model(amount,{maxGroups,maxLayers});
    function badge(className,text,title) {
      const item = document.createElement("span");
      item.className = className;
      item.dataset.mark = text[0];
      item.classList.toggle("is-long",text.length>5);
      item.textContent = text;
      item.title = title;
      return item;
    }
    for (const {denomination,count,layers} of groups) {
      const group = document.createElement("span");
      group.className = "battle-chip-group";
      group.style.setProperty("--battle-chip-layers",layers);
      for (let index=0;index<layers;index++) {
        const chip = disc(denomination);
        chip.style.setProperty("--battle-chip-layer",index);
        group.append(chip);
      }
      if (count>layers) group.append(badge("battle-chip-count","×"+short.format(count),exact.format(count)+" 枚 × "+denomination.value));
      wrap.append(group);
    }
    if (hiddenAmount) wrap.append(badge("battle-chip-overflow","+"+short.format(hiddenAmount),"其余筹码 "+exact.format(hiddenAmount)));
    return wrap;
  }

  return {denominations,model,node};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BattleChips;
