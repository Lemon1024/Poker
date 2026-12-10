/* Strategy Data v1. Verification is bound to independently published hashes. */
const StrategySchema=(()=>{
  "use strict";
  const labels=Object.freeze({solver:"Solver 数据 / 收敛","public-example":"公开案例",heuristic:"项目启发式",
    "monte-carlo":"抽样估计","range-enumeration":"指定范围枚举"});
  const check=(ok,why)=>{if(!ok)throw Error("策略数据校验失败 · "+why);};
  const canonical=(_,v)=>v&&typeof v==="object"&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v;
  async function hash(v){
    const raw=new TextEncoder().encode(JSON.stringify(v,canonical));
    const bytes=await crypto.subtle.digest("SHA-256",raw);
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function seal(record){
    const {contentHash,...body}=record;
    return {...body,contentHash:await hash(body)};
  }
  const cards=(xs,n)=>Array.isArray(xs)&&xs.length===n&&new Set(xs).size===n&&
    xs.every(c=>typeof c==="string"&&/^[2-9TJQKA][cdhs]$/.test(c));
  function range(rows,board){
    const seen=new Set();
    check(Array.isArray(rows)&&rows.length&&rows.length<=1326,"组合数量");
    for(const {cards:pair,weight} of rows){
      check(cards([...pair,...board],2+board.length)&&Number.isFinite(weight)&&weight>=0&&weight<=1,"组合、权重或阻挡");
      const key=pair.slice().sort().join("");
      check(!seen.has(key),"重复组合");seen.add(key);
    }
    check(rows.some(r=>r.weight>0),"空范围");
  }
  function defaults(meta){
    return {...meta,schemaVersion:1,solverName:null,solverVersion:null,algorithm:null,iterations:null,
      convergenceStatus:null,tableSize:null,positions:null,heroPosition:null,opponentPosition:null,effectiveStackBB:null,
      blinds:null,ante:null,rake:null,potType:null,street:null,board:[],actionHistory:[],actingPlayer:null,heroView:null,
      rangeFormat:null,range:null,hand:null,legalActions:null,betSizingTree:null,frequency:null,actionEV:null,
      evUnit:null,evReference:null,uncertainty:null,standardError:null,confidenceInterval:null,effectiveSampleSize:null,
      blockers:[],reach:null,unreachableReason:null,scorable:false};
  }
  function question(q,catalog){
    const m=catalog.models[q.resultId];
    check(m&&m.modelHash===q.modelHash&&q.sourceKind==="local_equilibrium"&&q.curriculumNamespace==="custom"&&
      q.originTableSize===null&&q.resultVersion==="sc1"&&m.iterations===q.quality.iterations&&
      m.exploitabilityBB===q.quality.exploitabilityBB&&m.exploitabilityBB<=.02,"模型来源或收敛");
    const seat=q.heroView,other=seat==="IP"?"OOP":"IP";
    check(m.positions[seat]===q.heroSeat&&m.familyId===q.familyId,"行动位置");
    return {...defaults(catalog.datasets.sc1),questionId:q.questionId,modelHash:q.modelHash,resultId:q.resultId,
      solverName:"本地受限双人模型",solverVersion:m.engine,algorithm:m.algorithm,iterations:m.iterations,
      convergenceStatus:"converged",tableSize:2,positions:m.positions,heroPosition:q.heroSeat,
      opponentPosition:m.positions[other],effectiveStackBB:20,blinds:[.5,1],ante:0,rake:0,
      potType:q.familyId.split("-")[0],street:q.street,board:q.board,hand:q.heroCards,texture:q.texture,
      actionHistory:[q.preflopLine,q.history],nodeId:q.nodeId,actingPlayer:q.heroSeat,heroView:seat,
      rangeFormat:"physical-root-weights",rootBoardLength:m.rootBoardLength,range:m.range,legalActions:q.actions.map(a=>a.action),
      betSizingTree:q.actions.flatMap(a=>a.rawActionIds.map(raw=>({action:a.action,raw}))),
      modelTree:m.tree,unitsPerBB:m.unitsPerBB,frequency:q.actions.map(a=>a.frequency),
      actionEV:q.actions.map(a=>a.evBB??null),evUnit:"BB",evReference:"decision_incremental",
      uncertainty:{exploitabilityBB:m.exploitabilityBB,deltaBB:q.actions.map(a=>a.deltaBB??null),
        drift:q.actions.map(a=>a.drift??null)},blockers:[...q.board,...q.heroCards],reach:q.actualInfosetReach,
      scorable:q.gradingEligibility==="ev",applicability:q.limitations};
  }
  function validateBody(r){
    check(r.schemaVersion===1&&Object.hasOwn(labels,r.sourceType),"版本或来源");
    for(const k of ["datasetId","datasetVersion","sourceName","sourceLicense","retrievedAt","createdAt","validatedAt","qualityStatus"])
      check(typeof r[k]==="string"&&r[k].length,k);
    check(r.applicability?.length&&["chips","BB",null].includes(r.evUnit),"适用条件或单位");
    check(["decision_incremental","hand-start","fold-zero",null].includes(r.evReference),"EV 基准");
    const n={preflop:0,flop:3,turn:4,river:5}[r.street];
    check(cards(r.board,n)&&(!r.hand||cards([...r.hand,...r.board],n+2)),"冲突牌");
    if(r.range)for(const side of ["ip","oop"])range(r.range[side],r.board.slice(0,r.rootBoardLength??n));
    if(r.reach!==null)check(Number.isFinite(r.reach)&&r.reach>=0&&r.reach<=1,"到达概率");
    if(r.frequency!==null)check(r.frequency.length===r.legalActions.length&&
      r.frequency.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(r.frequency.reduce((a,b)=>a+b,0)-1)<1e-6,"概率");
    if(r.actionEV!==null)check(r.evUnit&&r.evReference&&r.actionEV.length===r.legalActions.length&&
      r.actionEV.every(x=>x===null||Number.isFinite(x)),"EV");
    if(r.betSizingTree)for(const a of r.betSizingTree){
      check(r.legalActions.includes(a.action)&&typeof a.raw==="string"&&
        (["check","call","fold"].includes(a.action)?a.raw===a.action:
        ["bet","raise"].includes(a.action)&&a.raw.split(":")[0]===a.action&&/^(bet|raise):[1-9]\d*$/.test(a.raw)),
        "非法下注树");
    }
    if(r.sourceType==="solver")check(r.iterations>0&&r.solverVersion&&r.algorithm&&r.convergenceStatus&&
      (!r.scorable||r.convergenceStatus==="converged"&&r.qualityStatus==="converged"&&r.reach>0),"求解质量");
    if(r.sourceType==="heuristic")check(!r.frequency&&!r.actionEV&&!r.scorable,"定性教学越界");
    if(r.sourceType==="monte-carlo")check(r.effectiveSampleSize>0&&Number.isFinite(r.standardError)&&r.standardError>=0,"抽样误差");
    if(r.sourceType==="range-enumeration")check(r.range&&r.uncertainty,"范围覆盖与误差");
    return r;
  }
  async function validate(r){
    validateBody(r);
    check((await seal(r)).contentHash===r.contentHash,"内容指纹");
    if(r.sourceType==="solver"){
      const catalog=typeof module==="object"?require("../data/strategy/catalog"):StrategyCatalog;
      check(catalog.approved[r.questionId]===r.contentHash,"未通过独立来源审核");
    }
    return r;
  }
  function migrate(r){
    check(r?.schemaVersion===1,"未知版本，请保留原始数据");
    return structuredClone(r);
  }
  return Object.freeze({hash,seal,cards,labels,defaults,question,validate,validateBody,migrate});
})();
if(typeof module==="object")module.exports=StrategySchema;
