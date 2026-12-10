/* Shared by the offline training page and its home-screen resume link. */
const TrainingSession = (() => {
  "use strict";
  const chart = typeof module !== "undefined" && module.exports ? require("../preflop/ranges.js") : PreflopRanges;
  const key = "river-notes.training.v1";
  // Existing backup records predate explicit source fields. Keep their serialized shape.
  const sourceKind = event => event.sourceKind ?? "legacy_teaching";
  const modes = Object.keys(chart.modes);
  const spots = {open:[],vsOpen:[],vsThreeBet:[]};
  chart.positions.slice(0,-1).forEach((opener, index) => {
    spots.open.push({mode:"open",hero:opener});
    for (const other of chart.positions.slice(index+1)) {
      spots.vsOpen.push({mode:"vsOpen",hero:other,opponent:opener});
      spots.vsThreeBet.push({mode:"vsThreeBet",hero:opener,opponent:other});
    }
  });

  const questionKey = q => [q.mode,q.hero,q.opponent || "",q.hand].join("/");
  const sameSpot = (a,b) => a.mode === b.mode && a.hero === b.hero && a.opponent === b.opponent;
  const getSpot = q => chart.getSpot(q.mode,q.hero,q.opponent);
  const grade = (q, move) => chart.recommend(getSpot(q),q.hand).tiers?.[move];
  const storageSchemaVersion = 2;
  const fresh = () => ({storageSchemaVersion,rangeVersion:chart.version,round:null,mistakes:[],events:[],archives:[],rechecks:[]});
  const protectedStates = new WeakSet();
  const day = 86400000;
  const id = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  const handGroup = hand => hand.length===2 ? "对子" : hand.endsWith("s") ? "同花" : "非同花";
  const pick = (items, random) => items[Math.floor(random()*items.length)];

  function shuffle(items, random) {
    const shuffled = [...items];
    for (let i=shuffled.length-1;i>0;i--) {
      const j = Math.floor(random()*(i+1));
      [shuffled[i],shuffled[j]] = [shuffled[j],shuffled[i]];
    }
    return shuffled;
  }

  function deal(type, spot, random) {
    const questions = [];
    const used = new Set();
    const cycle = shuffle(modes,random);
    const categories = shuffle(["mixed","raise","call","fold"],random);
    for (let i=0;i<10;i++) {
      const spec = type === "fixed" ? spot : pick(spots[cycle[i%cycle.length]],random);
      const actual = getSpot(spec);
      const available = [], preferred = [];
      for (const hand of chart.hands) {
        const q = {...spec,hand};
        if (used.has(questionKey(q))) continue;
        const advice = chart.recommend(actual,hand);
        if (!advice.reachable) continue;
        available.push(q);
        const category = advice.low.length ? "mixed" :
          advice.primary === actual.actions[0] ? "raise" : advice.primary;
        if (category === categories[i%categories.length]) preferred.push(q);
      }
      const q = pick(preferred.length ? preferred : available,random);
      used.add(questionKey(q));
      questions.push(q);
    }
    return questions;
  }

  // A missed question is due immediately. Successive accepted reviews space it by 1, 3, 7 and 14 days.
  function learning(state) {
    const records = new Map();
    for (const ev of state.events) {
      if (ev.rangeVersion !== state.rangeVersion) continue;
      const key = questionKey(ev.question);
      const item = records.get(key) || {question:ev.question,misses:0,streak:0,due:0,lastReview:null};
      if (ev.tier === "avoid") {item.misses++;item.streak=0;item.due=ev.time;}
      if (ev.source === "review") {
        item.lastReview=ev.time;
        if (ev.tier !== "avoid") item.due=ev.time+day*[1,3,7,14][Math.min(item.streak++,3)];
      }
      records.set(key,item);
    }
    return records;
  }
  function reviewQueue(state,now=Date.now()) {
    const learned = learning(state);
    const questions = new Map(state.mistakes.map(q=>[questionKey(q),q]));
    for (const [k,item] of learned) if (item.lastReview!==null && item.due<=now) questions.set(k,item.question);
    return [...questions.values()].sort((a,b)=>(learned.get(questionKey(a))?.due || 0)-(learned.get(questionKey(b))?.due || 0));
  }
  function canStartMixed() {
    try {
      const sample=deal("mixed",null,()=>0.5);
      return sample.length===10&&sample.every(validQuestion);
    }catch{return false;}
  }
  function archive(state,reason,now) {
    const r=state.round;
    if (!r || state.archives.some(a=>a.id===r.id)) return;
    state.archives.push({id:r.id || id(),type:r.type || "legacy",rangeVersion:state.rangeVersion,
      ended:now,reason,answered:Array.isArray(r.answers)?r.answers.length:0});
  }
  function start(state, type, spot, first, random=Math.random,now=Date.now()) {
    let questions;
    if (type === "review") {
      const available = reviewQueue(state,now).filter(q=>!spot || sameSpot(q,spot));
      if (!available.length) return false;
      questions = available.slice();
      if (first) {
        const index = questions.findIndex(q=>questionKey(q)===questionKey(first));
        if (index >= 0) questions.unshift(questions.splice(index,1)[0]);
      }
      questions = questions.slice(0,10);
    } else if (type === "weak") {
      const learned=learning(state);
      const ranked=reviewQueue(state,now).filter(validQuestion).map(question=>{
        const current=learned.get(questionKey(question));
        return {question,misses:current?.misses??0,due:current?.due??0};
      }).sort((a,b)=>b.misses-a.misses||a.due-b.due);
      questions = ranked.slice(0,10).map(item=>item.question);
      if (!questions.length) return false;
    } else {
      if (type !== "mixed" && (type !== "fixed" || !spot || !Object.hasOwn(spots,spot.mode) ||
          !spots[spot.mode].some(s=>sameSpot(s,spot)))) return false;
      questions = deal(type,spot,random);
    }
    archive(state,ongoing(state.round)?"switched":"completed",now);
    const registry=typeof module==="object"?require("../strategy-data/registry"):
      typeof StrategyData!=="undefined"?StrategyData:null;
    const meta=registry?.teachingSource({metadata:{version:chart.version}});
    // A legacy mistake remains byte-for-byte identical during review.
    if(meta&&["fixed","mixed"].includes(type))questions=questions.map(q=>({...q,...meta}));
    state.round = {id:id(),type,questions,answers:[],index:0,started:now,shown:now};
    if(meta)state.round.strategySource=meta;
    if (type === "review" && spot) {
      state.round.reviewSpot = {mode:spot.mode,hero:spot.hero};
      if (spot.opponent) state.round.reviewSpot.opponent = spot.opponent;
    }
    return true;
  }

  function submit(state, move,now=Date.now()) {
    const r = state.round;
    if (!r || r.index >= r.questions.length || r.answers.length !== r.index) return false;
    const q = r.questions[r.index];
    const tier = grade(q,move);
    if (!["high","low","avoid"].includes(tier)) return false;
    if (!r.id) r.id=id();
    state.events.push({id:r.id+"/"+r.index,roundId:r.id,time:now,rangeVersion:state.rangeVersion,
      question:{...q,...r.strategySource},action:move,tier,source:r.type,elapsedMs:Number.isFinite(r.shown)?Math.max(0,now-r.shown):null});
    state.rechecks=state.rechecks.filter(k=>k!==questionKey(q));
    r.answers.push(move);
    const i = state.mistakes.findIndex(item=>questionKey(item) === questionKey(q));
    if (tier === "avoid" && i < 0) state.mistakes.push(q);
    if (tier !== "avoid" && r.type === "review" && i >= 0) state.mistakes.splice(i,1);
    return true;
  }

  function next(state,now=Date.now()) {
    const r = state.round;
    if (!r || r.index >= r.questions.length || r.answers.length !== r.index+1) return false;
    r.index++; r.shown=now;
    if (!ongoing(r)) archive(state,"completed",now);
    return true;
  }

  function validQuestion(q) {
    return !!q && Object.hasOwn(spots,q.mode) && chart.hands.includes(q.hand) &&
      spots[q.mode].some(s=>sameSpot(s,q)) && chart.recommend(getSpot(q),q.hand).reachable;
  }

  function validRound(r) {
    return r && ["mixed","fixed","weak","review"].includes(r.type) && Array.isArray(r.questions) &&
      r.questions.length>=1 && r.questions.length<=10 && r.questions.every(validQuestion) &&
      Number.isInteger(r.index) && r.index>=0 && r.index<=r.questions.length &&
      Array.isArray(r.answers) && r.answers.length>=r.index && r.answers.length<=Math.min(r.questions.length,r.index+1) &&
      r.answers.every((move,i)=>getSpot(r.questions[i]).actions.includes(move)) &&
      (!r.reviewSpot || (r.type==="review" && r.questions.every(q=>sameSpot(q,r.reviewSpot)))) &&
      (r.id===undefined || text(r.id)) && (r.shown===undefined || time(r.shown)) &&
      (r.started===undefined || time(r.started));
  }
  const text = v=>typeof v==="string" && v.length>0;
  const time = v=>Number.isSafeInteger(v) && v>=0;
  function validEvent(e) {
    const q=e?.question;
    return q && text(e.id) && text(e.roundId) && (time(e.time) || (e.time===null && e.legacy===true)) && text(e.rangeVersion) &&
      text(q.mode) && text(q.hero) && text(q.hand) && (!q.opponent || text(q.opponent)) &&
      text(e.action) && ["high","low","avoid"].includes(e.tier) &&
      (["mixed","fixed","weak","review"].includes(e.source) || (e.legacy===true && e.source==="legacy")) &&
      (e.elapsedMs===null || time(e.elapsedMs)) &&
      (e.rangeVersion!==chart.version || (validQuestion(q) && grade(q,e.action)===e.tier));
  }
  function migrate(input,strict=false) {
      if (!input || !text(input.rangeVersion) || !Array.isArray(input.mistakes) ||
        ![undefined,1,storageSchemaVersion].includes(input.storageSchemaVersion)) throw Error("训练格式不兼容");
      const state={...fresh(),...input};
      const checked=(list,valid)=>{
        if (!Array.isArray(list) || (strict && list.some(v=>!valid(v)))) throw Error("训练记录损坏");
        return list.filter(valid);
      };
      state.events=checked(state.events,validEvent);
      state.archives=checked(state.archives,a=>a && text(a.id) && text(a.type) && text(a.rangeVersion) &&
        time(a.ended) && time(a.answered) && ["switched","completed","imported","range-upgrade","invalid-round"].includes(a.reason) &&
        (!a.legacyAnswers || (Array.isArray(a.legacyAnswers) && a.legacyAnswers.every(entry=>entry &&
          text(entry.question?.hero) && text(entry.question?.hand) && text(entry.action)))));
      state.rechecks=checked(state.rechecks,k=>text(k));
      const unique = new Map();
      for (const q of checked(state.mistakes,q=>state.rangeVersion===chart.version?validQuestion(q):
        q && text(q.mode) && text(q.hand) && text(q.hero))) if (validQuestion(q)) unique.set(questionKey(q),q);
      state.mistakes = [...unique.values()];
      let r = state.round;
      if (r && !text(r.id)) {
        r=state.round={...r,id:"legacy/"+state.rangeVersion+"/"+JSON.stringify([r.questions,r.answers])};
      }
      if (state.rangeVersion !== chart.version) {
        // Old releases did not store answer keys. Flag their surviving mistakes for fresh assessment.
        const keys=new Set([...state.rechecks,...unique.keys()]);
        for (const e of state.events) if (e.rangeVersion===state.rangeVersion && validQuestion(e.question) &&
          grade(e.question,e.action)!==e.tier) keys.add(questionKey(e.question));
        state.rechecks=[...keys];
        if (r) {
          archive(state,"range-upgrade",Number.isSafeInteger(r.shown)?r.shown:0);
          const closed=state.archives.find(a=>a.id===r.id);
          if (Array.isArray(r.questions) && Array.isArray(r.answers)) {
            closed.legacyAnswers=r.answers.flatMap((action,i)=>{
              const q=r.questions[i];
              if (!q || !text(q.mode) || !text(q.hero) || !text(q.hand) || !text(action)) return [];
              return [{question:q,action,currentTier:validQuestion(q)?grade(q,action) || null:null}];
            });
          }
        }
        state.round=null;
      } else if (r) {
        const legacy=(input.storageSchemaVersion||1)===1;
        const hasAnswers=Array.isArray(r.questions) && Array.isArray(r.answers);
        if (!validRound(r)) {
          if (strict && !(legacy && hasAnswers)) throw Error("训练轮次损坏");
          if (legacy) {
            state.round={...r,type:text(r.type)?r.type:"legacy"};
            archive(state,"invalid-round",time(r.shown)?r.shown:0);
          }
          state.round=null;
        }
        if (legacy && hasAnswers) {
          const present=new Set(state.events.map(e=>e.id));
          const source=["mixed","fixed","weak","review"].includes(r.type)?r.type:"legacy";
          for (const [i,action] of r.answers.entries()) {
            const eventId=r.id+"/"+i,question=r.questions[i];
            if (present.has(eventId) || !validQuestion(question) || !getSpot(question).actions.includes(action)) continue;
            state.events.push({id:eventId,roundId:r.id,time:null,legacy:true,rangeVersion:state.rangeVersion,
              question,action,tier:grade(question,action),source,elapsedMs:null});
          }
        }
      }
      state.rangeVersion=chart.version;
      state.storageSchemaVersion=storageSchemaVersion;
      return state;
  }
  function read(storage,{persistMigration=true}={}) {
    try {
      const store=storage || window.localStorage;
      const raw=store.getItem(key);
      if (!raw) return fresh();
      const input=JSON.parse(raw),state=migrate(input);
      if (persistMigration && (input.storageSchemaVersion!==storageSchemaVersion || input.rangeVersion!==chart.version)) {
        const recovery=key+".before."+String(input.storageSchemaVersion || 1)+"."+input.rangeVersion;
        if (store.getItem(recovery)===null) store.setItem(recovery,raw);
        store.setItem(key,JSON.stringify(state));
      }
      return state;
    } catch {
      const fallback=fresh();
      protectedStates.add(fallback);
      return fallback;
    }
  }

  function write(state, storage) {
    try {
      if (protectedStates.has(state)) return false;
      (storage || window.localStorage).setItem(key,JSON.stringify(state));
      return true;
    } catch {return false;}
  }

  function ongoing(r) { return !!r && r.index < r.questions.length; }
  function resumeLabel(storage) {
    const r = read(storage).round;
    return ongoing(r) ? "继续训练 · 第 "+(r.index+1)+" 手" : "开始训练";
  }

  return {key,spots,questionKey,sameSpot,getSpot,grade,fresh,start,submit,next,read,write,ongoing,resumeLabel,sourceKind,
    learning,reviewQueue,canStartMixed,handGroup,migrate,validQuestion,isUnavailable:state=>protectedStates.has(state)};
})();
if (typeof module !== "undefined" && module.exports) module.exports = TrainingSession;
