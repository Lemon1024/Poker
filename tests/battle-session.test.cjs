const test = require("node:test");
const assert = require("node:assert/strict");
const Session = require("../battle/session.js");
const Engine = require("../battle/engine.js");
const Bots = require("../battle/bots.js");

function funded(wallet) {
  const a = Session.initial();
  a.grants = a.wallet = wallet;
  a.eligibleRooms = Session.eligibility(wallet);
  a.highestRoom = Math.max(1,...a.eligibleRooms);
  return a;
}
function perform(a,type,payload={},runtime={}) {
  const command = Session.command(Session.project(a),type,payload);
  return Session.apply(a,command,runtime);
}
function enter(a,seed=1,roomId=1,size=6,mode="training") {
  perform(a,"enter",{roomId,size,mode},{seeds:[34,seed,124]});
}
// A fixed public betting line sets an exact investment for each named seat.
function line(target,seats) {
  return view => {
    if (!seats.includes(view.seat)) return {type:"fold"};
    if (view.street === "preflop" && view.currentBet < target) return {type:"raise",raiseTo:target};
    return {type:view.legal.check ? "check" : "call"};
  };
}
function play(a,policy,observe=() => {}) {
  perform(a,"start");
  const bots = {decide:(view,profile,rngState) => ({action:policy(view),rngState})};
  let result;
  while (!a.session.hand.finished) {
    const hand = a.session.hand;
    const view = Engine.view(hand,hand.actor);
    result = perform(a,hand.actor ? "bot" : "act",hand.actor ? {} : {action:policy(view)},{bots});
    observe(a,result);
  }
  return result.record;
}
// Try fixed shuffle seeds until the requested outcome; all stacks come from the real engine.
function example(wallet,roomId,policy,net) {
  for (let seed=0; seed<400; seed++) {
    const a = funded(wallet);
    enter(a,seed,roomId);
    const record = play(a,policy);
    if (record.net === net) return {a,record,seed};
  }
  assert.fail("The scripted line did not produce the specified outcome");
}
function freeFoldSpot() {
  const a = Session.initial();
  enter(a);
  perform(a,"start");
  const policy = line(2,[0,1]);
  const bots = {decide:(view,_,rngState) => ({action:policy(view),rngState})};
  for (;;) {
    const h = a.session.hand;
    assert.equal(h.finished,false);
    const view = Engine.view(h,h.actor);
    if (!h.actor && view.legal.check) return a;
    perform(a,h.actor ? "bot" : "act",h.actor ? {} : {action:policy(view)},{bots});
  }
}

test("buy-in is a transfer; deep winnings continue and cash out once",() => {
  const a = funded(5000);
  enter(a);
  assert.equal(a.wallet,4800);
  assert.equal(a.session.stacks[0],200);
  assert.throws(() => perform(a,"enter",{roomId:1,size:9,mode:"challenge"}));
  const {a:winner,record} = example(5000,1,line(150,[0,1,2,3]),450);
  assert.deepEqual([winner.wallet,winner.session.stacks[0],winner.net,record.stack],[4800,650,450,650]);
  assert.throws(() => perform(winner,"topUp"));
  const continuation = structuredClone(winner);
  perform(continuation,"start");
  assert.equal(continuation.session.hand.players[0].startStack,650);
  const leave = Session.command(Session.project(winner),"leave");
  assert.equal(Session.apply(winner,leave).events[0].amount,650);
  assert.throws(() => Session.apply(winner,leave),{code:"STALE"});
  assert.deepEqual([winner.wallet,winner.net,winner.hands,winner.session],[5450,450,1,null]);
});

test("top-up is between hands, short stacks can continue, re-entry checks the current wallet",() => {
  const {a} = example(700,1,line(80,[0,1,2]),-80);
  assert.deepEqual([a.wallet,a.session.stacks[0]],[500,120]);
  perform(a,"topUp");
  assert.deepEqual([a.wallet,a.session.stacks[0],a.net],[420,200,-80]);
  const {a:mid} = example(400,2,line(250,[0,1,2]),-250);
  const restored = JSON.parse(JSON.stringify(mid));
  perform(restored,"start");
  assert.equal(restored.session.hand.players[0].startStack,150);
  perform(mid,"leave");
  assert.deepEqual([mid.wallet,mid.highestRoom,mid.eligibleRooms],[150,2,[1]]);
  assert.throws(() => enter(mid,0,2));
  enter(mid);
  assert.deepEqual([mid.wallet,mid.session.stacks[0]],[0,150]);
});

