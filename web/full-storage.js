/* All durable writes are below commit/recover, except local-only continuation snapshots. */
const FullStorage=(()=>{
  "use strict";
  const F=FullBackup,native=globalThis.RiverHistory;
  const flag="river-notes.restore.pending",lock="river-notes.restore";
  const journal="river-notes.restore.v1";
  const defs={
    battle:["river-notes.battle",2,{account:null,commands:"commandId",events:"id",hands:"id",learning:"id"}],
    scenario:["river-notes.scenario.v1",1,{progress:null}],
    models:["river-notes.local-river.v1",1,{results:"modelHash"}],
    datasets:["poker_strategy_imports_v1",1,{datasets:"id"}],
    journal:[journal,1,{journal:null,sessions:null}]
  };
  const keys={...PokerBackup.keys,name:PokerProfile.key,avatar:PokerProfile.avatarKey,
    audio:"poker-battle-audio-v1",home:"river-notes.battle.home-preferences.v1",fast:"poker-battle-fast-motion"};
  const previous=k=>k.startsWith(keys.training+".before.");
  const check=(ok,msg)=>{if(!ok)throw Error(msg);};
  const pending=()=>!!localStorage.getItem(flag)||!!native?.restorePending();
  const exclusive=fn=>{
    check(navigator.locks,"当前浏览器无法保证恢复期间独占访问，请更新浏览器。");
    return navigator.locks.request(lock,{ifAvailable:true},held=>{
      check(held,"请先关闭其他训练营页面，再重新操作。");return fn();
    });
  };
  function open(k,write=false){
    const [name,version,stores]=defs[k];
    return new Promise((resolve,reject)=>{
      let cancelled=false;
      const req=write?indexedDB.open(name,version):indexedDB.open(name);
      req.onblocked=()=>{cancelled=true;reject(Error("存储正被占用，请关闭其他页面。"));};
      req.onerror=()=>reject(req.error);
      req.onupgradeneeded=()=>{
        if(!write||cancelled){req.transaction.abort();return;}
        const db=req.result;
        for(const [s,keyPath] of Object.entries(stores)){
          const store=db.objectStoreNames.contains(s)?req.transaction.objectStore(s):
            db.createObjectStore(s,keyPath?{keyPath}:{});
          if(s==="hands"&&!store.indexNames.contains("revision"))store.createIndex("revision","version",{unique:true});
        }
      };
      req.onsuccess=()=>{
        const db=req.result;
        try{
          check(!cancelled&&db.version<=version,"不支持的存储版本");
          const names=Object.keys(stores).filter(s=>s!=="learning"||db.version===2);
          check(names.length===db.objectStoreNames.length&&names.every(n=>db.objectStoreNames.contains(n)),
            "发现未知或缺失的对象仓，未改动数据");
          const tx=db.transaction(names);
          for(const s of names)check(tx.objectStore(s).keyPath===stores[s],"存储主键不兼容");
          db.onversionchange=()=>db.close();resolve(db);
        }catch(e){db.close();reject(e);}
      };
    });
  }
  async function transact(k,write,fn){
    const db=await open(k,write);
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction(Array.from(db.objectStoreNames),write?"readwrite":"readonly",
          write?{durability:"strict"}:undefined);
        let result,error;
        tx.onabort=()=>reject(error||tx.error||Error("事务中止"));
        tx.oncomplete=()=>resolve(result);
        try{fn(tx,v=>{result=v;},e=>{error=e;tx.abort();},db.version);}
        catch(e){error=e;tx.abort();}
      });
    }finally{db.close();}
  }
  async function list(){
    check(indexedDB.databases,"此浏览器不支持只读存储盘点，请更新浏览器。");
    return new Set((await indexedDB.databases()).map(r=>r.name));
  }
  async function readDB(k,existing){
    if(!existing.has(defs[k][0]))return null;
    return transact(k,false,(tx,done,fail,version)=>{
      const rows={};done(rows);
      for(const name of tx.objectStoreNames){
        const store=tx.objectStore(name);
        const single=name==="account"?"active":name==="progress"?"state":null;
        rows[name]=single?null:[];
        // Advance within the same read transaction. Never read all stores with getAll.
        function page(after){
          const req=store.openCursor(after===undefined?null:IDBKeyRange.lowerBound(after,true));
          let count=0;
          req.onsuccess=()=>{
            try{
              const c=req.result;
              if(!c)return;
              if(single){
                check(c.primaryKey===single&&c.value,"外部主键不匹配");
                rows[name]=c.value;
                if(k==="battle"&&version===1){
                  const a=rows.account;
                  check(a.schema===1,"未知旧版对战账户");
                  a.schema=2;a.eligibleRooms=BattleSession.eligibility(a.wallet);rows.learning=[];
                }
              }else rows[name].push(c.value);
              if(++count===128)page(c.primaryKey);else c.continue();
            }catch(e){fail(e);}
          };
        }
        page();
      }
    });
  }
  async function vault(store,key,value){
    const write=value!==undefined;
    if(!write&&!(await list()).has(journal))return null;
    return transact("journal",write,(tx,done)=>{
      const s=tx.objectStore(store);
      const req=!write?s.get(key):value===null?s.delete(key):s.add(value,key);
      req.onsuccess=()=>done(req.result);
    });
  }
  function local(){
    const data={};
    for(const k of [...Object.values(keys),...Object.keys(localStorage).filter(previous)]){
      const value=localStorage.getItem(k);if(value!==null)data[k]=value;
    }
    return data;
  }
  async function android(){
    if(!native)return null;
    const history=[],version=native.historyVersion();
    check(version===0||version===2,"旧版原生历史须在原应用核对后再导出。");
    if(version)for(let i=0;;){
      const {records,total}=JSON.parse(native.page("",i,32));
      for(const row of records)history.push(JSON.parse(native.getRecord(row.id)));
      i+=records.length;
      if(i===total)break;
      check(records.length&&i<total,"原生历史在读取中发生变化");
      await new Promise(r=>setTimeout(r,0));
    }
    return {history,ranges:JSON.parse(version?native.readRanges():native.legacyRanges()),
      avatar:native.readAvatar()??null,active:native.readActiveCheckpoint()??null,
      library:native.readCheckpointLibrary()??null};
  }
  async function snapshot(){
    const existing=await list(),data=F.empty(),ls=local(),bridge=await android();
    const read=(k,def=null)=>ls[keys[k]]===undefined?def:JSON.parse(ls[keys[k]]);
    const battle=await readDB("battle",existing);
    check(!battle||battle.account,"账户仓缺少活动账户");
    if(battle)data.battle=battle;
    data.scenarioTraining=(await readDB("scenario",existing))?.progress??null;
    data.preflopTraining={state:read("training"),previous:Object.fromEntries(
      Object.keys(ls).filter(previous).map(k=>[k,JSON.parse(ls[k])]))};
    data.profile={name:ls[keys.name]??null,avatar:bridge?.avatar??ls[keys.avatar]??null};
    data.preferences={fast:ls[keys.fast]??null,home:read("home"),audio:read("audio")};
    const history=read("history",[]),ranges=read("ranges",{});
    if(bridge){
      for(const [key,v] of Object.entries(ranges))check(!Object.hasOwn(bridge.ranges,key)||bridge.ranges[key]===v,
        "旧范围与原生范围重名且内容不同，请核对后再导出");
    }
    data.research={history:[...(bridge?.history||[]),...history],ranges:{...ranges,...bridge?.ranges},
      active:bridge?.active!=null?JSON.parse(bridge.active||"null"):read("checkpoint"),
      library:bridge?.library!=null?JSON.parse(bridge.library):read("library",[]),
      models:(await readDB("models",existing))?.results||[],datasets:(await readDB("datasets",existing))?.datasets||[]};
    return {data:await F.validate(data),ls,bridge};
  }
  async function stage(data){
    const ls={},put=async(k,v,raw=false)=>{if(v!==null)ls[k]=raw?v:await F.run("json",v);};
    await put(keys.training,data.preflopTraining.state);
    for(const [k,v] of Object.entries(data.preflopTraining.previous))await put(k,v);
    for(const k of ["audio","home","fast"])await put(keys[k],data.preferences[k],k==="fast");
    await put(keys.name,data.profile.name,true);
    const r=data.research;
    let bridge=null;
    if(native){
      bridge={avatar:data.profile.avatar,active:r.active?await F.run("json",r.active):"",
        library:await F.run("json",r.library),history:r.history,ranges:r.ranges};
    }else{
      await put(keys.avatar,data.profile.avatar,true);
      for(const [k,v] of [["history",r.history],["ranges",r.ranges],["checkpoint",r.active],["library",r.library]])
        if(v!==null&&(k==="checkpoint"||Object.keys(v).length))await put(keys[k],v);
    }
    return {data,ls,bridge};
  }
  function ordered(data){
    const by=key=>(a,b)=>indexedDB.cmp(a[key],b[key]);
    for(const s of ["commands","events","hands","learning"])data.battle[s].sort(by(defs.battle[2][s]));
    data.research.models.sort(by("modelHash"));data.research.datasets.sort(by("id"));
    if(native)for(const row of data.research.history){
      row.id=PokerBackup.handId(row);row.name??="";row.note??="";
    }
    return data;
  }
  async function exportFile(){
    return exclusive(async()=>{
      check(!pending(),"请先处理中断的恢复");
      const before=await snapshot(),s=before.data.battle.account?.session;
      const token=s?crypto.randomUUID():null;
      const file=await F.encode(before.data,{platform:native?"android":"web",appVersion:native?native.appVersion():"V2.4"},token);
      check(await F.hash(before)===await F.hash(await snapshot()),"导出期间数据已改变，请重试");
      if(token)await vault("sessions",token,s);
      return {file,localOnly:!!s,counts:Object.fromEntries(F.sections.map(k=>[k,F.records(k,before.data[k]).size]))};
    });
  }
  async function preview(file,mode,choices={}){
    check(!pending(),"请先处理中断的恢复");
    const incoming=await F.decode(file,token=>vault("sessions",token));
    const before=await snapshot();
    const plan=F.plan(before.data,incoming.data,mode,choices);
    if(!plan.blocked.length)await F.validate(ordered(plan.data));
    return {...plan,mode,createdAt:incoming.createdAt,source:incoming.source,before:await F.hash(before)};
  }
  async function writeDB(k,rows,existing){
    const name=defs[k][0];
    if(k==="battle"&&!rows.account){
      if(existing.has(name))await new Promise((ok,fail)=>{
        const req=indexedDB.deleteDatabase(name);
        req.onsuccess=()=>ok();req.onerror=()=>fail(req.error);
      });
      return;
    }
    if(!existing.has(name)&&Object.values(rows).every(v=>!v||Array.isArray(v)&&!v.length))return;
    await transact(k,true,tx=>{
      for(const [key,values] of Object.entries(rows)){
        const store=tx.objectStore(key);store.clear();
        if(key==="account"||key==="progress"){
          if(values)store.add(values,key==="account"?"active":"state");
        }else for(const row of values)store.add(row);
      }
    });
  }
  async function apply(image,hook){
    const {data,ls,bridge}=image,existing=await list();
    const rows={battle:data.battle,scenario:{progress:data.scenarioTraining},
      models:{results:data.research.models},datasets:{datasets:data.research.datasets}};
    for(const [k,v] of Object.entries(rows)){
      await writeDB(k,v,existing);await hook(k);
    }
    if(native){
      check(bridge&&native.replaceSnapshot(await F.run("json",bridge)),"Android 存储提交失败");
      await hook("native");
    }
    const current=local();
    for(const key of Object.keys(current))if(!Object.hasOwn(ls,key))localStorage.removeItem(key);
    for(const [key,v] of Object.entries(ls))if(current[key]!==v)localStorage.setItem(key,v);
    await hook("local");
    const actual=await snapshot();
    check(await F.hash(image)===await F.hash(actual),"逐模块回读不一致");
    await hook("verified");
  }
  async function verify(job,forward){
    check(job?.schema===1,"恢复日志不可读，已停止写入");
    for(const k of forward?["before","target"]:["before"]){
      check(await F.hash(job[k])===job.hashes[k],"恢复快照校验失败");
      await F.validate(job[k].data);
      check(Object.keys(job[k].ls).every(key=>Object.values(keys).includes(key)||previous(key)),"快照含不支持的键");
    }
  }
  async function finish(id){
    if(native)check(native.setRestoreId(""),"无法关闭原生恢复日志");
    localStorage.removeItem(flag);
    await vault("journal",id,null);
  }
  async function execute(id,forward,hook){
    const job=await vault("journal",id);
    await verify(job,forward);
    try{
      await apply(forward?job.target:job.before,hook);
    }catch(error){
      if(!forward)throw error;
      try{await apply(job.before,()=>{});}
      catch(e){throw Error("恢复中断，请重试回滚。"+e.message);}
      await finish(id);
      throw Error("已回滚。"+error.message);
    }
    await finish(id);
  }
  async function commit(plan,hook=()=>{}){
    return exclusive(async()=>{
      check(!pending()&&!plan.blocked.length,"仍有未处理的冲突或恢复日志");
      const before=await snapshot();
      check(await F.hash(before)===plan.before,"本机数据已改变，请重新预览");
      const target=await stage(await F.validate(plan.data));
      if(await F.hash(before.data)===await F.hash(target.data))return;
      const job={schema:1,before,target,hashes:{before:plan.before,target:await F.hash(target)}};
      const id=crypto.randomUUID();
      await vault("journal",id,job);
      await verify(await vault("journal",id),true);
      localStorage.setItem(flag,id);
      if(native)check(native.setRestoreId(id),"无法保存恢复标记");
      await execute(id,true,hook);
    });
  }
  const recover=forward=>exclusive(async()=>{
    const id=localStorage.getItem(flag)||native?.restorePending();
    check(id,"没有待处理的恢复");await execute(id,forward,()=>{});
  });
  return {snapshot,exportFile,preview,commit,pending,recover};
})();
