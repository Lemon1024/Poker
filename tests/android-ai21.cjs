// Exercise the signed debug APK on the dedicated offline API 35 guest.
// UI fixtures supply only the built-in session seed triple. Every bot acts in the production Worker.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const B=require("../battle/stable-bots"),V=require("../battle/value-release");
const {quantiles}=require("../tools/calibrate-humanization.cjs");
const pkg="org.rivernotes.poker";

function observe(){
  const log=window.audit={rows:[],shown:[],main:0};
  const post=Worker.prototype.postMessage;
  Worker.prototype.postMessage=function(message,...rest){
    if(message.view&&message.profile){
      const {view,seed,profile,id}=message;
      if(view.deck||view.burns||view.dealRngState!==undefined||view.players.some(p=>p.seat!==view.seat&&p.hole))
        throw Error("hidden information in Worker input");
      const row={view,profile,seed,keys:Object.keys(message).sort()};
      log.rows.push(row);
      const onMessage=({data})=>{
        if(data.id!==id)return;
        this.removeEventListener("message",onMessage);
        Object.assign(row,{ms:data.ms,fallback:data.fallback,choice:data.choice});
      };
      this.addEventListener("message",onMessage);
    }
    return post.call(this,message,...rest);
  };
  const prior=BattleBots.decide;
  BattleBots.decide=(...args)=>{log.main++;return prior(...args);};
  new MutationObserver(list=>{
    for(const {target:b} of list){
      if(!b.matches(".battle-feedback:not([hidden])")||!["check","fold"].includes(b.dataset.action))continue;
      const r=b.getBoundingClientRect(),seat=+b.closest("[data-seat]").dataset.seat;
      const item={seat,index:+b.dataset.index,type:b.dataset.action,text:b.textContent,scrollY,rect:[r.x,r.y,r.width,r.height],
        caption:document.querySelector(".battle-feedback-caption").innerText,
        live:document.querySelector(".battle-feedback-live").textContent,
        visible:r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.top>=-1,
        cards:document.querySelectorAll("[data-motion-step=fold] .battle-motion-card").length,
        chips:document.querySelectorAll(".battle-motion-chip").length};
      log.shown.push(item);
      requestAnimationFrame(()=>{item.painted=!b.hidden&&b.dataset.index===String(item.index);});
    }
  }).observe(document.body,{subtree:true,attributes:true,attributeFilter:["hidden"]});
  return {value:BattleValueEnabled,v2:BattleUseCandidate,origin:location.origin,width:innerWidth,height:innerHeight};
}