test("lowest-room 17-chip same-table rebuy retains roster, button and hand numbering",() => {
  const {a} = example(217,1,line(200,[0,1,2]),-200);
  const {id,number,button,roster} = structuredClone(a.session);
  assert.deepEqual([a.wallet,a.bankruptcy,a.session.stacks[0]],[17,null,0]);
  assert.throws(() => perform(a,"claim"));
  perform(a,"rebuy");
  assert.deepEqual([a.wallet,a.session.stacks[0],a.session.id,a.session.number,a.session.button,a.session.roster],
    [0,17,id,number,button,roster]);
  perform(a,"start");
  assert.equal(a.session.hand.button,(button+1)%6);
  assert.equal(a.session.hand.players[0].startStack,17);
});

test("grants require a settled zero asset event, repeat bankruptcies have different identifiers",() => {
  let proof;
  for (let seed=0; seed<400 && !proof; seed++) {
    const a = funded(200);
    enter(a,seed);
    assert.throws(() => perform(a,"claim"));
    let sawPending = false;
    const first = play(a,line(200,[0,1,2]),current => {
      if (!current.session.hand.finished && !current.session.hand.players[0].stack) {
        sawPending = true;
        assert.equal(current.bankruptcy,null);
        assert.throws(() => perform(current,"claim"));
      }
    });
    if (first.net !== -200) continue;
    const eventId = a.bankruptcy;
    assert.equal(eventId,"bankrupt:" + first.id);
    const cmd = Session.command(Session.project(a),"claim");
    assert.equal(Session.apply(a,cmd).events[0].type,"relief");
    assert.throws(() => Session.apply(a,cmd),{code:"STALE"});
    assert.throws(() => perform(a,"claim"));
    assert.deepEqual([a.wallet,a.grants,a.net,a.hands],[200,400,-200,1]);
    perform(a,"rebuy");
    const second = play(a,line(25,[0,2,3]));
    if (second.net !== 50 || !sawPending) continue;
    proof = [a.session.stacks[0],a.net,a.hands,a.stats[0].bbNet];
  }
  assert.deepEqual(proof,[250,-150,2,-75]);
  const twice = Session.initial();
  enter(twice,0);
  const firstLoss = play(twice,line(200,[0,1,2]));
  assert.equal(firstLoss.net,-200);
  const firstEvent = twice.bankruptcy;
  perform(twice,"claim"); perform(twice,"rebuy");
  const secondLoss = play(twice,line(200,[0,2,3]));
  assert.equal(secondLoss.net,-200);
  assert.equal(twice.bankruptcy,"bankrupt:" + secondLoss.id);
  assert.notEqual(twice.bankruptcy,firstEvent);
  const paid = perform(twice,"claim").events[0];
  assert.equal(paid.bankruptcy,"bankrupt:" + secondLoss.id);
  assert.deepEqual([twice.wallet,twice.grants,twice.net,twice.hands],[200,600,-400,2]);
  assert.throws(() => perform(twice,"claim"));
});

test("committed hand resumes at each step with both RNG streams, same settlement and no repeated payout",() => {
  const a = Session.initial();
  enter(a,54,1,9,"challenge");
  perform(a,"start");
  while (!a.session.hand.finished) {
    const expected = structuredClone(a);
    const hand = a.session.hand;
    const action = hand.actor ? null : {type:Engine.legalActions(hand).check ? "check" : "call"};
    const command = Session.command(Session.project(a),hand.actor ? "bot" : "act",action ? {action} : {});
    const result = Session.apply(a,command,{at:99});
    assert.deepEqual(Session.apply(expected,command,{at:99}),result);
    assert.deepEqual(a,expected);
    assert.throws(() => Session.apply(a,command),{code:"STALE"});
    if (result.record) {
      assert.equal(result.record.size,9);
      assert.equal(result.record.decisions.length > 0,true);
      for (const d of result.record.decisions) {
        assert.equal(d.view.finished,false);
        assert.deepEqual(d.view.players.filter(p => p.hole).map(p => p.seat),[0]);
        assert.equal(d.view.deck,undefined);
      }
      assert.equal(result.record.roster,undefined);
      assert.equal(result.record.dealRng,undefined);
      assert.deepEqual(result.record.shown.map(p => p.seat),
        result.record.showdown ? a.session.hand.players.filter(p => !p.folded).map(p => p.seat) : []);
    }
  }
  assert.equal(a.hands,1);
  assert.ok(Session.project(a).session.roster.slice(1).every(p => Object.keys(p).join(",") === "name"));
});

