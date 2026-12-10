/* Read-only adapters: teaching stays qualitative and custom heads-up nodes require exact keys. */
const StrategyData=(()=>{
  "use strict";
  const node=typeof module==="object",S=node?require("./schema"):StrategySchema;
  const C=node?require("../data/strategy/catalog"):StrategyCatalog;
  const L=node?require("../preflop/library"):typeof PreflopLibrary==="undefined"?null:PreflopLibrary;
  const P=node?require("../preflop/public-examples"):typeof PreflopPublicExamples==="undefined"?null:PreflopPublicExamples;
  const deepFreeze=x=>{
    if(x&&typeof x==="object"&&!Object.isFrozen(x)){
      Object.freeze(x);for(const child of Object.values(x))deepFreeze(child);
    }
    return x;
  };
  deepFreeze(C);
  const cache=new Map(),loaded=new Set();
  const describe=(d,quality=d.qualityStatus)=>({datasetId:d.datasetId,datasetVersion:d.datasetVersion,
    sourceType:d.sourceType,qualityStatus:quality,label:d.sourceType==="solver"&&quality!=="converged"?
      "Solver 数据 / 未达标":S.labels[d.sourceType]});
  const source=key=>Object.hasOwn(C.datasets,key)?C.datasets[key]:null;
  function provenance(q){
    if(q?.sourceKind==="public_example"&&q.resultVersion===source("public").datasetVersion)return describe(source("public"));
    if(q?.sourceKind==="local_equilibrium"&&q.resultVersion==="sc1"&&C.models[q.resultId]?.modelHash===q.modelHash&&
      Object.hasOwn(C.approved,q.questionId))return describe(source("sc1"));
    return null;
  }
  const unavailable=(status,reason,meta=null)=>({status,reason,sourceType:null,datasetId:null,datasetVersion:null,
    legalActions:null,frequency:null,actionEV:null,quality:null,uncertainty:null,applicability:null,
    scorable:false,...(meta&&{...describe(meta),quality:meta.qualityStatus,applicability:meta.applicability})});
  function available(r){
    return deepFreeze({status:"available",reason:null,...describe(r),legalActions:r.legalActions,frequency:r.frequency,
      actionEV:r.actionEV,quality:r.qualityStatus,uncertainty:r.uncertainty,applicability:r.applicability,
      scorable:r.scorable,teaching:r.teaching??null,record:r});
  }
  function readChunk(file){
    if(!node||!Object.hasOwn(C.chunks,file))throw Error("未知题包");
    return require("../tools/strategy-catalog.cjs").readChunk(file);
  }
  async function register(file,rows){
    const pin=C.chunks[file];
    if(!Object.hasOwn(C.chunks,file)||!Array.isArray(rows)||rows.length!==pin.count||
      await S.hash(rows)!==pin.contentHash)throw Error("策略题包指纹不符");
    const pending=[];
    for(const q of rows){
      const record=S.validateBody(S.question(q,C));
      const contentHash=C.approved[q.questionId];
      if(!contentHash||!provenance(q))throw Error("策略来源未登记");
      pending.push([q.questionId,available({...record,contentHash})]);
    }
    for(const [id,result] of pending)cache.set(id,result);
    loaded.add(file);
  }
  function getSpot(size,mode,hero,opponent){
    const spot=L?.getSpot(size,mode,hero,opponent);
    if(!spot||!source(spot.metadata.version))return null;
    return spot;
  }
  function handClass(hand){
    if(typeof hand==="string")return hand;
    if(!S.cards(hand,2))return null;
    const ranks="23456789TJQKA",ordered=hand.slice().sort((a,b)=>ranks.indexOf(b[0])-ranks.indexOf(a[0]));
    const [a,b]=ordered;
    return a[0]+b[0]+(a[0]===b[0]?"":a[1]===b[1]?"s":"o");
  }
  function matches(q,r){
    for(const k of ["datasetId","datasetVersion","heroPosition","opponentPosition","heroView","street","tableSize",
      "effectiveStackBB","potType","modelHash","resultId","nodeId","actingPlayer","ante","rake","sourceType"])
      if(q[k]!==undefined&&q[k]!==r[k])return false;
    for(const k of ["board","actionHistory","blinds"])if(q[k]!==undefined&&JSON.stringify(q[k])!==JSON.stringify(r[k]))return false;
    return !q.hand||Array.isArray(q.hand)&&q.hand.slice().sort().join()===r.hand.slice().sort().join();
  }
  function preflop(q){
    const {tableSize,mode,heroPosition:hero,opponentPosition:opp}=q,hand=handClass(q.hand);
    if(q.effectiveStackBB!==100||!hand||!mode||!hero)return unavailable("missing","缺少对应筹码深度或完整翻前节点");
    if(q.datasetId==="camp-public"){
      const n=P?.nodes.find(n=>n.context.tableSize===tableSize&&n.context.mode===mode&&n.context.hero===hero&&
        (n.context.opponent??null)===(opp??null));
      const ex=n&&P.examples.find(e=>e.nodeId===n.id&&e.hand===hand);
      if(!ex)return unavailable("missing","公开案例未覆盖该手牌");
      const a=Object.entries(ex.actions).filter(([,v])=>v.available);
      return available({...S.defaults(source("public")),tableSize,heroPosition:hero,opponentPosition:opp??null,
        street:"preflop",effectiveStackBB:100,handClass:hand,legalActions:a.map(([k])=>k),frequency:a.map(([,v])=>v.frequency),
        actionEV:a.map(([,v])=>v.ev),evUnit:"BB",evReference:"fold-zero",sizing:n});
    }
    const spot=getSpot(tableSize,mode,hero,opp);
    if(!spot)return unavailable("missing","没有匹配的位置和行动线");
    const d=source(spot.metadata.version);
    if((q.datasetId&&q.datasetId!==d.datasetId)||(q.datasetVersion&&q.datasetVersion!==d.datasetVersion)||
       q.ante||q.rake||q.actionHistory?.length||(q.blinds&&q.blinds.join()!==".5,1"&&q.blinds.join()!=="0.5,1"))
      return unavailable("incompatible","教学表不适用该版本、行动线或收费条件",d);
    let teaching;
    try{teaching=L.recommend(spot,hand);}catch{return unavailable("incompatible","手牌无效",d);}
    if(!teaching.reachable)return unavailable("unreachable","该组合无法经前置行动到达此节点",d);
    return available({...S.defaults(d),tableSize,positions:L.positions[tableSize],heroPosition:hero,opponentPosition:opp??null,
      effectiveStackBB:100,blinds:[.5,1],ante:0,street:"preflop",actingPlayer:hero,heroView:spot.inPosition==null?null:spot.inPosition?"IP":"OOP",
      legalActions:spot.actions,actionHistory:[mode],rangeFormat:"169-hand-classes",handClass:hand,teaching,
      sizing:{openTo:spot.openTo??null,raiseTo:spot.raiseTo??null},sourceName:spot.metadata.source});
  }
  async function lookup(q){
    if(!q||typeof q!=="object")return unavailable("incompatible","缺少查询条件");
    const board=q.board??[],n={preflop:0,flop:3,turn:4,river:5}[q.street];
    if(!S.cards(board,q.board!==undefined&&q.street?n:board.length)||
      (Array.isArray(q.hand)&&!S.cards([...q.hand,...board],board.length+2)))return unavailable("incompatible","牌面冲突或阻挡");
    if(q.street==="preflop")return preflop(q);
    if(!q.questionId&&q.tableSize!==2)return unavailable("missing","尚无适用数据，标准桌翻后未覆盖");
    if(!q.questionId&&(!q.modelHash||!q.actionHistory||!q.hand||!q.board||!q.heroPosition||!q.street))
      return unavailable("incompatible","请明确受限模型、位置、手牌、公共牌和行动线");
    if(q.questionId&&!Object.hasOwn(C.approved,q.questionId))return unavailable("missing","没有此题目版本");
    if(node&&!cache.has(q.questionId)){
      for(const file of Object.keys(C.chunks)){
        if(!loaded.has(file))await register(file,readChunk(file));
        if(cache.has(q.questionId))break;
      }
    }else if(!node&&typeof ScenarioProvider!=="undefined"&&!cache.has(q.questionId)){
      if(q.questionId)await ScenarioProvider.getQuestion(q.questionId);
      else{
        const result=Object.keys(C.models).find(k=>C.models[k].modelHash===q.modelHash);
        const cell=ScenarioProvider.coverage.find(c=>c.street===q.street&&c.resultIds.includes(result));
        if(cell)await ScenarioProvider.listQuestions(cell);
      }
    }
    const hit=q.questionId?cache.get(q.questionId):[...cache.values()].find(x=>matches(q,x.record));
    if(!hit)return unavailable("missing","尚无适用数据");
    if(!matches(q,hit.record))return unavailable("incompatible","型号、牌面或行动线与本题不一致",source("sc1"));
    if(hit.record.reach===0)return unavailable("unreachable","该节点到达概率为零",source("sc1"));
    return hit;
  }
  return Object.freeze({lookup,provenance,getSpot,register,source,readChunk,
    battleSource:()=>describe(source("v21")),teachingSource:spot=>describe(source(spot.metadata.version))});
})();
if(typeof module==="object")module.exports=StrategyData;
