/* Numerical training is isolated from the preflop chart, wallet and battle RNG. */
const ScenarioState = (() => {
  "use strict";
  const G=typeof module!=="undefined" && module.exports ? require("./grading.js") : ScenarioGrading;
  const name="river-notes.scenario.v1";
  const fresh=()=>({schemaVersion:1,revision:0,round:null,events:[],archives:[],favorites:[]});
  const ongoing=state=>state.round?.status==="active";
  const copy=value=>typeof structuredClone==="function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  const labels={fold:"弃牌",call:"跟注",raise:"加注",check:"过牌",bet:"下注"};
  const unit=q=>[q.curriculumNamespace,q.syllabusVersion,q.sourceKind,q.resultVersion,
    q.originTableSize,q.familyId,q.heroView,q.street].join("/");
  const key=q=>unit(q)+"/"+q.questionId;
  const unique=questions=>[...new Map(questions.map(q=>[q.questionId,q])).values()];
  const total=(list,fn)=>list.reduce((sum,item)=>sum+fn(item),0);
  const mean=(list,fn)=>list.length ? total(list,fn)/list.length : null;

  function sample(questions,seen) {
    const random=new Uint32Array(questions.length);
    globalThis.crypto?.getRandomValues(random);
    for (let i=questions.length-1;i>0;i--) {
      const j=Math.floor(random[i]/4294967296*(i+1));
      [questions[i],questions[j]]=[questions[j],questions[i]];
    }
    return questions.sort((a,b)=>Number(seen.has(key(a)))-Number(seen.has(key(b))));
  }

  function begin(state,command,now) {
    const {mode,count=10,review=false,config={}}=command;
    if (ongoing(state) && !command.replace) throw Error("请先继续当前轮次，或确认归档后重新开始。");
    if (!["action","frequency"].includes(mode) || ![10,20].includes(count)) throw Error("练习模式或题数无效。");
    const pool=unique(command.questions);
    if (!pool.length || count===20 && pool.length<20) throw Error("当前筛选下没有足够的可练题目。");
    for (const q of pool) {
      if (!q.questionId || q.status!=="ready" || (q.sourceKind==="local_equilibrium" &&
          (!(q.actualInfosetReach>0) || !Number.isFinite(q.quality?.exploitabilityBB) ||
            q.quality.exploitabilityBB<0 || q.quality.exploitabilityBB>.02))) throw Error("题目不可用，请刷新题库。");
      G.validate(q.actions);
    }
    if (ongoing(state)) archive(state,"switched",now);
    const seen=new Set(state.events.filter(e=>e.mode===mode).map(e=>key(e.question)));
    // The visible set and reserves retain the exact same frozen answers for the full round.
    const frozen=copy((review ? pool : sample(pool,seen)).slice(0,count*2));
    const registry=typeof module==="object"?require("../strategy-data/registry"):
      typeof StrategyData!=="undefined"?StrategyData:null;
    for(const q of frozen){
      if(q.datasetId!==undefined)continue;
      const meta=registry?.provenance(q);
      if(meta)Object.assign(q,meta);
    }
    state.round={id:now+"-"+state.revision,mode,review,config:copy(config),started:now,status:"active",
      count:Math.min(count,frozen.length),questions:frozen.slice(0,count),reserve:frozen.slice(count),
      samplingMode:review?"review":"curriculum_balanced",index:0,answers:[]};
  }

  function archive(state,reason,now) {
    const r=state.round;
    if (state.archives.some(a=>a.id===r.id)) return;
    state.archives.push({id:r.id,mode:r.mode,count:r.count,review:r.review,config:r.config,
      answered:r.answers.length,reason,ended:now});
  }

  function reduce(previous,command,expected=previous.revision,now=Date.now()) {
    if (expected!==previous.revision) {
      throw Object.assign(Error("练习进度已在其他页面更新，请按最新进度继续。"),{code:"stale"});
    }
    const state={...previous,revision:previous.revision+1,archives:[...previous.archives]};
    const {type}=command;
    if (type==="start") {
      begin(state,command,now);
      return state;
    }
    if (type==="favorite") {
      const id=command.questionId || state.round?.questions[state.round.index]?.questionId;
      if (!id) throw Error("当前没有可收藏的题目。");
      const ids=new Set(state.favorites);
      if (!ids.delete(id)) ids.add(id);
      state.favorites=[...ids];
      return state;
    }
    if (!ongoing(state)) throw Error("本轮已结束。");
    const r=state.round={...state.round};
    const q=r.questions[r.index];
    const answered=r.answers.length>r.index;
    if (type==="end") {
      archive(state,"abandoned",now);
      state.round=null;
    } else if (type==="next" && answered) {
      r.index++;
      if (r.index===r.count) r.status="completed";
    } else if (type==="skip" && !answered) {
      const remaining=[...r.questions.slice(r.index+1),...r.reserve,q];
      r.questions=[...r.questions.slice(0,r.index),...remaining.slice(0,r.count-r.index)];
      r.reserve=remaining.slice(r.count-r.index);
    } else if (type==="submit" && !answered) {
      const raw=command.answer;
      const grade=r.mode==="frequency" ? G.frequency(q,raw) : G.action(q,raw);
      const repeated=state.events.some(e=>e.mode===r.mode && key(e.question)===key(q));
      const event={id:r.id+"/"+r.index,roundId:r.id,time:now,question:q,mode:r.mode,sourceKind:q.sourceKind,
        samplingMode:r.samplingMode,review:r.review || repeated,repeated,hinted:false,grade,
        answer:r.mode==="frequency" ? raw.map(n=>n/100) : raw,rules:G.rules};
      state.events=[...state.events,event];
      r.answers=[...r.answers,event];
      if (r.answers.length===r.count) archive(state,"completed",now);
    } else {
      throw Error("当前题目状态已变化，请检查作答进度。");
    }
    return state;
  }

  function review(state,questions,mode,originalsOnly=false) {
    const missed=new Set(),seen=new Set(),favorites=new Set(state.favorites);
    for (const e of state.events) {
      if (e.mode!==mode) continue;
      const id=key(e.question);
      seen.add(id);
      if (e.grade.kind==="loss" || e.grade.kind==="frequency" && !e.grade.matched) missed.add(id);
      else if (e.grade.kind!=="reference") missed.delete(id);
    }
    const pool=unique(questions);
    const originals=pool.filter(q=>favorites.has(q.questionId) || missed.has(key(q)));
    if (!originals.length || originalsOnly) return originals;
    const topics=new Set(originals.flatMap(q=>q.topics.map(t=>unit(q)+"/"+t)));
    const ids=new Set(originals.map(key));
    const siblings=pool.filter(q=>!ids.has(key(q)) && q.topics.some(t=>topics.has(unit(q)+"/"+t)));
    return [...siblings.filter(q=>!seen.has(key(q))),...originals,...siblings.filter(q=>seen.has(key(q)))];
  }

  const identity=q=>new URLSearchParams({questionId:q.questionId,resultId:q.resultId,modelHash:q.modelHash,
    nodeId:q.nodeId,heroSeat:q.heroSeat,heroCards:q.heroCards?.join("")||q.hand,groupingVersion:q.groupingVersion,
    resultVersion:q.resultVersion,board:q.board?.join("")||"",history:q.history}).toString();
  function needsReview(e){
    return e.grade.kind==="loss" || (e.grade.kind==="frequency"&&!e.grade.matched);
  }
  function reviewEntries(state,favorites=false){
    const latest=new Map();
    for(const e of state.events){
      const key=(favorites?"":e.mode)+"/"+identity(e.question);
      if(favorites||e.grade.kind!=="reference")latest.set(key,e);
    }
    return Array.from(latest.values()).reverse().filter(e=>favorites?state.favorites.includes(e.question.questionId):needsReview(e));
  }

  function offsets(events) {
    const totals={};
    for (const e of events) {
      e.question.actions.forEach(({action,frequency},i)=>{
        const actual=e.mode==="frequency" ? e.answer[i] : Number(e.answer===action);
        totals[action]=(totals[action] || 0)+actual-frequency;
      });
    }
    const [action,delta]=Object.entries(totals).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]) || b[1]-a[1])[0] || [];
    return action && Math.abs(delta)>1e-9 ? labels[action]+(delta>0?"偏多":"偏少") : "各动作总量接近";
  }

  function progress(state,questions,mode) {
    const keys=new Set(questions.map(q=>typeof q==="string" ? q : key(q)));
    const events=state.events.filter(e=>e.mode===mode && (keys.has(key(e.question)) || keys.has(e.question.questionId)));
    const first=[...new Map(events.filter(e=>!e.review && !e.hinted).map(e=>[key(e.question),e])).values()];
    const rounds=new Set(events.map(e=>e.roundId));
    const comparable=first.length>=30 && new Set(first.map(e=>unit(e.question))).size===1;
    return {distinct:first.length,completed:first.length>=10,lastTime:events.at(-1)?.time ?? null,
      rounds:state.archives.filter(a=>rounds.has(a.id) && a.reason==="completed").length,
      expectedRaises:total(first,e=>e.question.actions.find(a=>a.action==="raise")?.frequency ?? 0),
      actualRaises:total(first,e=>e.mode==="action" ? Number(e.answer==="raise") :
        (e.answer[e.question.actions.findIndex(a=>a.action==="raise")] ?? 0)),
      diagnosis:comparable ? "相对本题组参考分布，"+offsets(first) : "同一单元样本不足，继续练习"};
  }

  function summary(round) {
    const events=round.answers;
    const count=kind=>events.filter(e=>e.grade.kind===kind).length;
    const weak=new Map();
    for (const e of events) {
      if (e.grade.kind==="loss" || e.grade.kind==="frequency" && !e.grade.matched) {
        for (const t of e.question.topics) weak.set(t,(weak.get(t) || 0)+1);
      }
    }
    const freq=events.filter(e=>e.grade.kind==="frequency");
    return {answered:events.length,gradable:events.length-count("reference"),accepted:count("accepted"),
      equivalent:count("equivalent"),loss:count("loss"),similarity:mean(freq,e=>e.grade.similarity),
      matched:freq.filter(e=>e.grade.matched).length,weakTopic:[...weak].sort((a,b)=>b[1]-a[1])[0]?.[0] || null,
      bias:freq.length ? "本轮填写与参考相比，"+offsets(freq) : ""};
  }

  // Cross-tab revision check, event and cursor share a single readwrite transaction.
  async function transact(expected,command) {
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open(name,1);
      request.onupgradeneeded=()=>request.result.createObjectStore("progress");
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    try {
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction("progress",command ? "readwrite" : "readonly");
        const store=tx.objectStore("progress");
        const request=store.get("state");
        let result,failure;
        tx.oncomplete=()=>resolve(result);
        tx.onabort=()=>reject(failure || tx.error || Error("未能保存进度，请重试。"));
        request.onsuccess=()=>{
          try {
            result=request.result ?? fresh();
            if (result.schemaVersion!==1) throw Error("当前进度版本不兼容，已保留原记录。");
            if (command) {
              result=reduce(result,command,expected);
              store.put(result,"state");
            }
          } catch(e) {failure=e;tx.abort();}
        };
      });
    } finally {db.close();}
  }
  const read=()=>transact();
  const commit=(state,command)=>transact(state.revision,command);
  return {read,commit,progress,review,summary,ongoing,fresh,reduce,unit,key,identity,needsReview,reviewEntries};
})();
if (typeof module!=="undefined" && module.exports) module.exports=ScenarioState;