test("queued exit with a preflop fold counts once and returns exactly the final stack",() => {
  const a = funded(5000);
  enter(a);
  perform(a,"start");
  const sessionId = a.session.id;
  perform(a,"leave");
  assert.equal(a.session.leavePending,true);
  assert.equal(a.wallet,4800);
  assert.throws(() => perform(a,"enter",{roomId:2,size:9,mode:"challenge"}));
  const passive = {decide:(view,_,rngState) => ({action:{type:view.legal.check ? "check" : "call"},rngState})};
  let closed;
  while (a.session) {
    const user = a.session.hand.actor === 0;
    closed = perform(a,user ? "act" : "bot",user ? {action:{type:"fold"}} : {},{bots:passive});
  }
  assert.equal(closed.record.decisions[0].action.type,"fold");
  assert.equal(closed.record.autoReviewReason,null);
  assert.equal(closed.record.cashout,200);
  assert.deepEqual([a.wallet,a.net,a.hands],[5000,0,1]);
  assert.ok(closed.events.some(e => e.id === "cashout:" + sessionId));
  enter(a,21,2,9,"challenge");
  const second = play(a,line(4,[0,1,2]));
  assert.deepEqual(a.stats.map(r => [r.roomId,r.size,r.mode,r.hands,r.bbNet]),[
    [1,6,"training",1,0],[2,9,"challenge",1,second.net/4]
  ]);
  const mixed = Session.initial();
  enter(mixed,2);
  const low = play(mixed,line(150,[0,1,2,3]));
  perform(mixed,"leave");
  enter(mixed,21,2,9,"challenge");
  const high = play(mixed,line(4,[0,1,2]));
  assert.deepEqual([low.bb,low.net,high.bb,high.net],[2,450,4,-4]);
  assert.deepEqual(mixed.stats.map(r => [r.hands,r.net,r.bbNet]),[[1,450,225],[1,-4,-1]]);
  assert.deepEqual([mixed.hands,mixed.net],[2,446]);
});

test("settled review retains decision sources only for robots that showed their hands",()=>{
  let a = funded(200);
  enter(a);
  perform(a,"start");
  const policy = line(2,[0,1]);
  const bots = {decide:(view,profile,rngState)=>({action:policy(view),rngState,basis:{type:"heuristic"}})};
  let result;
  while (!a.session.hand.finished) {
    const h = a.session.hand;
    result = h.actor ? perform(a,"bot",{},{bots}) : perform(a,"act",{action:policy(Engine.view(h,0))});
    assert.equal(Session.project(a).session.botBases,undefined);
    assert.ok(Session.project(a).session.hand.history.every(row=>row.basis===undefined));
    a = JSON.parse(JSON.stringify(a));
  }
  assert.deepEqual(result.record.shown.map(p=>p.seat),[0,1]);
  assert.ok(result.record.botBases.length>0);
  for (const {index,basis} of result.record.botBases) {
    assert.equal(result.record.history[index].seat,1);
    assert.deepEqual(basis,{type:"heuristic"});
  }
});

test("automatic review uses the decision snapshot when the hero folds facing a free check",() => {
  const a = freeFoldSpot();
  const {record} = perform(a,"act",{action:{type:"fold"}});
  assert.equal(record.decisions[record.autoReviewIndex].view.legal.check,true);
  assert.match(record.autoReviewReason,/免费过牌/);
});

