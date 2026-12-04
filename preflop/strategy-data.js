/* Imported, explicitly sourced strategy data. Teaching bands never become numeric solver data. */
const PreflopStrategyData = (() => {
  "use strict";
  const schemaVersion = 1;
  const maxFileBytes = 8 * 1024 * 1024;
  const maxNodes = 32;
  const ranks = "23456789TJQKA", suits = "cdhs";
  const seats = {6:["UTG","HJ","CO","BTN","SB","BB"],9:["UTG","UTG+1","UTG+2","LJ","HJ","CO","BTN","SB","BB"]};
  const groups = ["fold","call","raise"];
  const handIndexes = new WeakMap();
  const tolerance = 1e-8;
  const insist = (ok,message) => {if (!ok) throw Error(message);};
  const own = (object,key) => Object.prototype.hasOwnProperty.call(object,key);
  function object(value,keys,label) {
    insist(value && typeof value === "object" && !Array.isArray(value) &&
      [Object.prototype,null].includes(Object.getPrototypeOf(value)),label+"必须是对象。");
    insist(Object.keys(value).length === keys.length && keys.every(key=>own(value,key)) &&
      Object.keys(value).every(key=>keys.includes(key)),label+"字段不完整或包含未支持字段。");
  }
  function text(value,label,max=160) {
    insist(typeof value === "string" && value.trim().length>0 && value.length<=max && !/[\u0000-\u001f\u007f]/.test(value),label+"文本无效。");
    return value;
  }
  function identifier(value,label) {
    insist(typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(value),label+"需为简短字母、数字、点、横线或下划线。");
  }
  function number(value,min,max,label) {
    insist(typeof value === "number" && Number.isFinite(value) && value>=min && value<=max,label+"数值无效。");
    return value;
  }
  const near = (a,b) => Math.abs(a-b)<=tolerance;
  function cardId(value) {
    insist(typeof value === "string" && /^[2-9TJQKA][cdhs]$/.test(value),"组合必须使用 Ac、Td 等两字符牌名。");
    return ranks.indexOf(value[0])*4+suits.indexOf(value[1]);
  }
  function handClass(cards) {
    const sorted=cards.map(cardId).sort((a,b)=>b-a), high=sorted[0]>>2, low=sorted[1]>>2;
    return ranks[high]+ranks[low]+(high===low?"":sorted[0]%4===sorted[1]%4?"s":"o");
  }
  function validateContext(context) {
    object(context,["game","tableSize","mode","hero","opponent","effectiveStackBB","smallBlindBB","bigBlindBB","anteBB","straddleBB","rake","openingPolicy","history"],"节点条件");
    insist(context.game === "NLHE" && [6,9].includes(context.tableSize),"当前仅支持六人或九人无限注德州扑克，桌型需为数字 6 或 9。");
    insist(["open","vsOpen","vsThreeBet"].includes(context.mode),"不支持该节点场景。");
    number(context.effectiveStackBB,2,10000,"有效筹码");
    insist(context.smallBlindBB===0.5 && context.bigBlindBB===1 && context.anteBB===0 && context.straddleBB===0,
      "当前导入支持 0.5/1 BB、无前注、无 straddle 的普通桌。");
    insist(["raise_or_fold","limp_allowed"].includes(context.openingPolicy),"需要明确开池行动树是否允许 limp。");
    object(context.rake,["type","percent","capBB","noFlopNoDrop"],"抽水条件");
    insist(["none","percentage"].includes(context.rake.type) && typeof context.rake.noFlopNoDrop === "boolean","抽水模型无效。");
    number(context.rake.percent,0,100,"抽水比例");number(context.rake.capBB,0,10000,"抽水上限");
    insist(context.rake.type === "none" ? context.rake.percent===0 && context.rake.capBB===0 : context.rake.percent>0 && context.rake.capBB>0,
      "抽水类型、比例和上限不一致。");
    const positions=seats[context.tableSize],hero=positions.indexOf(context.hero),opponent=positions.indexOf(context.opponent);
    insist(hero>=0,"我的位置不属于该桌型。");
    if (context.mode === "open") insist(hero<positions.length-1 && context.opponent===null,"BB 无人开池节点或开池对手条件无效。");
    else if (context.mode === "vsOpen") insist(opponent>=0 && opponent<hero,"开池者必须在我之前行动。");
    else insist(opponent>hero && hero<positions.length-1,"3-bet 者位置与此前行动不匹配。");
    const expectedLength=context.mode === "vsThreeBet"?positions.length:hero;
    insist(Array.isArray(context.history) && context.history.length===expectedLength,"需要完整的此前行动线，不能省略前位弃牌或尚待行动座位。");
    let currentBet=1,lastRaise=1;
    for (const [index,entry] of context.history.entries()) {
      object(entry,["position","action","toBB"],"此前行动");
      insist(entry.position===positions[index],"此前行动顺序与桌型不一致。");
      const isRaise=context.mode === "vsOpen"?index===opponent:context.mode === "vsThreeBet"&&(index===hero||index===opponent);
      insist(entry.action===(isRaise?"raise":"fold"),"当前只收录无冷跟的开池、面对开池、面对 3-bet 节点。");
      if (!isRaise) insist(entry.toBB===null,"弃牌不应携带下注金额。");
      else {
        number(entry.toBB,0,context.effectiveStackBB,"此前加注累计额");
        insist(entry.toBB>currentBet && (entry.toBB+ tolerance>=currentBet+lastRaise || near(entry.toBB,context.effectiveStackBB)),"此前加注小于最小合法增量。");
        lastRaise=Math.max(lastRaise,entry.toBB-currentBet);currentBet=entry.toBB;
      }
    }
    return {currentBet,lastRaise,callAllowed:context.mode!=="open"||context.openingPolicy==="limp_allowed"};
  }
  function validateActions(actions,context,betting) {
    insist(Array.isArray(actions) && actions.length>=2 && actions.length<=12,"节点行动树需包含 2～12 个动作。");
    const ids=new Set(),byKind={fold:[],call:[],raise:[]},raiseSizes=new Set();
    for (const action of actions) {
      object(action,["id","kind","toBB"],"动作");identifier(action.id,"动作标识");
      insist(!ids.has(action.id) && groups.includes(action.kind),"动作标识重复或类型不支持。");ids.add(action.id);byKind[action.kind].push(action);
      if (action.kind === "fold") insist(action.toBB===null,"弃牌动作不应携带累计额。");
      else if (action.kind === "call") insist(action.toBB===betting.currentBet,"跟注累计额与此前下注不一致。");
      else {
        number(action.toBB,0,context.effectiveStackBB,"加注累计额");
        insist(action.toBB>betting.currentBet && (action.toBB+tolerance>=betting.currentBet+betting.lastRaise || near(action.toBB,context.effectiveStackBB)),"加注动作不合法。");
        insist(!raiseSizes.has(action.toBB),"同一节点不能重复收录相同加注尺度。");raiseSizes.add(action.toBB);
      }
    }
    insist(byKind.fold.length===1 && byKind.call.length===(betting.callAllowed?1:0),"行动树的弃牌或跟注选项与节点条件不一致。");
    insist(betting.currentBet<context.effectiveStackBB?byKind.raise.length>0:byKind.raise.length===0,"全下条件与加注选项不一致。");
    return {ids,byKind};
  }
  function validateDataset(input) {
    object(input,["schemaVersion","id","label","source","evDefinition","nodes"],"策略文件");
    insist(input.schemaVersion===schemaVersion,"不支持该策略文件版本。");identifier(input.id,"数据集标识");text(input.label,"数据集名称",100);
    object(input.source,["name","solver","solverVersion","origin","license","generatedAt"],"数据来源");
    for (const key of ["name","solver","solverVersion","origin","license"]) text(input.source[key],"来源 "+key,key==="origin"||key==="license"?500:160);
    text(input.source.generatedAt,"生成时间",40);
    insist(/^\d{4}-\d{2}-\d{2}T/.test(input.source.generatedAt) && Number.isFinite(Date.parse(input.source.generatedAt)),"生成时间必须是有效 ISO 日期。");
    object(input.evDefinition,["unit","reference"],"EV 定义");
    insist(input.evDefinition.unit==="bb" && input.evDefinition.reference==="decision_incremental","EV 必须以 BB 表示当前决策后的增量收益，不能混用整手净 EV。");
    insist(Array.isArray(input.nodes) && input.nodes.length>0 && input.nodes.length<=maxNodes,"一个文件可包含 1～32 个完整节点。");
    const nodeIds=new Set(),nodeKeys=new Set();
    for (const node of input.nodes) {
      object(node,["id","label","context","actions","combos"],"策略节点");identifier(node.id,"节点标识");text(node.label,"节点名称",120);
      insist(!nodeIds.has(node.id),"节点标识重复。");nodeIds.add(node.id);
      const betting=validateContext(node.context),tree=validateActions(node.actions,node.context,betting);
      const key=JSON.stringify([node.context.game,node.context.tableSize,node.context.mode,node.context.hero,node.context.opponent,node.context.effectiveStackBB,
        node.context.smallBlindBB,node.context.bigBlindBB,node.context.anteBB,node.context.straddleBB,node.context.rake.type,node.context.rake.percent,
        node.context.rake.capBB,node.context.rake.noFlopNoDrop,node.context.openingPolicy,node.context.history,node.actions]);
      insist(!nodeKeys.has(key),"同一数据集存在重复的节点条件与行动树。");nodeKeys.add(key);
      insist(Array.isArray(node.combos) && node.combos.length===1326,"每个节点必须显式包含全部 1326 个物理组合；缺失不能当作零权重。");
      const seen=new Set();let reached=0;
      for (const combo of node.combos) {
        object(combo,["cards","reachWeight","actions"],"物理组合");
        insist(Array.isArray(combo.cards) && combo.cards.length===2,"每个组合需要两张底牌。");
        const ids=combo.cards.map(cardId).sort((a,b)=>a-b),comboKey=ids.join("/");
        insist(ids[0]!==ids[1] && !seen.has(comboKey),"底牌重复或存在顺序相反的重复组合。");seen.add(comboKey);
        number(combo.reachWeight,0,1,"节点到达权重");reached+=combo.reachWeight;
        insist(Array.isArray(combo.actions) && combo.actions.length===node.actions.length,"每个组合必须显式给出所有行动树动作。");
        const actionIds=new Set();let total=0;
        for (const item of combo.actions) {
          object(item,["id","frequency","ev"],"组合动作");
          insist(tree.ids.has(item.id) && !actionIds.has(item.id),"组合动作标识未知或重复。");actionIds.add(item.id);
          total+=number(item.frequency,0,1,"动作频率");
          if (item.ev!==null) {
            number(item.ev,-1e7,1e7,"动作 EV");
            if (item.id===tree.byKind.fold[0].id) insist(Math.abs(item.ev)<=tolerance,"弃牌的当前决策增量 EV 应为 0；请检查 EV 参考点。");
          }
        }
        insist(near(total,1)||(combo.reachWeight===0&&near(total,0)),"可达组合的动作频率之和必须为 1；不会自动归一化错误数据。");
      }
      insist(reached>0,"节点没有任何正到达权重的组合。");
    }
    const serialized=JSON.stringify(input);
    insist(new TextEncoder().encode(serialized).length<=maxFileBytes,"策略文件过大，请按节点拆分为不超过 8 MB 的文件。");
    return JSON.parse(serialized);
  }
  function findNode(dataset,nodeId) {
    const node=dataset.nodes.find(value=>value.id===nodeId);insist(node,"未找到当前策略节点。");return node;
  }
  function summarizeRows(node,rows) {
    const reachWeight=rows.reduce((total,row)=>total+row.reachWeight,0);
    const actions={};
    for (const kind of groups) {
      const originals=node.actions.filter(action=>action.kind===kind),ids=new Set(originals.map(action=>action.id));
      const available=originals.length>0;
      let weightedFrequency=0,weightedEV=0,missingEV=false;
      for (const row of rows) if (row.reachWeight>0) {
        for (const action of row.actions) if (ids.has(action.id)) {
          const weight=row.reachWeight*action.frequency;weightedFrequency+=weight;
          if (weight>0) {if (action.ev===null) missingEV=true;else weightedEV+=weight*action.ev;}
        }
      }
      let ev=null;
      if (reachWeight>0 && available) {
        if (weightedFrequency>0 && !missingEV) ev=weightedEV/weightedFrequency;
        else if (weightedFrequency===0 && originals.length===1) {
          let total=0,missing=false;
          for (const row of rows) if (row.reachWeight>0) {
            const action=row.actions.find(action=>action.id===originals[0].id);
            if (action.ev===null) missing=true;else total+=row.reachWeight*action.ev;
          }
          if (!missing) ev=total/reachWeight;
        }
      }
      actions[kind]={available,frequency:available&&reachWeight>0?weightedFrequency/reachWeight:null,ev};
    }
    return {totalCombos:rows.length,activeCombos:rows.filter(row=>row.reachWeight>0).length,reachWeight,
      status:reachWeight>0?"available":"unreachable",actions};
  }
  function handDetail(dataset,nodeId,hand) {
    const node=findNode(dataset,nodeId);
    let index=handIndexes.get(node);
    if (!index) {
      index=new Map();
      for (const combo of node.combos) {const key=handClass(combo.cards);if(!index.has(key))index.set(key,[]);index.get(key).push(combo);}
      handIndexes.set(node,index);
    }
    const rows=index.get(hand)||[];
    insist(rows.length>0,"无效起手牌类型。");return {hand,...summarizeRows(node,rows)};
  }
  function nodeSummary(dataset,nodeId) {const node=findNode(dataset,nodeId);return summarizeRows(node,node.combos);}
  function matchingNodes(dataset,query) {
    return dataset.nodes.filter(node=>node.context.tableSize===Number(query.tableSize) && node.context.mode===query.mode &&
      node.context.hero===query.hero && node.context.opponent===(query.mode==="open"?null:query.opponent));
  }
  function createRepository(factory,dbName="poker_strategy_imports_v1") {
    if (factory===undefined) {try {factory=globalThis.indexedDB;} catch(error) {factory=null;}}
    let pending;
    function open() {
      if (!pending) pending=new Promise((resolve,reject)=>{
        if (!factory) return reject(Error("此环境暂不支持本地策略存储。"));
        const request=factory.open(dbName,1);
        request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("datasets"))request.result.createObjectStore("datasets",{keyPath:"id"});};
        request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();pending=null;};resolve(db);};
        request.onerror=()=>{pending=null;reject(Error("策略存储暂时无法打开，原数据已保留。"));};
        request.onblocked=()=>{pending=null;reject(Error("策略存储正在被其他窗口升级，请稍后重试。"));};
      });
      return pending;
    }
    async function transaction(mode,operation) {
      const db=await open();
      return new Promise((resolve,reject)=>{
        let value;const tx=db.transaction("datasets",mode),store=tx.objectStore("datasets");
        const request=operation(store);request.onsuccess=()=>{value=request.result;};
        tx.oncomplete=()=>resolve(value);
        tx.onabort=tx.onerror=()=>reject(Error("策略数据保存或读取失败，原有数据未被覆盖。"));
      });
    }
    return {
      async list(){return (await transaction("readonly",store=>store.getAll())).map(validateDataset);},
      async save(input){const data=validateDataset(input);await transaction("readwrite",store=>store.put(data));return data;},
      async remove(id){identifier(id,"数据集标识");await transaction("readwrite",store=>store.delete(id));}
    };
  }
  return Object.freeze({schemaVersion,maxFileBytes,maxNodes,validateDataset,handDetail,nodeSummary,matchingNodes,createRepository,handClass});
})();
if (typeof module!=="undefined"&&module.exports) module.exports=PreflopStrategyData;
