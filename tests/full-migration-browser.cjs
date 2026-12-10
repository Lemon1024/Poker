const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const assert=require("node:assert/strict"),path=require("node:path"),{pathToFileURL}=require("node:url");
const url=f=>pathToFileURL(path.resolve(__dirname,"..",f)).href;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  try{
    const context=await browser.newContext({offline:true}),p=await context.newPage();
    await p.goto(url("index.html"));
    await p.evaluate(async()=>{
      const db=await BattleStore.open();
      async function send(type,payload={}){await db.execute(BattleSession.command(await db.read(),type,payload));}
      try{
        await send("enter",{roomId:1,size:9,mode:"challenge"});
        await send("start");
        for(let i=0;i<100;i++){
          const h=(await db.read()).session.hand;
          if(h.finished)break;
          if(h.actor)await send("bot");
          else await send("act",{action:{type:"fold"}});
        }
        if(!(await db.read()).session.hand.finished)throw Error("unfinished");
        await send("start");
      }finally{db.close();}
    });
    await p.goto(url("full-backup.html"));
    const {file,localOnly}=await p.evaluate(()=>FullStorage.exportFile());
    assert(localOnly);
    assert.doesNotMatch(file,/dealRng|botRng|deck|burns|roleName/);
    const old=JSON.parse(file);
    assert.equal(old.sections.battle.complete,false);
    assert.equal(old.sections.battle.data.account.hands,1);
    await p.evaluate(async file=>{
      const plan=await FullStorage.preview(file,"replace");
      if(!plan.data.battle.account.session.hand.deck)throw Error("private session not recovered");
      await FullStorage.commit(plan);
    },file);
    const other=await browser.newContext({offline:true}),q=await other.newPage();
    await q.goto(url("full-backup.html"));
    await assert.rejects(q.evaluate(f=>FullStorage.preview(f,"replace"),file),/私有续局快照/);
    console.log("PASS real nine-seat challenge, private continuation, denied on another profile");
    await q.evaluate(async()=>{
      const request=indexedDB.open("river-notes.battle",1);
      request.onupgradeneeded=()=>{
        const db=request.result;
        const {eligibleRooms,...account}=BattleSession.initial();
        db.createObjectStore("account").add({...account,schema:1},"active");
        db.createObjectStore("events",{keyPath:"id"}).add({id:"initial",type:"initialGrant",amount:200,at:1,version:0});
        db.createObjectStore("commands",{keyPath:"commandId"});
        db.createObjectStore("hands",{keyPath:"id"});
      };
      await new Promise((ok,no)=>{request.onerror=()=>no(request.error);request.onsuccess=()=>{request.result.close();ok();};});
      const old={rangeVersion:"0.9",mistakes:[],round:null};
      localStorage.setItem(TrainingSession.key,JSON.stringify(old));
      const file=await FullStorage.exportFile();
      if((await indexedDB.databases()).find(d=>d.name==="river-notes.battle").version!==1)throw Error("premature migration");
      const data=(await FullBackup.decode(file.file)).data;
      if(data.battle.account.wallet!==200||data.battle.account.schema!==2)throw Error("migration");
      data.profile.avatar="club";
      const plan=await FullStorage.preview(await FullBackup.encode(data,{platform:"web",appVersion:"V2.4"}),"replace");
      const orig=IDBObjectStore.prototype.add;
      let injected=false;
      IDBObjectStore.prototype.add=function(...args){
        if(!injected&&this.name==="events"){
          injected=true;this.transaction.abort();throw new DOMException("test","QuotaExceededError");
        }
        return orig.apply(this,args);
      };
      try{
        await FullStorage.commit(plan);throw Error("abort ignored");
      }catch(e){if(!injected||!e.message.includes("回滚"))throw e;}
      finally{IDBObjectStore.prototype.add=orig;}
      if((await FullStorage.snapshot()).data.profile.avatar!==null||FullStorage.pending())throw Error("abort recovery");
      await FullStorage.commit(await FullStorage.preview(await FullBackup.encode(data,{platform:"web",appVersion:"V2.4"}),"replace"));
      if((await FullStorage.snapshot()).data.profile.avatar!=="club")throw Error("restore failed");
    });
    console.log("PASS v1 read-only preview, v1 migration on confirmation, quota and native transaction abort");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
