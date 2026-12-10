const {run,fixture,path,assert}=require("./product-browser-lib.cjs");
run(async({open,report,dir})=>{
  for(const size of [6,9]) {
    const p=await open(size===6?390:320,size===6?844:640);
    await fixture(p,size);
    const btn=name=>p.getByRole("button",{name,exact:true});
    const buy=p.locator(".battle-reveal-buy"),holes=p.locator(".battle-seat-cards [role=img]");
    const read=()=>p.evaluate(async()=>{
      const db=await BattleStore.open(),state=await db.read(),id=state.lastHandId;
      try{return {state,record:await db.hand(id),history:await db.history(),paid:await db.handReveal(id)}}
      finally{db.close()}
    });
    const old=await read();assert.equal(old.paid,null);assert.deepEqual(old.record.shown,[]);
    assert.equal(await holes.count(),0);
    assert.ok(old.state.session.hand.players.slice(1).every(x=>!x.hole));
    await buy.click();assert.match(await p.locator(".battle-drawer").innerText(),/2 BB \/ 4 筹码[\s\S]*199[\s\S]*195/);
    await btn("取消").click();assert.deepEqual(await read(),old);
    await p.evaluate(async()=>{
      const db=await BattleStore.open(),s=await db.read(),cmd=BattleSession.command(s,"revealAll",{handId:s.lastHandId});
      const add=IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add=function(...args){
        const req=add.apply(this,args);if(this.name==="commands")throw Error("injected write failure");return req;
      };
      try { await db.execute(cmd);throw Error("abort ignored") }
      catch(e){if(e.message==="abort ignored")throw e}
      finally{IDBObjectStore.prototype.add=add;db.close()}
    });
    assert.deepEqual(await read(),old);
    await buy.click();await btn("确认查看").click();await btn("全部手牌 · 已购买").waitFor();
    const saved=await read();
    assert.equal(saved.paid.players.length,size);assert.equal(saved.state.session.stacks[0],195);
    assert.deepEqual(saved.history,old.history);assert.deepEqual(saved.record,old.record);
    assert.equal(await holes.count(),size*2);
    await p.screenshot({path:path.join(dir,"paid-"+size+".png")});
    await btn("全部手牌 · 已购买").click();
    assert.equal(await p.locator(".battle-drawer .battle-paid-seat").count(),size);await btn("关闭").click();
    await p.reload();await btn("继续对局").click();await btn("全部手牌 · 已购买").waitFor();
    assert.deepEqual(await read(),saved);assert.equal(await holes.count(),size*2);
    await btn("整手复盘").click();await p.getByText("全部手牌",{exact:true}).click();
    assert.equal(await p.locator(".battle-paid-seat").count(),size);await btn("返回牌桌").click();
    await btn("退桌").click();await p.getByText("训练复盘 · 已购手牌").click();
    await p.locator(".battle-paid-history summary").first().click();
    assert.equal(await p.locator(".battle-paid-seat").count(),size);assert.deepEqual((await read()).paid,saved.paid);
    const archived=await read(),replay=p.locator(".battle-paid-history [data-testid=hand-replay]");
    await replay.locator("summary").click();
    await replay.getByRole("button",{name:"以 BB 显示"}).click();
    assert.equal(await replay.locator(".battle-replay-seat .playing-card").count(),2);
    assert.equal(await replay.getByText("底牌未公开",{exact:true}).count(),size-1);
    assert.deepEqual(await read(),archived);
    report.checks.at(-1).paidReplay={size,source:"original public record",unchanged:true};
    await p.context().close();
  }
  for(const mode of ["challenge","training","poor"]){
    const p=await open();await fixture(p,9,mode==="challenge"?mode:"training",mode==="poor"?{grant:4}:{});
    if(mode==="challenge")assert.equal(await p.locator(".battle-reveal-buy,.battle-paid-cards").count(),0);
    if(mode==="poor")assert.ok(await p.locator(".battle-reveal-buy").isDisabled());
    const result=await p.evaluate(async()=>{
      const a=await BattleStore.open(),b=await BattleStore.open(),s=await a.read(),id=s.lastHandId;
      const command=()=>BattleSession.command(s,"revealAll",{handId:id}),first=command();
      const outcomes=await Promise.allSettled([a.execute(first),b.execute(command())]);
      const success=outcomes.filter(x=>x.status==="fulfilled").length;
      let replay=false,second=false;
      if(success){
        const paid=await a.read();replay=(await a.execute(first)).version===paid.version;
        try{await b.execute(BattleSession.command(paid,"revealAll",{handId:id}));second=true}catch{}
      }
      const answer={success,replay,second,cost:s.net-(await a.read()).net,paid:!!await a.handReveal(id)};
      a.close();b.close();return answer;
    });
    const ok=mode==="training";
    assert.deepEqual(result,{success:+ok,replay:ok,second:false,cost:ok?4:0,paid:ok});
    report.checks.at(-1).competing=result;await p.context().close();
  }
}).catch(e=>{console.error(e);process.exitCode=1});
