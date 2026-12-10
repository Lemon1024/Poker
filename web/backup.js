/* Portable application data, shared by the offline page and the Node regression suite. */
const PokerBackup = (() => {
  "use strict";
  const node=typeof module!=="undefined" && module.exports;
  const training=node?require("../training/session.js"):TrainingSession;
  const engine=(node?require("./equity.js"):createPokerEngine)();
  const solver=node?require("../strategy/solver.js"):createRiverSolver;
  const checkpointStore=node?require("./checkpoint-store.js"):PokerCheckpoint;
  const keys={history:"river-notes.history.v1",ranges:"river-notes.ranges.v1",training:training.key,
    checkpoint:checkpointStore.key,library:checkpointStore.libraryKey};
  const algorithm=solver({kind:"kuhn"}).algorithm;
  const rangeVersion=training.fresh().rangeVersion;
  const check=(condition,message)=>{if (!condition) throw Error(message);};
  const object=v=>v!==null && typeof v==="object" && !Array.isArray(v);
  const optionalText=v=>v===undefined || typeof v==="string";
  const prob=n=>Number.isFinite(n) && n>=0 && n<=1+1e-12;
  const same=(a,b)=>Math.abs(a-b)<1e-8;
  const read=(store,k,fallback)=>JSON.parse(store.getItem(k)??JSON.stringify(fallback));
  const handId=r=>r.id || "v1/"+r.time+"/"+JSON.stringify(r.request);
  function probabilities(row) {
    return row && [row.win,row.tie,row.loss,row.equity].every(prob) &&
      same(row.win+row.tie+row.loss,1) && same(row.win+row.tie/2,row.equity);
  }
  function validateRecord(record) {
    check(object(record) && typeof record.time==="string" && Number.isFinite(Date.parse(record.time)) &&
      optionalText(record.name) && (record.name||"").length<=100 && optionalText(record.note) &&
      (record.note||"").length<=2000 && optionalText(record.id),"局面元数据无效");
    const {request,result}=record;
    const prepared=engine.prepare(request);
    const fixed=prepared.fixed,b=prepared.board.length;
    check(object(result) && ["exact_flop","exact_turn","showdown","monte_carlo"].includes(result.method) &&
      Array.isArray(result.rows) && probabilities(result),"局面结果无效");
    const current=result.engineVersion===engine.engineVersion;
    check(optionalText(result.engineVersion) && (!result.engineVersion || result.engineVersion.trim()) &&
      optionalText(request.rangeName),"局面版本或范围名称无效");
    const expectedMethod=fixed?"monte_carlo":({3:"exact_flop",4:"exact_turn",5:"showdown"})[b];
    check(result.method===expectedMethod || (!current && !fixed && b<5 && result.method==="monte_carlo"),"计算方法与街道不符");
    const allowed=new Map(prepared.range.map(({hand,weight})=>[hand.map(id=>engine.cards[id]).sort().join(" "),weight]));
    check(result.rows.length===(prepared.fixed?0:allowed.size),"结果与范围不一致");
    const maxWeight=Math.max(...prepared.range.map(row=>row.weight));
    const summary={win:0,tie:0,loss:0},counts={winning:0,tied:0,losing:0},shares={...counts};
    let mass=0;
    for (const r of result.rows) {
      const k=Array.isArray(r?.cards)?r.cards.slice().sort().join(" "):"";
      check(allowed.has(k) && r.weight===allowed.get(k) && [-1,0,1].includes(r.current) && probabilities(r),"组合结果无效");
      allowed.delete(k);
      const mustCount=current || result.method==="exact_turn" || result.method==="exact_flop";
      if (mustCount || [r.wins,r.ties,r.losses,r.total].some(n=>n!==undefined)) check([r.wins,r.ties,r.losses,r.total].every(n=>Number.isSafeInteger(n) && n>=0) &&
        r.total>0 && r.wins+r.ties+r.losses===r.total && same(r.wins/r.total,r.win) && same(r.ties/r.total,r.tie),"终局计数无效");
      if (mustCount || r.total!==undefined) {
        const expected=({exact_turn:44,exact_flop:990,showdown:1})[result.method];
        if (expected) check(r.total===expected,"枚举终局数与街道不符");
      }
      const w=r.weight/maxWeight,relation=r.current===1?"winning":r.current===0?"tied":"losing";
      for (const field of Object.keys(summary)) summary[field]+=w*r[field];
      mass+=w;counts[relation]++;shares[relation]+=w;
    }
    if (!fixed) for (const field of Object.keys(summary))
      check(same(summary[field]/mass,result[field]),"组合汇总与局面结果不符");
    if ((current && !fixed) || result.currentCounts || result.currentShares) for (const k of Object.keys(counts))
      check(!fixed && result.currentCounts?.[k]===counts[k] && prob(result.currentShares?.[k]) &&
        same(result.currentShares[k],shares[k]/mass),"关系统计无效");
    const needsNext=!fixed && ["exact_flop","exact_turn"].includes(result.method);
    if (current && needsNext) check(Array.isArray(result.nextCards),"缺少下一张牌统计");
    if (result.nextCards!==undefined) {
      check(needsNext && Array.isArray(result.nextCards) && result.nextCards.length===prepared.deck.length,"下一张牌统计无效");
      const seen=new Set(prepared.deck.map(n=>engine.cards[n]));
      let probability=0;
      const marginals={win:0,tie:0,loss:0};
      for (const c of result.nextCards) {
        check(c && seen.delete(c.card) && prob(c.probability),"下一张牌或概率无效");
        const available=result.rows.filter(row=>!row.cards.includes(c.card));
        const weight=available.reduce((sum,row)=>sum+row.weight/maxWeight,0);
        check(c.combos===available.length && c.removed===result.rows.length-c.combos &&
          same(c.probability,weight/((48-b)*mass)),"阻挡组合数或发牌概率无效");
        check(c.combos?probabilities(c) && Number.isFinite(c.deltaPoints) && same(c.deltaPoints,100*(c.equity-result.equity)):
          c.probability===0 && [c.win,c.tie,c.loss,c.equity,c.deltaPoints].every(v=>v===null),"条件权益无效");
        probability+=c.probability;
        for (const field of Object.keys(marginals)) marginals[field]+=c.probability*(c[field]??0);
      }
      check(same(probability,1) && Object.keys(marginals).every(k=>same(marginals[k],result[k])),"下一张牌概率汇总不符");
    }
    if (current && fixed) check(result.sampling,"缺少翻前抽样参数");
    if (result.sampling!==undefined) {
      const s=result.sampling;
      check(fixed && s && s.prng==="mulberry32" && s.seed===prepared.seed && s.samples===prepared.samples &&
        [s.wins,s.ties,s.losses].every(n=>Number.isSafeInteger(n) && n>=0) &&
        s.wins+s.ties+s.losses===s.samples && Number.isFinite(s.standardError) && s.standardError>=0,"抽样参数无效");
      const mean=(s.wins+s.ties/2)/s.samples;
      const se=Math.sqrt((s.wins*(1-mean)**2+s.ties*(0.5-mean)**2+s.losses*mean**2)/(s.samples*(s.samples-1)));
      check(same(s.wins/s.samples,result.win) && same(s.ties/s.samples,result.tie) && same(se,s.standardError),"抽样结果与统计量不符");
    }
    return {...record,id:handId(record),name:record.name||"",note:record.note||"",
      result:{...result,engineVersion:result.engineVersion || "legacy-unversioned"}};
  }
  function normalizeCheckpoint(entry) {
    check(object(entry) && entry.model && entry.model.kind!=="kuhn","河牌输入无效");
    solver(entry.model);
    const cp=entry.checkpoint;
    check(cp==null || (object(cp) && typeof cp.algorithm==="string"),"检查点无效");
    let compatible=false;
    if (cp) {
      try {compatible=solver(entry.model,null,cp.algorithm).algorithm===cp.algorithm;} catch { /* Unknown algorithm, retain input. */ }
      if (compatible) solver(entry.model,cp);
    }
    const maxIterations=entry.maxIterations??5000,seconds=entry.seconds??30;
    check(Number.isSafeInteger(maxIterations) && maxIterations>0 && maxIterations<=10000000 &&
      Number.isSafeInteger(seconds) && seconds>0 && seconds<=86400,"求解预算无效");
    if (compatible) check(maxIterations>=cp.iterations,"迭代上限低于检查点的已完成轮数");
    return {model:entry.model,checkpoint:compatible?cp:null,
      sourceAlgorithm:cp?.algorithm || entry.sourceAlgorithm || "legacy-unversioned",maxIterations,seconds,preset:"custom"};
  }
  function validate(b) {
    check(object(b) && b.format==="gto-training-camp" && [1,2].includes(b.schemaVersion) &&
      typeof b.rangeVersion==="string" && typeof b.algorithmVersion==="string","备份格式或版本不兼容");
    check(Array.isArray(b.history) && object(b.ranges) && object(b.training) && Array.isArray(b.checkpoints),"缺少备份数据");
    const ranges=new Map(Object.entries(b.ranges));
    for (const [name,value] of ranges) check(name.trim() && typeof value==="string" &&
      engine.readRange(value).some(r=>r.weight>0),"命名范围无效");
    return {history:b.history.map(validateRecord),ranges,training:training.migrate(b.training,true),
      checkpoints:b.checkpoints.map(normalizeCheckpoint)};
  }
  function localRecords(store) {return read(store,keys.history,[]);}
  function listPage(store,native,query,offset,size) {
    const term=query.trim().toLowerCase();
    const page=native?JSON.parse(native.page(term,offset,size)):{total:0,records:[]};
    const legacy=localRecords(store).filter(({name,note,request})=>[name,note,...request.hero,...(request.villain||request.board)].join(" ").toLowerCase().includes(term));
    const from=Math.max(0,offset-page.total);
    const rows=legacy.slice(from,from+size-page.records.length).map(r=>({...r,id:handId(r),local:true}));
    return {total:page.total+legacy.length,records:page.records.concat(rows)};
  }
  function modifyLocal(store,id,edit) {
    const entries=localRecords(store),index=entries.findIndex(r=>handId(r)===id);
    check(index>=0,"找不到该局面");
    if (edit) Object.assign(entries[index],edit,{id}); else entries.splice(index,1);
    store.setItem(keys.history,JSON.stringify(entries));
  }
  function collect(store,native) {
    const history=localRecords(store).slice();
    if (native) {
      let offset=0;
      do {
        const page=JSON.parse(native.page("",offset,32));
        for (const row of page.records) history.push(JSON.parse(native.getRecord(row.id)));
        offset+=page.records.length;
        if (offset>=page.total || !page.records.length) break;
      } while(true);
    }
    const checkpoints=JSON.parse(checkpointStore.readLibrary(store,native) ?? "[]");
    const active=JSON.parse(checkpointStore.read(store,native) ?? "null");
    if (active) checkpoints.unshift(active);
    return {format:"gto-training-camp",schemaVersion:2,rangeVersion,algorithmVersion:algorithm,
      history,ranges:native?JSON.parse(native.readRanges()):read(store,keys.ranges,{}),
      training:read(store,keys.training,training.fresh()),checkpoints};
  }
  function mergeTraining(existing,incoming) {
    const union=(left,right,key)=>[...new Map([...right,...left].map(v=>[key(v),v])).values()];
    const cmp=(a,b)=>a.time-b.time || a.id.localeCompare(b.id);
    const state={...existing,round:existing.round || incoming.round,
      events:union(existing.events,incoming.events,e=>e.id).sort(cmp),
      archives:union(existing.archives,incoming.archives,a=>a.id),
      mistakes:union(existing.mistakes,incoming.mistakes,training.questionKey),
      rechecks:[...new Set([...existing.rechecks,...incoming.rechecks])]};
    if (existing.round && incoming.round && existing.round.id!==incoming.round.id &&
      !state.archives.some(a=>a.id===incoming.round.id)) state.archives.push({id:incoming.round.id||"import/"+JSON.stringify(incoming.round),
      rangeVersion:incoming.rangeVersion,type:incoming.round.type,ended:incoming.round.shown||0,
      answered:incoming.round.answers.length,reason:"imported"});
    // Other devices may have advanced this very round and since started a different one.
    // Local answers win on conflicts. Matching later events fill the contiguous answer prefix.
    if (state.round) {
      const r=state.round,answers=[...r.answers];
      const events=new Map(state.events.filter(e=>e.roundId===r.id).map(e=>[e.id,e]));
      for (let i=answers.length;i<r.questions.length;i++) {
        const e=events.get(r.id+"/"+i);
        if (!e) break;
        check(training.questionKey(e.question)===training.questionKey(r.questions[i]) &&
          e.rangeVersion===state.rangeVersion && training.grade(r.questions[i],e.action)===e.tier,"答题记录与同编号轮次不符");
        answers.push(e.action);
      }
      const other=incoming.round?.id===r.id?incoming.round:null;
      const completed=answers.length===r.questions.length && state.archives.some(a=>a.id===r.id && a.reason==="completed");
      const index=completed?answers.length:Math.max(r.index,Math.min(answers.length,other?.index||0),answers.length-1);
      state.round={...r,answers,index};
      if (index>r.index && other?.shown!==undefined) state.round.shown=other.shown;
    }
    const learned=training.learning(state);
    state.mistakes=state.mistakes.filter(q=>{
      const l=learned.get(training.questionKey(q));
      return !l?.streak;
    });
    return state;
  }
  function restore(store,native,backup) {
    const data=validate(backup); // Validate every section before planning or writing any mutations.
    const rawTraining=read(store,keys.training,training.fresh());
    const currentTraining=training.migrate(rawTraining,true);
    const current=localRecords(store), ids=new Set(current.map(handId));
    if (native) for (let offset=0;;offset+=100) {
      const page=JSON.parse(native.page("",offset,100));
      page.records.forEach(r=>ids.add(r.id));
      if (offset+100>=page.total) break;
    }
    const fresh=data.history.filter(r=>{if (ids.has(r.id)) return false;ids.add(r.id);return true;});
    const named=new Map(Object.entries(native?JSON.parse(native.readRanges()):read(store,keys.ranges,{})));
    const added=new Map();
    for (const [k,v] of data.ranges) if (!named.has(k)) added.set(k,v);
    const state=mergeTraining(currentTraining,data.training);
    const previousLibrary=checkpointStore.readLibrary(store,native),previousCheckpoint=checkpointStore.read(store,native);
    const library=JSON.parse(previousLibrary ?? "[]");
    const known=JSON.parse(previousCheckpoint ?? "null");
    const cpKey=e=>JSON.stringify([e.model,e.checkpoint]);
    const checkpoints=new Set(library.map(cpKey));
    let active=known;
    if (known) checkpoints.add(cpKey(known));
    for (const c of data.checkpoints) if (!checkpoints.has(cpKey(c))) {
      checkpoints.add(cpKey(c));
      if (c.checkpoint && !active) active=c; else library.push(c);
    }
    const writes=new Map([[keys.training,state]]);
    if (!native) {
      writes.set(keys.history,[...fresh,...current]);
      writes.set(keys.ranges,Object.fromEntries([...named,...added]));
    }
    if (rawTraining.storageSchemaVersion!==2 || rawTraining.rangeVersion!==rangeVersion) {
      const recovery=keys.training+".before."+String(rawTraining.storageSchemaVersion||1)+"."+rawTraining.rangeVersion;
      if (store.getItem(recovery)===null) writes.set(recovery,rawTraining);
    }
    const changed=[];
    let checkpointWritten=false;
    try {
      for (const [key,value] of writes) {
        const before=store.getItem(key),after=JSON.stringify(value);
        if (before===after) continue;
        store.setItem(key,after);changed.push([key,before]);
      }
      const serializedLibrary=JSON.stringify(library);
      if (active!==known || serializedLibrary!==(previousLibrary ?? "[]")) {
        checkpointStore.writeState(store,native,active===known?previousCheckpoint:JSON.stringify(active),serializedLibrary);
        checkpointWritten=true;
      }
      if (native && (fresh.length || added.size))
        check(native.merge(JSON.stringify(fresh),JSON.stringify(Object.fromEntries(added))),"Android 数据库合并失败");
    } catch (error) {
      try {
        if (checkpointWritten) checkpointStore.writeState(store,native,previousCheckpoint,previousLibrary);
      } finally {
        for (const [key,value] of changed.reverse()) if (value===null) store.removeItem(key); else store.setItem(key,value);
      }
      throw error;
    }
    return {history:fresh.length,ranges:added.size,events:state.events.length-currentTraining.events.length};
  }
  return {keys,collect,validate,restore,listPage,modifyLocal,handId,mergeTraining};
})();
if (typeof module!=="undefined" && module.exports) module.exports=PokerBackup;
