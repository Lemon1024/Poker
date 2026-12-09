// Exercise the Android HTTPS asset path and CSP using only the unpacked offline files.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright");
const root=path.dirname(path.resolve(process.env.POKER_ENTRY||"index.html"));
const origin="https://appassets.androidplatform.net";
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.POKER_BROWSER,headless:true});
  try{
    const quality=process.env.POKER_AI_QUALITY||"";
    if(!quality||quality==="v22"){
      const home=await browser.newPage(),errors=[];
      home.on("pageerror",e=>errors.push(e.message));
      await home.route("**/*",route=>{
        const u=new URL(route.request().url()),f=path.join(root,u.pathname);
        if(u.origin!==origin||!f.startsWith(root+path.sep)||!fs.existsSync(f))return route.abort();
        return route.fulfill({path:f});
      });
      const query=quality?"?aiQuality=v22":"";
      await home.goto(origin+"/index.html"+query);
      await home.waitForFunction(()=>!document.querySelector("#home-setup").hidden);
      const links=await home.locator('a[href^="battle/index.html"]').evaluateAll(nodes=>nodes.map(n=>n.search));
      assert.ok(links.length>=3&&links.every(x=>x===query));
      await home.locator("#play summary").click();
      await home.locator("#home-start").click();
      await home.waitForURL(origin+"/battle/index.html"+query+"#table");
      assert.equal(await home.evaluate(()=>BattleV22Enabled),quality==="v22");
      assert.deepEqual(errors,[]);
      await home.close();
    }
    const page=await browser.newPage();
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      const file=path.join(root,url.pathname);
      if(url.pathname==="/battle/index.html"){
        const tags=fs.readFileSync(file,"utf8").split('<script defer src="river.js">')[0].match(/<script defer src=.*?<\/script>/g);
        return route.fulfill({contentType:"text/html",headers:{"Content-Security-Policy":"default-src 'none'; script-src 'self'; worker-src blob:; child-src blob:"},body:tags.join("\n")});
      }
      if(!file.endsWith(".js")||!file.startsWith(root+path.sep))return route.abort();
      return route.fulfill({path:file,contentType:"application/javascript"});
    });
    await page.goto(origin+"/battle/index.html"+(process.env.POKER_AI_QUALITY?"?aiQuality="+process.env.POKER_AI_QUALITY:""));
    // Offline WebView does not route worker importScripts through the asset interceptor.
    await page.route("**/*",route=>route.abort());
    const result=await page.evaluate(async()=>{
      const db=await BattleStore.open(),cmd=BattleSession.command;
      let s=await db.execute(cmd(await db.read(),"enter",{roomId:1,size:9,mode:"challenge"}));
      s=await db.execute(cmd(s,"start"));
      const decide=BattleBots.decide, tests=[];
      let mainCalls=0;
      BattleBots.decide=(...args)=>{mainCalls++;return decide(...args)};
      window.Worker=class extends Worker{
        postMessage(data){
          const {view,profile,seed}=data;
          const expected=decide(view,profile,seed);
          const item={id:data.id,fields:Object.keys(data).sort(),otherCards:view.players.some(p=>p.seat!==view.actor&&p.hole),matches:false};
          tests.push(item);
          const receive=({data:r})=>{
            if(r.id!==data.id)return;
            item.matches=JSON.stringify(r.choice.action)===JSON.stringify(expected.action)&&r.choice.rngState===expected.rngState&&
              JSON.stringify(r.choice.basis)===JSON.stringify(expected.basis);
            this.removeEventListener("message",receive);
          };
          this.addEventListener("message",receive);
          super.postMessage(data);
        }
      };
      try{
        const c=cmd(s,"bot"),other=cmd(s,"bot");
        const responses=await Promise.allSettled([db.execute(c),db.execute(other)]);
        const stale=responses.find(x=>x.status==="rejected")?.reason.code;
        const replay=await db.execute(responses[0].status==="fulfilled"?c:other);
        const latest=await db.read();
        const initial=tests.slice(),multi=[];
        for(const n of [3,6,9]){
          let h=BattleEngine.startHand({stacks:Array(n).fill(200),sb:1,bb:2,button:0,seed:39,handId:"offline"});
          while(h.street==="preflop")h=BattleEngine.act(h,{type:BattleEngine.legalActions(h).check?"check":"call"});
          const v=BattleEngine.view(h,h.actor);
          const profile={role:"standard",ability:1,sizing:0,appetite:0};
          const actual=await db.decide(v,profile,1972);
          const expected=decide(v,profile,1972);
          multi.push({n,match:JSON.stringify(actual.action)===JSON.stringify(expected.action)&&
            actual.rngState===expected.rngState&&JSON.stringify(actual.basis)===JSON.stringify(expected.basis),
            fallback:actual.basis.strategyClass==="fallback"});
        }
        let switched=0;
        if(BattleValueEnabled){
          const B=createBattleStableBots(),profile={role:"standard",ability:1,sizing:0,appetite:0};
          for(let seed=1;seed<=120&&switched<3;seed++){
            let h=BattleEngine.startHand({stacks:Array(6).fill(80),button:0,sb:1,bb:2,seed,handId:"value"});
            while(h.actor!==0)h=BattleEngine.act(h,{type:"fold"});
            h=BattleEngine.act(h,{type:"raise",raiseTo:5});
            while(h.street==="preflop")h=BattleEngine.act(h,{type:h.actor===1?"fold":"call"});
            h=BattleEngine.act(h,{type:"check"});
            const v=BattleEngine.view(h,0),expected=decide(v,profile,seed);
            if(expected.action.type===B.decide(v,profile,seed).action.type)continue;
            const actual=await db.decide(v,profile,seed);
            if(JSON.stringify(actual.action)!==JSON.stringify(expected.action)||
               JSON.stringify(actual.basis)!==JSON.stringify(expected.basis)||actual.rngState!==expected.rngState)throw Error("Worker policy mismatch");
            switched++;
          }
        }
        return {candidate:BattleUseCandidate,value:BattleValueEnabled,switched,tests:initial,multi,mainCalls,stale,versionDelta:latest.version-s.version,replay:replay.version===latest.version};
      }finally{db.close()}
    });
    // A stalled Worker must not commit its eventual answer to a later transaction.
    result.timeout=await page.evaluate(async()=>{
      const db=await BattleStore.open(),prior=await db.read();
      const h=BattleEngine.startHand({stacks:Array(6).fill(100),button:0,sb:1,bb:2,handId:"late",seed:37});
      const v=BattleEngine.view(h,h.actor),profile=BattleBots.roster(3,6,7)[h.actor];
      const timer=window.setTimeout;
      let stopped=0,late;
      window.setTimeout=(fn,ms,...args)=>timer(fn,ms===8000?10:ms,...args);
      window.Worker=class {
        postMessage({id}){late=()=>this.onmessage({data:{id,choice:{action:{type:"raise",raiseTo:99999}}}});}
        terminate(){stopped++;}
      };
      try{
        const d=await db.decide(v,profile,713);late();
        return {safe:v.legal[d.action.type]&&d.rngState===BattleBots.decide(v,profile,713).rngState,fallback:d.basis.budgetFallback,stopped,
          unchanged:(await db.read()).version===prior.version};
      }finally{window.setTimeout=timer;db.close();}
    });
    assert.deepEqual(result.timeout,{safe:true,fallback:true,stopped:1,unchanged:true});
    console.log(JSON.stringify(result,null,2));
    assert.equal(result.candidate,process.env.POKER_AI_QUALITY==="v2");
    assert.equal(result.value,!["stable","v2"].includes(process.env.POKER_AI_QUALITY));
    assert.equal(result.switched,result.value?3:0);
    assert.equal(result.mainCalls,0);
    assert.ok(result.multi.every(r=>r.match&&!r.fallback));
    assert.equal(result.tests.length,2);
    assert.equal(result.versionDelta,1);
    assert.equal(result.stale,"STALE");
    assert.equal(result.replay,true);
    for(const t of result.tests){
      assert.equal(t.matches,true);
      assert.deepEqual(t.fields,["id","profile","seed","view"]);
      assert.equal(t.otherCards,false);
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
