/* Derived statistics. Inputs are existing session snapshots and frozen answer events. */
const TrainingAnalytics=(()=>{
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const Teaching=node?require("./session.js"):TrainingSession;
  const Scenario=node?require("./scenario-state.js"):ScenarioState;
  const day=86400000, actionKinds=["accepted","equivalent","loss"], teachingTiers=["high","low","avoid"];
  const present=x=>typeof x==="string"&&x.length>0;
  const validTime=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=8.64e15;
  const eventTime=e=>validTime(e.time)?e.time:null;
  const tuple=parts=>JSON.stringify(parts);
  const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
  const latest=events=>events.reduce((n,e)=>eventTime(e)!==null?Math.max(n??0,e.time):n,null);
  const countDistinct=values=>new Set(values).size;
  const increment=(map,key,initial)=>{
    if(!map.has(key))map.set(key,initial());
    return map.get(key);
  };
  function ordered(events) {
    const ids=new Set();
    return events.filter(e=>e&&typeof e==="object").slice().sort((a,b)=>
      (eventTime(a)??Infinity)-(eventTime(b)??Infinity)).filter(e=>{
      if(!present(e.id))return true;
      if(ids.has(e.id))return false;
      ids.add(e.id);
      return true;
    });
  }
  function sample(n,legacy) {
    if(legacy||n<10)return "insufficient";
    return n<30?"preliminary":"enough";
  }
  function inPeriod(e,period,now) {
    return period!=="last30"||eventTime(e)!==null&&e.time>=now-30*day&&e.time<=now;
  }

  function teachingStats(state,period,now) {
    if(!state)return null;
    const events=ordered(state.events??[]),seen=new Set(),groups=new Map();
    for(const e of events){
      const q=e.question;
      if(!q||!present(q.hand)||!present(q.mode)||!present(q.hero)||!teachingTiers.includes(e.tier)||e.source==="review")continue;
      const rangeVersion=present(e.rangeVersion)?e.rangeVersion:null;
      const legacy=!rangeVersion||eventTime(e)===null||!present(e.source);
      const key=tuple([rangeVersion,Teaching.questionKey(q)]);
      if(seen.has(key))continue;
      seen.add(key);
      if(!inPeriod(e,period,now))continue;
      const group=increment(groups,tuple([rangeVersion,legacy]),()=>({
        rangeVersion,legacy,first:0,high:0,low:0,avoid:0,breakdown:new Map(),lastTime:null
      }));
      const {mode,hero}=q,opponent=q.opponent??null,handGroup=Teaching.handGroup(q.hand);
      const detail=increment(group.breakdown,tuple([mode,hero,opponent,handGroup]),()=>({
        mode,hero,opponent,handGroup,first:0,high:0,low:0,avoid:0
      }));
      for(const item of [group,detail]){item.first++;item[e.tier]++;}
      if(eventTime(e)!==null)group.lastTime=Math.max(group.lastTime??0,e.time);
    }
    const rows=[...groups.values()].map(g=>({...g,breakdown:[...g.breakdown.values()]}));
    return {first:seenInGroups(rows),groups:rows,lastTime:latest(events),rangeVersion:state.rangeVersion??null,
      due:Teaching.reviewQueue(state,now).length};
  }

  function scenarioScope(q) {
    return [Scenario.unit(q),q.datasetId??null,q.datasetVersion??null,q.sourceType??null,q.qualityStatus??null,
      q.modelHash??null,q.resultId??null,q.groupingVersion??null,q.heroSeat??null,q.originTableSize===null?"custom":q.originTableSize??null];
  }
  function physicalIdentity(q) {
    if(!present(q.nodeId)||!present(q.history))return null;
    if(present(q.hand)&&q.street==="preflop")return tuple([q.nodeId,q.hand,q.history]);
    if(!Array.isArray(q.heroCards)||q.heroCards.length!==2||!Array.isArray(q.board))return null;
    return tuple([q.nodeId,q.heroCards.slice().sort(),q.board,q.history]);
  }
  function rulesKey(rules) {
    return rules&&typeof rules==="object"?Object.keys(rules).sort().map(k=>[k,rules[k]]):null;
  }
  function scenarioContext(e) {
    const q=e.question,rules=e.rules,version=rules?.version??null;
    const sourceKind=q.sourceKind??null,sourceMatches=present(sourceKind)&&e.sourceKind===sourceKind;
    const known=[q.datasetId,q.datasetVersion,q.modelHash,q.resultId,q.resultVersion,q.groupingVersion,
      q.sourceType,q.qualityStatus,q.familyId,q.street,q.curriculumNamespace,q.syllabusVersion,version].every(present);
    const knownTable=q.originTableSize===null||Number.isSafeInteger(q.originTableSize);
    const evUnit=q.evUnit??rules?.evUnit??(version==="interval-v1"&&q.gradingEligibility==="ev"?"BB":null);
    const legacy=!known||!knownTable||!sourceMatches||eventTime(e)===null||sourceKind==="local_equilibrium"&&!present(q.heroView);
    return {
      unit:Scenario.unit(q),datasetId:q.datasetId??null,datasetVersion:q.datasetVersion??null,
      sourceKind,sourceType:q.sourceType??null,qualityStatus:q.qualityStatus??null,label:q.label??null,
      originTableSize:q.originTableSize??null,familyId:q.familyId??null,heroView:q.heroView??null,
      street:q.street??null,mode:e.mode,modelHash:q.modelHash??null,resultId:q.resultId??null,
      groupingVersion:q.groupingVersion??null,gradingVersion:version,gradingEligibility:q.gradingEligibility??null,evUnit,legacy
    };
  }
  function evLoss(e,context) {
    const q=e.question,g=e.grade;
    if(context.legacy||context.evUnit!=="BB"||context.sourceType!=="solver"||
      context.sourceKind!=="local_equilibrium"||q.status!=="ready"||context.qualityStatus!=="converged"||
      q.datasetVersion!==q.resultVersion||q.gradingEligibility!=="ev")return null;
    if(![g.loss,g.lower,g.upper].every(n=>Number.isFinite(n)&&n>=0)||g.lower>g.loss||g.upper<g.loss)return null;
    if(!Array.isArray(q.actions)||!q.actions.some(a=>a.action===e.answer)||
      !q.actions.every(a=>Number.isFinite(a.evBB)&&Number.isFinite(a.deltaBB)&&a.deltaBB>=0))return null;
    return g.loss;
  }
  function actionStats(events,context) {
    const accepted=events.filter(e=>e.grade?.kind==="accepted").length;
    const equivalent=events.filter(e=>e.grade?.kind==="equivalent").length;
    const loss=events.filter(e=>e.grade?.kind==="loss").length;
    const reference=events.filter(e=>e.grade?.kind==="reference").length;
    const graded=events.filter(e=>actionKinds.includes(e.grade?.kind));
    const losses=graded.map(e=>evLoss(e,context));
    return {gradable:graded.length,accepted,equivalent,loss,reference,
      unclassified:events.length-graded.length-reference,
      averageLossBB:losses.every(n=>n!==null)?mean(losses):null};
  }
  function frequencyStats(events) {
    const scored=events.filter(e=>e.grade?.kind==="frequency"&&Number.isFinite(e.grade.similarity)&&
      e.grade.similarity>=0&&e.grade.similarity<=100&&typeof e.grade.matched==="boolean");
    return {samples:scored.length,matched:scored.filter(e=>e.grade.matched).length,
      averageSimilarity:mean(scored.map(e=>e.grade.similarity))};
  }
  function seenInGroups(rows){return rows.reduce((sum,g)=>sum+g.first,0);}
  function scenarioStats(state,period,now) {
    if(!state)return {action:null,frequency:null,favorites:null,lastTime:null};
    const byMode={action:new Map(),frequency:new Map()},seen=new Set();
    const events=ordered(state.events??[]).filter(e=>present(e.question?.questionId)&&Object.hasOwn(byMode,e.mode));
    for(const e of events){
      if(e.review===true||e.repeated===true||e.hinted===true)continue;
      const scope=scenarioScope(e.question),identity=physicalIdentity(e.question);
      const keys=[tuple([scope,e.mode,Scenario.key(e.question)])];
      if(identity)keys.push(tuple([scope,e.mode,identity]));
      if(keys.some(key=>seen.has(key)))continue;
      keys.forEach(key=>seen.add(key));
      if(!inPeriod(e,period,now))continue;
      const context=scenarioContext(e),groupKey=tuple([scope,e.mode,rulesKey(e.rules),context.evUnit,
        context.gradingEligibility,context.legacy,e.sourceKind??null]);
      const group=increment(byMode[e.mode],groupKey,()=>({context,events:[]}));
      group.events.push(e);
    }
    // The review queue and favorites use their existing contracts. These totals
    // are current queue sizes and are independent of the answer date filter.
    const due=Scenario.reviewEntries({...state,events:events.filter(e=>e.grade),favorites:state.favorites??[]});
    function result(mode,calculate) {
      const groups=[...byMode[mode].values()].map(({context,events})=>({
        ...context,first:events.length,lastTime:latest(events),sample:sample(events.length,context.legacy),
        ...calculate(events,context)
      }));
      const modeEvents=events.filter(e=>e.mode===mode);
      const pending=due.filter(e=>e.mode===mode);
      return {first:seenInGroups(groups),groups,due:pending.length,lastTime:latest(modeEvents),
        ...(mode==="action"&&{gradable:groups.reduce((sum,g)=>sum+g.gradable,0)})};
    }
    return {action:result("action",actionStats),frequency:result("frequency",frequencyStats),
      favorites:countDistinct((state.favorites??[]).filter(present)),lastTime:latest(events)};
  }

  function analyze(teaching,scenario,{period="all",now=Date.now()}={}) {
    const lesson=teachingStats(teaching,period,now),result=scenarioStats(scenario,period,now);
    const dates=[lesson?.lastTime,result.lastTime].filter(validTime);
    return {teaching:lesson,...result,lastTime:dates.length?Math.max(...dates):null};
  }
  function similarQuestions(original,pool,seen) {
    const scope=tuple(scenarioScope(original)),identity=physicalIdentity(original);
    if(!identity||![original.datasetId,original.datasetVersion,original.modelHash,original.resultId].every(present))return [];
    const prior=new Set([identity]);
    for(const q of seen)if(tuple(scenarioScope(q))===scope)prior.add(physicalIdentity(q));
    return pool.filter(q=>{
      const key=physicalIdentity(q);
      if(!key||prior.has(key)||q.questionId===original.questionId||tuple(scenarioScope(q))!==scope||
        q.nodeId!==original.nodeId||q.history!==original.history||tuple(q.board)!==tuple(original.board))return false;
      prior.add(key);
      return true;
    });
  }

  function summarizeRound(round) {
    const answers=round.answers??[],groups=new Map();
    for(const e of answers){
      if(!e.question||e.mode!==round.mode)continue;
      const context=scenarioContext(e);
      const key=tuple([scenarioScope(e.question),e.mode,rulesKey(e.rules),context.evUnit,
        context.gradingEligibility,context.legacy,e.sourceKind??null]);
      increment(groups,key,()=>({context,events:[]})).events.push(e);
    }
    const calculate=round.mode==="frequency"?frequencyStats:actionStats;
    return {answered:answers.length,groups:[...groups.values()].map(({context,events})=>({
      ...context,answered:events.length,...calculate(events,context)
    }))};
  }
  return {analyze,summarizeRound,similarQuestions,scenarioScope,physicalIdentity};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TrainingAnalytics;