module.exports=async({options,scenario,report,install,release,coldStart,until,shell,adb,output})=>{
  const times=[],stats=report.worker={decisions:0,changes:0,main:0,classes:{},streets:{},examples:[]};
  let js;
  const wait=(expr,label=expr)=>until(()=>js(expr),label,120000);
  const visible=s=>"!!document.querySelector("+JSON.stringify(s)+")?.getClientRects().length";
  const shot=name=>{
    const png=execFileSync(adb,["-s",options.serial,"exec-out","screencap","-p"],{windowsHide:true,timeout:45000,maxBuffer:16*1024*1024});
    assert.equal(png.toString("ascii",1,4),"PNG");fs.writeFileSync(path.join(output,name+".png"),png);
  };
  const click=async text=>{
    const find="[...document.querySelectorAll('button:enabled')].find(n=>n.getClientRects().length&&n.innerText.trim()==="+JSON.stringify(text)+")";
    await wait("!!"+find,text);await js(find+".click()");
  };
  // Do not shift the entire table to center a button that is already on screen.
  const tap=async s=>{await wait(visible(s));await js.tap(s,undefined,"nearest");};
  const state=()=>js("(async()=>{const db=await BattleStore.open();try{return await db.read()}finally{db.close()}})()");
  const navigate=async(url,selector)=>{
    await js("location.assign("+JSON.stringify(url)+")");
    await wait("document.readyState==='complete'&&location.pathname==="+JSON.stringify(url.split("#")[0])+"&&"+visible(selector));
  };
  const checkWorker=async()=>{
    const {rows,main}=await js("({rows:audit.rows.splice(0),main:audit.main})");
    assert.equal(main,0);stats.main+=main;
    for(const {keys,view,profile,seed,ms,fallback,choice} of rows){
      assert.deepEqual(keys,["id","profile","seed","view"]);
      assert.equal(fallback,null);assert.ok(ms>=0&&ms<8000);times.push(ms);
      const d=V.decide(view,profile,seed),b=B.decide(view,profile,seed);
      assert.deepEqual(choice.action,d.action);
      assert.equal(choice.rngState,d.rngState);
      assert.deepEqual(choice.basis,JSON.parse(JSON.stringify(d.basis)));
      const k=choice.basis.strategyClass;
      stats.streets[view.street]=(stats.streets[view.street]||0)+1;
      stats.classes[k]=(stats.classes[k]||0)+1;
      stats.decisions++;
      if(JSON.stringify(d.action)!==JSON.stringify(b.action)){
        stats.changes++;
        if(stats.examples.length<12)stats.examples.push({size:view.players.length,street:view.street,position:d.basis.position,
          depth:view.players[view.seat].startStack/view.bb,stable:b.action,current:d.action,kind:k,change:d.diagnostic.change});
      }
    }
    return rows.length;
  };
  const fold="[data-testid=battle-fold]:enabled",passive="[data-testid=battle-passive]:enabled";
  const confirm=".battle-action-dialog[open] [data-testid=battle-confirm-action]";
  const settled=".is-settled .battle-result";
  await scenario("Verify installed V2.1 and recover the saved decision after a background cold restart",async()=>{
    await install(options.apk,14);
    js=await coldStart(false,true);
    await wait("document.querySelector('#home-wallet').textContent!=='—'");
    assert.equal(await js("BattleValueEnabled&&!BattleUseCandidate"),true);
    const a=await state();
    await shell("input","keyevent","KEYCODE_HOME");
    await release();js=await coldStart(false,true);
    assert.deepEqual(await state(),a);
    report.recovered={wallet:a.wallet,hands:a.hands,version:a.version,active:!!a.session?.hand};
    // Finish only the dedicated test account's retained or interrupted hand before independent samples.
    await js(`(async()=>{const db=await BattleStore.open();try{
      let s=await db.read();
      const send=async(t,p)=>s=await db.execute(BattleSession.command(s,t,p));
      while(s.session?.hand&&!s.session.hand.finished){
        if(s.session.hand.actor)await send("bot");else await send("act",{action:{type:"fold"}});
      }
      if(s.session)await send("leave");
      if(s.bankruptcy)await send("claim");
    }finally{db.close()}})()`);
  });
  report.tables=[];
  for(const [size,mode,seeds] of [[6,"training",[137,997,4711]],[9,"challenge",[548,3988,18844]]]){
    await scenario(size+" seats "+mode+": touch call, check, confirm free fold and reconcile every bot and hero bubble",async()=>{
      await navigate("/battle/index.html#lobby",".battle-enter:enabled");
      const meta=await js("("+observe.toString()+")()");
      assert.ok(meta.value&&!meta.v2);
      const t={size,mode,seeds,meta};report.tables.push(t);
      const prior=await state();
      await js(`(()=>{
        const apply=BattleSession.apply;
        BattleSession.apply=(account,c,runtime)=>{
          if(c.type!=="enter")return apply(account,c,runtime);
          BattleSession.apply=apply;
          return apply(account,c,{...runtime,seeds:${JSON.stringify(seeds)}});
        };
        for(const [i,value] of [[0,"${size}"],[1,"${mode}"]]){
          const el=document.querySelectorAll(".battle-room-panel select")[i];
          el.value=value;el.dispatchEvent(new Event("change",{bubbles:true}));
        }
      })()`);
      // The lobby has a fixed navigation bar. Center its entry button to clear the bar.
      await js.tap(".battle-enter:enabled");await click("开始发牌");
      await wait("audit.shown.some(x=>x.seat!==0&&x.type==='fold')","first bot fold");
      shot(size+"-bot-fold");
      await wait(visible(passive));
      const pre=await state();
      assert.equal(pre.session.size,size);assert.equal(pre.session.mode,mode);
      assert.equal(pre.session.hand.street,"preflop");assert.ok(pre.session.hand.legal.call);
      assert.ok(!pre.session.hand.players.some(p=>p.seat&&p.hole));
      if(mode==="challenge")assert.ok(pre.session.roster.slice(1).every(p=>Object.keys(p).length===1));
      if(size===6){
        const shown=await js("audit.shown.length");
        await js(`(()=>{const original=BattleSession.command;
          BattleSession.command=(...args)=>{BattleSession.command=original;const c=original(...args);c.version--;return c;};
        })()`);
        await tap(passive);
        await wait("document.body.innerText.includes('另一窗口已推进')","stale command");
        assert.equal(await js("audit.shown.length"),shown);
        assert.deepEqual(await state(),pre);t.staleRejected=true;
      }
      await tap(passive);
      await wait("audit.shown.some(x=>x.seat!==0&&x.type==='check')","first bot check");
      shot(size+"-bot-check");
      await wait(visible(passive)+"&&document.querySelector('[data-testid=battle-passive]').innerText.includes('过牌')","free flop action");
      const flop=await state();
      assert.equal(flop.session.hand.street,"flop");assert.ok(flop.session.hand.legal.check);
      await tap(passive);
      await wait("audit.shown.some(x=>x.seat===0&&x.type==='check')","hero check");
      shot(size+"-check");
      await wait(visible(fold));
      const turn=await state();
      assert.equal(turn.session.hand.street,"turn");assert.ok(turn.session.hand.legal.check);
      await tap(fold);await wait(visible(confirm));
      assert.equal(await js("audit.shown.some(x=>x.seat===0&&x.type==='fold')"),false);
      assert.equal((await state()).version,turn.version);
      await tap(confirm);
      await wait("audit.shown.some(x=>x.seat===0&&x.type==='fold')","confirmed fold");
      shot(size+"-fold");
      await wait(visible(settled)+" && !document.querySelector('.battle-feedback:not([hidden]),.battle-motion-layer')","settled and clean");
      shot(size+"-settled");
      const end=await state(),h=end.session.hand;
      assert.equal(end.hands,prior.hands+1);
      assert.ok(h.finished&&h.players[0].folded);
      assert.ok(await js("!!document.querySelector('.battle-hero-seat.is-folded')&&!document.querySelector('[data-testid=battle-hero-cards] .battle-card')"));
      t.shown=await js("audit.shown");
      t.history=h.history.map(({seat,type,street},index)=>({seat,type,street,index}));
      const expected=t.history.filter(x=>["check","fold"].includes(x.type)).map(x=>[x.index,x.seat,x.type]);
      assert.deepEqual(t.shown.map(x=>[x.index,x.seat,x.type]),expected);
      for(const x of t.shown){
        assert.ok(x.painted&&x.visible,JSON.stringify(x));
        assert.match(x.text,x.type==="fold"?/弃牌FOLD/:/过牌CHECK/);
        assert.equal(x.chips,0);assert.equal(x.cards,+(x.type==="fold"));
        assert.equal(x.live,x.caption);assert.ok(x.caption.includes(x.type==="fold"?"弃牌":"过牌"));
      }
      for(const type of ["check","fold"])for(const hero of [false,true])
        assert.ok(t.shown.some(x=>x.type===type&&(x.seat===0)===hero));
      t.workerCalls=await checkWorker();
      assert.equal(t.workerCalls,h.history.filter(x=>x.seat&&x.type!=="sb"&&x.type!=="bb").length);
      if(mode==="training"){
        await tap("[data-testid=battle-settlement]:enabled");
        await wait(visible(".battle-review-actions"));shot("training-review");
        await click("从本手起点重打");await wait(visible(fold));
        await click("结束练习并返回复盘");await wait(visible(".battle-review-actions"));
        assert.deepEqual(await state(),end);t.replayPreserved=true;
        await click("返回牌桌");
      }else{
        assert.equal(await js("document.querySelectorAll('.battle-review-actions,.battle-key-action,[data-testid=battle-settlement]').length"),0);
        assert.ok(!await js("(async()=>{const db=await BattleStore.open();try{return !!(await db.history(1))[0].botBases}finally{db.close()}})()"));
        t.challengePrivate=true;
      }
      await click("退桌");await wait(visible(".battle-enter:enabled"));
      const left=await state();
      assert.equal(left.wallet,prior.wallet+(left.net-prior.net));assert.equal(left.session,null);
      t.net=left.net-prior.net;
    });
  }
  await scenario("Real Worker, session commands, independent learning and wallet reconciliation over repeated hands",async()=>{
    await navigate("/index.html","#entry-play");
    const meta=await js("("+observe.toString()+")()");
    assert.ok(meta.value&&!meta.v2);
    await js("BattleStore.open().then(x=>{window.dbTest=x;return true})");
    report.cash=[];
    for(const [size,mode] of [[6,"training"],[9,"challenge"]]){
      const a=await state();
      const rows=await js(`(async()=>{
        const db=dbTest;let s=await db.read();const out=[];
        const send=async(t,p)=>s=await db.execute(BattleSession.command(s,t,p));
        if(s.bankruptcy)await send("claim");
        await send("enter",{size:${size},mode:"${mode}",roomId:1});
        for(let i=0;i<6;i++){
          if(s.session.stacks[0]===0){
            if(s.bankruptcy)await send("claim");
            await send("rebuy");
          }
          await send("start");
          while(!s.session.hand.finished){
            const h=s.session.hand;
            if(h.actor)await send("bot");
            else await send("act",{action:{type:h.legal.check?"check":h.legal.callAmount<=8*h.bb?"call":"fold"}});
          }
          const r=await db.hand(s.lastHandId);
          if(!r||r.id!==s.session.hand.id||r.mode!=="${mode}"||r.stack-r.startStacks[0]!==r.net||
             (r.mode==="challenge"&&r.botBases))throw Error("history mismatch");
          out.push({number:r.number,net:r.net,actions:r.history.length-2,showdown:r.showdown,board:r.board.length});
        }
        await send("leave");return out;
      })()`);
      const b=await state(),delta=rows.reduce((s,r)=>s+r.net,0);
      assert.equal(b.hands-a.hands,6);assert.equal(b.net-a.net,delta);
      assert.equal(b.wallet-a.wallet,delta+b.grants-a.grants);
      const workerCalls=await checkWorker();
      assert.ok(workerCalls>0);report.cash.push({size,mode,rows,workerCalls});
    }
  });
  await scenario("Full 18/40 BB deals on the APK engine with all six ability levels and both table sizes",async()=>{
    const before=await state();
    report.short=[];
    for(const size of [6,9])for(const depth of [18,40]){
      const cell={size,depth,rows:[],workerCalls:0};report.short.push(cell);
      for(let batch=0;batch<3;batch++){
        const rows=await js(`(async()=>{
          const rows=[],size=${size},depth=${depth};
          for(let j=0;j<6;j++){
            const i=6*${batch}+j,seed=0x57000000+size*10000+depth*100+i;
            const roster=BattleBots.roster(j+1,size,seed^0x123456);
            let rng=seed^0x31234567;
            let h=BattleEngine.startHand({stacks:Array(size).fill(depth*2),sb:1,bb:2,button:i%size,seed,handId:"guest-"+seed});
            let bots=0;
            while(!h.finished){
              const v=BattleEngine.view(h,h.actor);
              if(!h.actor)h=BattleEngine.act(h,{type:v.legal.check?"check":v.legal.callAmount<=16?"call":"fold"});
              else{
                const d=await dbTest.decide(v,roster[h.actor],rng);
                if(d.basis.strategyClass==="fallback")throw Error("budget or timeout");
                rng=d.rngState;bots++;h=BattleEngine.act(h,d.action);
              }
            }
            if(!BattleEngine.validate(h)||h.result.net.reduce((s,x)=>s+x,0)!==0)throw Error("invalid terminal");
            rows.push({seed,room:j+1,bots,showdown:h.result.showdown,net:h.result.net,board:h.board.length});
          }
          return rows;
        })()`);
        const calls=await checkWorker();
        assert.equal(calls,rows.reduce((n,x)=>n+x.bots,0));
        cell.workerCalls+=calls;cell.rows.push(...rows);
      }
    }
    assert.deepEqual(await state(),before);
    stats.ms=quantiles(times);
    assert.ok(stats.changes>0&&stats.examples.some(x=>x.street==="flop"));
    assert.ok(Object.keys(stats.streets).length===4);
    await js("dbTest.close()");
  });
};
