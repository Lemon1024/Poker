// Real file://, IDB, commands and renderer. Only the bot's choice is scripted.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.POKER_PLAYWRIGHT||'playwright');
const output=process.env.POKER_REPORT_DIR||path.resolve('.work/feedback');
fs.mkdirSync(output,{recursive:true});
const url=new URL('battle/index.html',pathToFileURL(process.env.POKER_ENTRY||path.resolve('index.html'))).href;
const report={errors:[],external:[],cases:[]};
async function run(browser,size,width) {
  const page=await browser.newPage({offline:true,viewport:{width,height:width===1366?900:940}});
  try {
    page.setDefaultTimeout(9500);
    page.on('pageerror',e=>report.errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
    page.on('request',r=>{if(/^https?:|^wss?:/.test(r.url()))report.external.push(r.url());});
    await page.goto(url);
    await page.locator('.battle-wallet').waitFor();
    await page.evaluate(async size=>{
      const db=await BattleStore.open();
      let s=await db.read();
      const send=async(type,payload)=>s=await db.execute(BattleSession.command(s,type,payload));
      await send('enter',{roomId:1,size,mode:'training'});
      await send('start');
      BattleBots.decide=(v,p,rngState)=>({rngState,action:{type:'fold'}});
      while(s.session.hand.actor) await send('bot');
      db.close();
    },size);
    await page.reload();
    await page.getByRole('button',{name:'继续对局'}).click();
    const button=id=>page.getByTestId('battle-'+id);
    const bubble=(seat,action)=>page.locator('[data-seat="'+seat+'"] .battle-feedback[data-action="'+action+'"]:visible');
    const shot=name=>page.screenshot({path:path.join(output,[size,width,name].join('-')+'.png')});
    await page.evaluate(()=>{
      BattleBots.decide=(v,p,rngState)=>({rngState,action:{type:v.street==='turn'&&v.seat===1?'fold':v.legal.check?'check':'call'}});
      window.played=[];
      new MutationObserver(rows=>{
        for (const {target:b} of rows) if(b.matches('.battle-feedback:not([hidden])')&&b.dataset.index)
          played.push([Number(b.dataset.index),Number(b.parentNode.dataset.seat),b.dataset.action]);
      }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['hidden']});
    });
    if(width===390) {
      await page.evaluate(()=>{
        const command=BattleSession.command;
        BattleSession.command=(...args)=>{
          BattleSession.command=command;
          const stale=command(...args);stale.version--;return stale;
        };
      });
      await button('passive').click();
      await page.getByText(/另一窗口已推进/).waitFor();
      assert.deepEqual(await page.evaluate(()=>played),[]);
    }
    await button('passive').click();
    await bubble(0,'call').waitFor();await shot('call');
    await bubble(2,'check').waitFor();await shot('bot-check');
    await page.locator('[data-testid=battle-passive]:enabled').waitFor();
    await button('passive').dblclick();
    await bubble(0,'check').waitFor();
    assert.match(await bubble(0,'check').textContent(),/过牌CHECK/);
    assert.match(await page.locator('.battle-feedback-live').textContent(),/你，过牌/);
    assert.equal(await page.locator('.battle-motion-chip').count(),0);
    assert.match(await page.locator('.battle-feedback-caption').innerText(),/你，过牌/);
    await shot('check');
    await bubble(1,'fold').waitFor();await shot('bot-fold');
    await page.locator('[data-testid=battle-fold]:enabled').waitFor();
    await button('fold').click();
    assert.equal(await bubble(0,'fold').count(),0);
    await button('confirm-action').click();
    await bubble(0,'fold').waitFor();
    assert.match(await bubble(0,'fold').textContent(),/弃牌FOLD/);
    assert.equal(await page.locator('[data-motion-step=fold] .battle-motion-card').count(),1);
    await shot('fold');
    await page.locator('.battle-hero-seat.is-folded').waitFor();
    assert.equal(await button('hero-cards').locator('.battle-card').count(),0);
    await page.waitForFunction(()=>!document.querySelector('.battle-feedback:not([hidden]),.battle-motion-layer'));
    const result=await page.evaluate(async()=>{
      const db=await BattleStore.open(),s=await db.read();db.close();
      const expected=s.session.hand.history.map((a,i)=>[i,a.seat,a.type]).slice(s.session.size-1);
      return {played,expected};
    });
    assert.deepEqual(result.played,result.expected);
    report.cases.push({size,width,actions:result.played.length});
    if(width===390 || width===1366) {
      // Next hand has button 1. Script a small open followed by a flop bet and uncalled shove.
      await page.evaluate(()=>{
        BattleBots.decide=(v,p,rngState)=>{
          let action={type:'fold'};
          if(v.street==='preflop') {
            if(v.seat===4)action={type:'raise',raiseTo:6};
            else if(v.seat===2||v.seat===3)action={type:'call'};
          } else if(!v.currentBet)action={type:'raise',raiseTo:8};
          else if(v.seat===3)action={type:'allin'};
          return {action,rngState};
        };
      });
      await page.getByRole('button',{name:'下一手',exact:true}).click();
      await bubble(2,'sb').waitFor();await shot('blinds');
      await bubble(4,'raise').waitFor();await shot('raise');
      await page.locator('[data-testid=battle-passive]:enabled').click();
      await bubble(2,'bet').waitFor();await shot('bet');
      await bubble(3,'all-in').waitFor();await shot('all-in');
      await page.locator('[data-testid=battle-fold]:enabled').click();
      await bubble(3,'refund').waitFor();await shot('refund');
      await bubble(3,'award').waitFor();await shot('award');
      await page.locator('.is-settled').waitFor();
    }
    if(width===390) {
      await page.evaluate(()=>{
        const root=document.querySelector('.battle-table-shell');
        window.testMotion=BattleMotion.create({root,onChange(){},onFeedback(a){root.dataset.test=a.length;}});
        const seq=version=>({version,steps:[{kind:'check',actions:[{}],transfers:[]}]});
        window.probe=v=>testMotion.play(seq(v));
        if(!probe(1)||probe(1)) throw Error('duplicate');
        testMotion.cancel();
        if(testMotion.active||root.dataset.test!=='0'||testMotion.play(seq(2),{fast:true})) throw Error('cancel/fast');
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        document.dispatchEvent(new Event('visibilitychange'));
        if(probe(3)) throw Error('hidden');
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await page.evaluate(()=>probe(4)),false);
    }
  } finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER,channel:process.env.POKER_BROWSER?undefined:'chrome'});
  try {
    for(const width of [390,320,768,1366]) await Promise.all([6,9].map(size=>run(browser,size,width)));
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
  } finally {
    await browser.close(); console.log(report);
    fs.writeFileSync(path.join(output,'feedback.json'),JSON.stringify(report,null,2));
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