test("non-integer amounts, inconsistent accounts, old hand versions and unsupported snapshots fail closed",() => {
  const a = Session.initial();
  assert.throws(() => Session.check({...a,wallet:NaN}));
  assert.throws(() => Session.check({...a,wallet:Number.MAX_SAFE_INTEGER+1}));
  assert.throws(() => Session.check({...a,grants:201}));
  assert.throws(() => Session.check({...a,schema:3}));
  assert.throws(() => Session.project(null));
  enter(a);
  perform(a,"start");
  const cmd = Session.command(Session.project(a),"bot");
  const bad = {...cmd,handVersion:99};
  assert.throws(() => Session.apply(a,bad),{code:"STALE"});
  a.session.hand.players[0].stack--;
  assert.throws(() => Session.check(a),/筹码/);
  assert.equal(typeof Bots.decide,"function");
});

// Opt in with POKER_BATTLE_DB_BROWSER=1, POKER_BROWSER and POKER_PLAYWRIGHT.
// Each browser context has its own disposable IDB origin.
if (process.env.POKER_BATTLE_DB_BROWSER === "1") {
  test("offline Chromium IndexedDB: competing tabs, abort rollback, reopen, learning and migrations",async () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const {pathToFileURL} = require("node:url");
    const {chromium} = require(process.env.POKER_PLAYWRIGHT || "playwright");
    const root = path.resolve(__dirname,"..");
    const work = fs.mkdtempSync(path.join(root,".work","battle-db-"));
    process.env.TEMP = process.env.TMP = process.env.TMPDIR = work;
    const pageFile = path.join(work,"store.html");
    const html=fs.readFileSync(path.join(root,"battle/index.html"),"utf8");
    const scripts=[...html.matchAll(/<script defer src="([^"]+)"/g)].map(m=>m[1]);
    assert.ok(scripts.includes("store.js"));
    const files=scripts.slice(scripts.indexOf("../web/equity.js"),scripts.indexOf("store.js")+1).map(f=>path.join("battle",f));
    fs.writeFileSync(pageFile,'<!doctype html><meta charset="utf-8">\n' +
      files.map(f => '<script src="' + pathToFileURL(path.join(root,f)) + '"></script>').join("\n"));
    const browser = await chromium.launch({channel:process.env.POKER_BROWSER ? undefined : "chrome",
      executablePath:process.env.POKER_BROWSER,headless:true,args:["--disable-breakpad","--disable-crash-reporter"]});
    try {
      const context = await browser.newContext({offline:true});
      const pages = await Promise.all([context.newPage(),context.newPage()]);
      const url = pathToFileURL(pageFile).href;
      const [one,two] = pages;
      const connect = page => page.evaluate(async () => {window.db = await BattleStore.open();});
      await Promise.all(pages.map(async p => {await p.goto(url); await connect(p);}));
      const read = page => page.evaluate(() => db.read());
      const make = (page,type,payload={}) => page.evaluate(async args =>
        BattleSession.command(await db.read(),args.type,args.payload),{type,payload});
      const execute = (page,c) => page.evaluate(async command => {
        try {return {ok:true,state:await db.execute(command)};}
        catch (error) {return {ok:false,code:error.code || error.name};}
      },c);
      const buy = await make(one,"enter",{roomId:1,size:9,mode:"challenge"});
      const both = await Promise.all([execute(one,buy),execute(two,buy)]);
      assert.ok(both.every(r => r.ok && r.state.wallet===0 && r.state.session.stacks[0]===200));
      assert.deepEqual(both[0].state,both[1].state);
      const initial = both[0].state;
      const dealEvent = "deal:" + initial.session.id + ":h:1";
      // Add a duplicate unique event in this test profile. All other writes must roll back.
      async function editRaw(page,table,operation,key,value) {
        await page.evaluate(({table,operation,key,value}) => new Promise((resolve,reject) => {
          const request = indexedDB.open("river-notes.battle");
          request.onsuccess = () => {
            const raw = request.result, tx = raw.transaction(table,"readwrite");
            const store = tx.objectStore(table);
            if (operation === "delete") store.delete(key);
            else if (key !== undefined) store.put(value,key);
            else store.put(value);
            tx.oncomplete = () => {raw.close();resolve();};
            tx.onabort = () => {raw.close();reject(tx.error);};
          };
        }),{table,operation,key,value});
      }
      await editRaw(one,"events","put",undefined,{id:dealEvent});
      const first = await make(one,"start");
      assert.equal((await execute(one,first)).ok,false);
      assert.deepEqual(await read(two),initial);
      await editRaw(one,"events","delete",dealEvent);
      const second = await make(two,"start");
      const startRace = await Promise.all([execute(one,first),execute(two,second)]);
      assert.equal(startRace.filter(r => r.ok).length,1);
      assert.equal(startRace.find(r => !r.ok).code,"STALE");
      const started = await read(two);
      await one.reload(); await connect(one);
      assert.deepEqual(await read(one),started);
      let steps = 0;
      while (!(await read(one)).session.hand.finished) {
        const state = await read(one);
        const {actor,legal} = state.session.hand;
        const input = actor ? await make(one,"bot") : await make(one,"act",{action:{type:legal.check ? "check" : "call"}});
        const accepted = await Promise.all([execute(one,input),execute(two,input)]);
        assert.ok(accepted.every(r => r.ok));
        assert.deepEqual(accepted[0].state,accepted[1].state);
        if (steps++ === 3) {
          await two.reload(); await connect(two);
          assert.deepEqual(await read(two),accepted[0].state);
        }
        assert.ok(steps<1000);
      }
      const settled = await read(one);
      assert.equal(settled.hands,1);
      const saved = await one.evaluate(async id => {
        const [h] = await db.history(1);
        await db.mark(id); await db.mark(id);
        return [h,await db.hand(id),await db.mistakes(),await db.history(1,h.version)];
      },settled.lastHandId);
      assert.equal(saved[0].id,settled.lastHandId);
      assert.deepEqual(saved[0],saved[1]);
      assert.deepEqual(saved[2],[saved[0]]);
      assert.deepEqual(saved[3],[]);
      assert.deepEqual(await read(two),settled);
      const leave = await make(two,"leave");
      const cashed = await Promise.all([execute(two,leave),execute(one,leave)]);
      assert.ok(cashed.every(r => r.ok && r.state.wallet === settled.wallet + settled.session.stacks[0]));
      const spot = freeFoldSpot();
      spot.version += cashed[0].state.version;
      await editRaw(one,"account","put","active",spot);
      const mistake = await make(one,"act",{action:{type:"fold"}});
      const hand = (await execute(one,mistake)).state.lastHandId;
      assert.ok((await execute(two,mistake)).ok);
      const automatic = await two.evaluate(async id => {
        const rows = (await db.mistakes()).filter(row => row.id===id);
        await db.mark(id,false);
        return [rows,await db.hand(id),(await db.mistakes()).filter(row => row.id===id)];
      },hand);
      assert.equal(automatic[0].length,1);
      assert.match(automatic[0][0].autoReviewReason,/免费过牌/);
      assert.deepEqual(automatic[0][0],automatic[1]);
      assert.deepEqual(automatic[2],[]);
      await context.close();

      // Complete real bankruptcy fixture for duplicate and competing claims on two IDB connections.
      const loss = example(200,1,line(200,[0,1,2]),-200);
      const claims = await browser.newContext({offline:true});
      const cp = await Promise.all([claims.newPage(),claims.newPage()]);
      await Promise.all(cp.map(async p => {await p.goto(url);await connect(p);}));
      await editRaw(cp[0],"account","put","active",loss.a);
      await editRaw(cp[0],"hands","put",undefined,loss.record);
      await editRaw(cp[0],"events","put",undefined,{id:loss.a.bankruptcy,type:"bankruptcy"});
      const cmds = await Promise.all(cp.map(p => make(p,"claim")));
      const claimed = await Promise.all([execute(cp[0],cmds[0]),execute(cp[1],cmds[1])]);
      assert.deepEqual(claimed.filter(r => r.ok).map(r => r.state.wallet),[200]);
      const winner = claimed.findIndex(r => r.ok);
      assert.equal((await execute(cp[1-winner],cmds[winner])).state.wallet,200);
      await claims.close();

      // Render the actual history page after two committed hands at different stakes.
      // Fix only the shuffle seeds and the actors' chosen betting line in this test context.
      const statsContext = await browser.newContext({offline:true});
      const statsPage = await statsContext.newPage();
      await statsPage.goto(pathToFileURL(path.join(root,"battle","index.html")).href);
      await statsPage.getByRole("button",{name:"带入 200",exact:true}).waitFor();
      const persisted = await statsPage.evaluate(async () => {
        const db = await BattleStore.open();
        let state = await db.read();
        async function send(type,payload={}) {
          state = await db.execute(BattleSession.command(state,type,payload));
        }
        const originalRng = crypto.getRandomValues.bind(crypto), originalBot = BattleBots.decide;
        try {
          for (const spec of [
            {roomId:1,size:6,mode:"training",seed:2,seats:[0,1,2,3],target:150},
            {roomId:2,size:9,mode:"challenge",seed:21,seats:[0,1,2],target:4}
          ]) {
            crypto.getRandomValues = array => {
              if (array instanceof Uint32Array && array.length===3) {array.set([34,spec.seed,124]);return array;}
              return originalRng(array);
            };
            function action(view) {
              if (!spec.seats.includes(view.seat)) return {type:"fold"};
              if (view.street==="preflop" && view.currentBet<spec.target) return {type:"raise",raiseTo:spec.target};
              return {type:view.legal.check ? "check" : "call"};
            }
            BattleBots.decide = (view,profile,rngState) => ({action:action(view),rngState});
            await send("enter",{roomId:spec.roomId,size:spec.size,mode:spec.mode});
            await send("start");
            while (!state.session.hand.finished) {
              if (state.session.hand.actor===0) await send("act",{action:action(state.session.hand)});
              else await send("bot");
            }
            await send("leave");
          }
          return (await db.history()).map(h => [h.bb,h.net]);
        } finally {
          crypto.getRandomValues = originalRng;
          BattleBots.decide = originalBot;
          db.close();
        }
      });
      assert.deepEqual(persisted,[[4,-4],[2,450]]);
      await statsPage.reload();
      await statsPage.locator(".battle-wallet").waitFor();
      assert.equal(await statsPage.locator(".stats-table,#history-nav").count(),0);
      const stats=await statsPage.evaluate(async()=>{const db=await BattleStore.open();try{return (await db.read()).stats;}finally{db.close();}});
      assert.deepEqual(stats.map(g=>g.bbNet*100/g.hands),[22500,-100]);
      assert.equal(stats.reduce((sum,g)=>sum+g.bbNet,0)*100/2,11200);
      await statsContext.close();

      // A v1 ledger with history upgrades in place. An incomplete v1 upgrade aborts intact.
      for (const valid of [true,false]) {
        const migration = await browser.newContext({offline:true});
        const page = await migration.newPage();
        await page.goto(url);
        await page.evaluate(async ({valid,a,h}) => {
          await new Promise((resolve,reject) => {
            const req = indexedDB.open("river-notes.battle",1);
            req.onupgradeneeded = () => {
              const db = req.result;
              const account = db.createObjectStore("account");
              db.createObjectStore("commands",{keyPath:"commandId"});
              const events = db.createObjectStore("events",{keyPath:"id"});
              events.add({id:"original-event"});
              if (valid) events.add({id:a.bankruptcy,type:"bankruptcy"});
              db.createObjectStore("hands",{keyPath:"id"}).add(h);
              if (valid) {a.schema=1;delete a.eligibleRooms;account.put(a,"active");}
            };
            req.onsuccess = () => {req.result.close();resolve();};
            req.onerror = () => reject(req.error);
          });
        },{valid,a:loss.a,h:loss.record});
        if (valid) {
          await connect(page);
          assert.deepEqual(await read(page),Session.project(loss.a));
          assert.deepEqual(await page.evaluate(id => db.hand(id),loss.record.id),loss.record);
          await editRaw(page,"hands","delete",loss.record.id);
          await assert.rejects(read(page),/结算记录/);
        } else {
          await assert.rejects(connect(page));
          assert.deepEqual(await page.evaluate(() => new Promise(resolve => {
            const req = indexedDB.open("river-notes.battle");
            req.onsuccess = () => {
              const db = req.result;
              const events = db.transaction("events").objectStore("events").getAll();
              events.onsuccess = () => {db.close();resolve([db.version,events.result]);};
            };
          })),[1,[{id:"original-event"}]]);
        }
        await migration.close();
      }
    } finally {await browser.close();}
  });
}
