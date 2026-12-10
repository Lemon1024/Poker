/* File contract and pure restore planning. No storage access here. */
const FullBackup=(()=>{
  "use strict";
  const node=typeof module==="object";
  const L=node?require("./full-ledger"):FullLedger;
  const B=node?require("./backup"):PokerBackup;
  const T=node?require("../training/session"):TrainingSession;
  const P=node?require("./player-profile"):PokerProfile;
  const G=node?require("../training/grading"):ScenarioGrading;
  const M=node?require("../strategy/local-model"):PokerLocalRiver;
  const D=node?require("../preflop/strategy-data"):PreflopStrategyData;
  const format="poker-training-camp-full",limit=32*1024*1024;
  const empty=()=>({
    battle:{account:null,commands:[],events:[],hands:[],learning:[]},
    scenarioTraining:null,preflopTraining:{state:null,previous:{}},
    profile:{name:null,avatar:null},preferences:{audio:null,fast:null,home:null},
    research:{history:[],ranges:{},active:null,library:[],models:[],datasets:[]}
  });
  const sections=Object.keys(empty());
  const check=(ok,msg="数据结构或版本不符合要求")=>{if(!ok)throw Error(msg);};
  const object=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
  const text=x=>typeof x==="string"&&x.length>0;
  const nat=x=>Number.isSafeInteger(x)&&x>=0;
  const fields=(v,keys)=>check(object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)));
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const id=x=>x.id;
  const cpKey=x=>JSON.stringify([x.model,x.checkpoint]);
  function index(list,key=id){
    check(Array.isArray(list));
    const map=new Map();
    for(const item of list){
      const k=key(item);
      check(text(k)&&!map.has(k),"记录缺少标识或存在重复标识");
      map.set(k,item);
    }
    return map;
  }

  // Executed in a short-lived Blob worker in the offline WebView and file: pages.
  async function codec(op,value,max){
    const bytes=s=>new TextEncoder().encode(s);
    const canonical=(k,v)=>{
      if(typeof v==="number"&&!Number.isFinite(v))throw Error("非法数值");
      if(!v||typeof v!=="object"||Array.isArray(v))return v;
      return Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]]));
    };
    if(op==="parse"){
      if(bytes(value).length>max)throw Error("备份超过 32 MiB，未写入");
      return JSON.parse(value);
    }
    const s=JSON.stringify(value,op==="hash"?canonical:null);
    const raw=bytes(s);
    if(raw.length>max)throw Error("备份或快照超过安全内存上限，已停止");
    if(op==="size")return raw.length;
    if(op==="json")return s;
    const digest=await crypto.subtle.digest("SHA-256",raw);
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  }
  function run(op,value,max=limit){
    if(node)return codec(op,value,max);
    return new Promise((resolve,reject)=>{
      const url=URL.createObjectURL(new Blob(["onmessage=async e=>{try{postMessage({result:await (",
        codec.toString(),")(...e.data)})}catch(error){postMessage({error:error.message})}}"],{type:"text/javascript"}));
      let w;
      const done=()=>{w?.terminate();URL.revokeObjectURL(url);};
      try{
        w=new Worker(url);
        w.onerror=()=>{done();reject(Error("备份工作线程无法启动"));};
        w.onmessage=({data})=>{done();if(data.error)reject(Error(data.error));else resolve(data.result);};
        w.postMessage([op,value,max]);
      }catch(e){done();reject(e);}
    });
  }
  const hash=v=>run("hash",v,limit*2);
  function scenario(s){
    if(s===null)return;
    fields(s,["schemaVersion","revision","round","events","archives","favorites"]);
    check(s.schemaVersion===1&&nat(s.revision));
    const events=index(s.events),archives=index(s.archives);
    index(s.favorites,x=>x);
    function question(q){
      check(text(q.questionId)&&q.status==="ready"&&text(q.sourceKind));
      G.validate(q.actions);
    }
    const counts=new Map();
    for(const e of events.values()){
      question(e.question);
      const i=counts.get(e.roundId)||0;
      check(text(e.roundId)&&e.id===e.roundId+"/"+i&&nat(e.time)&&e.sourceKind===e.question.sourceKind&&
        ["frequency","action"].includes(e.mode)&&object(e.grade)&&text(e.rules?.version),"场景答题引用错误");
      counts.set(e.roundId,i+1);
    }
    for(const a of archives.values())check(a.answered===(counts.get(a.id)||0)&&nat(a.ended)&&
      nat(a.count)&&a.count>=a.answered&&["completed","abandoned","switched"].includes(a.reason),"归档引用错误");
    const r=s.round;
    for(const k of counts.keys())check(k===r?.id||archives.has(k),"答题记录缺少轮次");
    if(r===null)return;
    check(text(r.id)&&["action","frequency"].includes(r.mode)&&["active","completed"].includes(r.status)&&
      nat(r.index)&&r.count===r.questions.length&&r.count>0&&r.count<=20&&r.index<=r.count&&
      r.answers.length===(counts.get(r.id)||0)&&[r.index,r.index+1].includes(r.answers.length)&&
      (r.status==="completed")===(r.index===r.count)&&r.answers.length<=r.count,"场景轮次进度错误");
    const pool=[...r.questions,...r.reserve];index(pool,q=>q.questionId);pool.forEach(question);
    r.answers.forEach((e,i)=>check(same(e,events.get(r.id+"/"+i))&&same(e.question,r.questions[i])&&e.mode===r.mode,
      "场景答案与题目不符"));
  }
  async function validate(d){
    fields(d,sections);
    const shape=empty();
    for(const k of sections)if(k!=="scenarioTraining")fields(d[k],Object.keys(shape[k]));
    L.validate(d.battle);
    scenario(d.scenarioTraining);
    const {name,avatar}=d.profile,{audio,home,fast}=d.preferences;
    check(name===null||P.validate(name)===name);
    check(avatar===null||Object.hasOwn(P.avatars,avatar));
    check([null,"on","off"].includes(fast));
    if(home!==null)check([6,9].includes(home.size)&&["training","challenge"].includes(home.mode)&&
      Number.isInteger(home.roomId)&&home.roomId>=1&&home.roomId<=6);
    if(audio!==null)check(["enabled","effects","voice","captions"].every(k=>typeof audio[k]==="boolean")&&
      ["master","sfx","speech"].every(k=>Number.isFinite(audio[k])&&audio[k]>=0&&audio[k]<=1)&&
      ["often","key"].includes(audio.frequency));
    const {state,previous}=d.preflopTraining;
    check(object(previous));
    for(const [k,v] of Object.entries(previous)){
      check(k.startsWith(T.key+".before.")&&k===T.key+".before."+(v.storageSchemaVersion||1)+"."+v.rangeVersion);
      T.migrate(v,true);
    }
    const {history,ranges,active,library,models,datasets}=d.research;
    const checkpoints=active===null?library:[active,...library];
    const verified=B.validate({format:"gto-training-camp",schemaVersion:2,rangeVersion:"1.0.0",
      algorithmVersion:M.algorithm,history,ranges,training:state===null?T.fresh():state,checkpoints});
    index(history,B.handId);index(verified.training.events);index(verified.training.archives);
    check(Array.isArray(library)&&verified.checkpoints.every((c,i)=>!checkpoints[i].checkpoint||c.checkpoint),
      "当前版本无法验证此检查点");
    index(models,m=>m.modelHash);index(datasets);
    for(const m of models)check(M.validRecord(await M.prepare(m.input),m),"本地模型校验失败");
    for(const d of datasets)D.validateDataset(d);
    return d;
  }
  // Define count and identity once, for both file metadata and restore previews.
  function records(k,v){
    const m=new Map(),put=(key,x)=>{if(x!=null)m.set(key,x);};
    const rows=(prefix,xs,key=id)=>xs.forEach(x=>put(prefix+"/"+key(x),x));
    const pairs=(prefix,obj)=>Object.entries(obj).forEach(([key,x])=>put(prefix+"/"+key,x));
    if(k==="battle"){
      put("account",v.account);rows("commands",v.commands,x=>x.commandId);
      for(const field of ["events","hands","learning"])rows(field,v[field]);
    }else if(k==="scenarioTraining"||k==="preflopTraining"){
      const s=k==="scenarioTraining"?v:v.state;
      if(s){
        put("round",s.round);rows("events",s.events||[]);rows("archives",s.archives||[]);
        rows("favorites",s.favorites||[],x=>x);rows("mistakes",s.mistakes||[],T.questionKey);
        rows("rechecks",s.rechecks||[],x=>x);
      }
      if(v?.previous)pairs("previous",v.previous);
    }else if(k==="research"){
      rows("history",v.history,B.handId);pairs("ranges",v.ranges);
      rows("models",v.models,x=>x.modelHash);rows("datasets",v.datasets);
      put("active",v.active);rows("library",v.library,cpKey);
    }else pairs("",v);
    return m;
  }
  async function metadata(k,data){
    return {schemaVersion:1,recordCount:records(k,data).size,bytes:await run("size",data),
      complete:k!=="battle"||!data.localSession};
  }
  async function encode(d,source,token){
    await validate(d);
    const doc={format,schemaVersion:1,productVersion:"V2.4",source,createdAt:new Date().toISOString(),sections:{}};
    for(const k of sections){
      const data=k==="battle"?L.pack(d[k],token):d[k];
      doc.sections[k]={...await metadata(k,data),data};
    }
    const integrity={algorithm:"SHA-256",payloadHash:await hash(doc)};
    return run("json",{...doc,integrity});
  }
  async function decode(raw,session=async()=>null){
    const {integrity,...p}=await run("parse",raw);
    fields(p,["format","schemaVersion","productVersion","source","createdAt","sections"]);
    fields(p.source,["platform","appVersion"]);fields(integrity,["algorithm","payloadHash"]);
    check(p.format===format&&p.schemaVersion===1&&p.productVersion==="V2.4"&&
      ["web","android"].includes(p.source.platform)&&text(p.source.appVersion)&&
      new Date(p.createdAt).toISOString()===p.createdAt,"请选择受支持的完整应用备份");
    check(integrity.algorithm==="SHA-256"&&integrity.payloadHash===await hash(p),"SHA-256 校验失败");
    fields(p.sections,sections);
    const data={};
    for(const k of sections){
      const entry=p.sections[k],meta=await metadata(k,entry.data);
      fields(entry,[...Object.keys(meta),"data"]);
      check(Object.keys(meta).every(x=>meta[x]===entry[x]),"模块计数、大小、完整性或版本错误");
      data[k]=entry.data;
    }
    const token=data.battle.localSession;
    data.battle=L.unpack(data.battle,token?await session(token):null);
    return {createdAt:p.createdAt,source:p.source,data:await validate(data)};
  }
  function union(left,right,key=id){
    const map=new Map(left.map(x=>[key(x),x]));
    for(const row of right)if(!map.has(key(row)))map.set(key(row),row);
    return Array.from(map.values());
  }
  function plan(a,b,mode,choices={}){
    check(["replace","merge"].includes(mode));
    const rows={},blocked=[],data={...b};
    for(const k of sections){
      const left=records(k,a[k]),right=records(k,b[k]);
      const stats=rows[k]={local:left.size,incoming:right.size,added:0,conflicts:0,skipped:0};
      for(const [id,x] of right){
        if(!left.has(id))stats.added++;
        else if(same(x,left.get(id)))stats.skipped++;
        else stats.conflicts++;
      }
    }
    if(mode==="replace")return {data,rows,blocked};
    function choose(k,l,r){
      if(!["local","incoming"].includes(choices[k]))blocked.push(k);
      return choices[k]==="incoming"?r:l;
    }
    const l=a.battle,r=b.battle;
    if(l.account&&r.account){
      const longer=l.commands.length>=r.commands.length?l:r,shorter=longer===l?r:l;
      const prefix=(xs,ys,key)=>{const m=index(ys,key);return xs.every(x=>same(x,m.get(key(x))));};
      const shared=prefix(shorter.commands,longer.commands,x=>x.commandId)&&prefix(shorter.hands,longer.hands,id)&&
        prefix(shorter.events.filter(e=>e.id!=="initial"),longer.events,id)&&
        (l.commands.length!==r.commands.length||same(l.account,r.account));
      data.battle=shared?{...longer,learning:union(l.learning,r.learning)}:choose("battle",l,r);
      if(!shared)rows.battle.added=0;
    }else data.battle=l.account?l:r;
    const x=a.scenarioTraining,y=b.scenarioTraining;
    if(x&&y){
      const conflict=(xs,ys)=>{const m=index(xs);return ys.some(t=>m.has(t.id)&&!same(t,m.get(t.id)));};
      const fork=conflict(x.events,y.events)||conflict(x.archives,y.archives)||
        (x.round?.status==="active"&&y.round?.status==="active"&&!same(x.round,y.round))||
        (x.round?.status==="active"&&y.archives.some(v=>v.id===x.round.id))||
        (y.round?.status==="active"&&x.archives.some(v=>v.id===y.round.id));
      const main=fork?choose("scenarioTraining",x,y):x.round?.status==="active"?x:y.round?.status==="active"?y:
        y.revision>x.revision?y:x;
      const other=main===x?y:x;
      const lost=other.round?.status==="active"&&other.round.id!==main.round?.id?other.round.id:null;
      const excluded=new Set(other.events.filter(e=>main.events.some(t=>t.id===e.id&&!same(e,t))).map(e=>e.roundId));
      if(lost)excluded.add(lost);
      if(fork&&main.round)excluded.add(main.round.id);
      const s={...main,events:union(main.events,other.events.filter(e=>!excluded.has(e.roundId))).sort((u,v)=>u.time-v.time),
        archives:union(main.archives,other.archives.filter(e=>!excluded.has(e.id))),favorites:[...new Set([...x.favorites,...y.favorites])]};
      s.revision=x.revision;
      if(!same(s,x))s.revision=Math.max(x.revision,y.revision)+1;
      data.scenarioTraining=s;
    }else data.scenarioTraining=x||y;
    const ta=a.preflopTraining,tb=b.preflopTraining;
    data.preflopTraining={previous:{...tb.previous,...ta.previous},state:ta.state&&tb.state?
      B.mergeTraining(T.migrate(ta.state,true),T.migrate(tb.state,true)):ta.state||tb.state};
    for(const k of ["profile","preferences"])data[k]=Object.fromEntries(Object.keys(a[k]).map(key=>[key,a[k][key]??b[k][key]]));
    const u=a.research,v=b.research,active=u.active||v.active;
    const extra=u.active&&v.active&&!same(u.active,v.active)?[v.active]:[];
    data.research={history:union(u.history,v.history,B.handId),ranges:{...v.ranges,...u.ranges},active,
      library:union(u.library,[...v.library,...extra],cpKey).filter(c=>!active||cpKey(c)!==cpKey(active)),
      models:union(u.models,v.models,m=>m.modelHash),datasets:union(u.datasets,v.datasets)};
    return {rows,data,blocked};
  }
  return {limit,empty,hash,run,validate,encode,decode,plan,sections,records};
})();
if(typeof module==="object")module.exports=FullBackup;
