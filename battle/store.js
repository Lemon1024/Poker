/* Independent from existing training/history storage. All game writes share an IDB transaction. */
const BattleStore = (() => {
  "use strict";
  const session = typeof module !== "undefined" && module.exports ? require("./session.js") : BattleSession;
  const name = "river-notes.battle";
  const version = 2;
  const core = ["account","commands","events","hands"];

  function migrate(request, from) {
    const db = request.result, tx = request.transaction;
    if (from === 0) {
      db.createObjectStore("account");
      db.createObjectStore("commands",{keyPath:"commandId"});
      db.createObjectStore("events",{keyPath:"id"});
      db.createObjectStore("hands",{keyPath:"id"}).createIndex("revision","version",{unique:true});
      const account = session.initial();
      tx.objectStore("account").add(account,"active");
      tx.objectStore("events").add({id:"initial",type:"initialGrant",version:0,at:Date.now(),amount:account.wallet});
    } else {
      // Version 1 used the same four ledger stores; eligibility was computed on read.
      // An existing database with missing account/history never qualifies as a new wallet.
      for (const store of core) tx.objectStore(store);
      const hands = tx.objectStore("hands");
      if (!hands.indexNames.contains("revision")) hands.createIndex("revision","version",{unique:true});
      const account = tx.objectStore("account");
      const read = account.get("active");
      read.onsuccess = () => {
        try {
          const a = read.result;
          if (!a || a.schema !== 1) throw Error("旧账户结构不受支持。");
          a.eligibleRooms = session.eligibility(a.wallet);
          a.schema = 2;
          session.check(a);
          account.put(a,"active");
        } catch (error) {
          tx.abort();
        }
      };
    }
    db.createObjectStore("learning",{keyPath:"id"});
  }
  function transaction(db, stores, mode, body) {
    return new Promise((resolve,reject) => {
      // Older WebViews fall back to their standard transaction durability policy.
      const tx = db.transaction(stores,mode,mode === "readwrite" ? {durability:"strict"} : undefined);
      let result, failure;
      const done = value => {result = value;};
      const guard = work => event => {
        try { work(event); }
        catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || Error("事务中止，未保存改动。"));
      guard(() => body(tx,done,guard))();
    });
  }
  function rangeBefore(value) {
    if (value === Infinity) return null;
    if (!Number.isSafeInteger(value) || value < 0) throw Error("历史游标无效。");
    return IDBKeyRange.upperBound(value,true);
  }
  function decisionWorker() {
    function run() {
      self.onmessage = async ({data:{id,view,profile,seed}}) => {
        const start = performance.now();
        const {action,rngState,basis,diagnostic} = await BattleBots.decideWorker(view,profile,seed);
        self.postMessage({id,choice:{action,rngState,basis},ms:performance.now()-start,
          fallback:diagnostic.fallback || null});
      };
    }
    // WebView only intercepts app assets for the page. Reuse the functions already
    // loaded there so the Worker performs no fetch, even on the first offline run.
    const factory=BattleUseCandidate?createBattleBots:createBattleStableBots;
    const value="createBattleValueBots(createBattleStableBots())";
    const select=BattleV22Enabled?"createBattleEvaluator("+value+",createBattleBots().distribution)":
      BattleValueEnabled?value:factory.name+"()";
    const code = [createPokerLocalRiver,createPokerEngine,createBattleAnalysis,createPreflopRanges,
      createNineHandedTeaching,createPreflopLibrary,createBattleEngine,
      createBattlePreflopPolicy,createBattleShowdownPolicy,createBattleTexture,createBattleBluff,createBattleOpponents,createBattleRiverPolicy,createBattleResponse,factory,createBattleValueBots,
      ...(BattleV22Enabled?[createBattleBots,createPostflopPolicy,createBattleEvaluator]:[]),
      "const PokerLocalRiver=createPokerLocalRiver(),PokerLocalRiverResults="+JSON.stringify(PokerLocalRiverResults)+";",
      "const PreflopRanges=createPreflopRanges(), NineHandedTeaching=createNineHandedTeaching(),",
      "PreflopLibrary=createPreflopLibrary(), BattleEngine=createBattleEngine(),",
      "BattlePreflopPolicy=createBattlePreflopPolicy(), BattleShowdownPolicy=createBattleShowdownPolicy(),",
      "BattleTexture=createBattleTexture(),",
      "BattleBluff=createBattleBluff(),",
      "BattleOpponents=createBattleOpponents(),",
      "BattleRiverPolicy=createBattleRiverPolicy(),",
      "BattleResponse=createBattleResponse(),",
      "BattleBots="+select+";",
      "("+run.toString()+")();"].join("\n");
    const url = URL.createObjectURL(new Blob([code],{type:"text/javascript"}));
    let worker;
    try {worker = new Worker(url);}
    finally {URL.revokeObjectURL(url);}
    const pending = new Map();
    let seq = 0;
    function stop() {
      worker.terminate();
      for (const finish of pending.values()) finish(null);
    }
    worker.onmessage = ({data}) => pending.get(data.id)?.(data.choice);
    worker.onerror = worker.onmessageerror = stop;
    function choose(view,profile,seed) {
      return new Promise(resolve => {
        const id = ++seq;
        const timeout = setTimeout(stop,8000);
        pending.set(id,choice => {
          clearTimeout(timeout);
          pending.delete(id);
          resolve(choice);
        });
        worker.postMessage({id,view,profile,seed});
      });
    }
    return {choose,stop};
  }

  function api(db) {
    const fetchOne = (table,key) => transaction(db,[table],"readonly",(tx,done,guard) => {
      const read = tx.objectStore(table).get(key);
      read.onsuccess = guard(() => done(read.result ?? null));
    });
    function loadAccount(tx,guard,callback) {
      const account = tx.objectStore("account").get("active");
      account.onsuccess = guard(() => {
        const a = account.result;
        session.check(a);
        if (!a.lastHandId) {callback(a);return;}
        // Look up keys only. Full archived hands and event histories stay outside the action path.
        const last = tx.objectStore("hands").getKey(a.lastHandId);
        last.onsuccess = guard(() => {
          if (last.result !== a.lastHandId) throw Error("找不到最近一次结算记录，已停止写入。");
          if (!a.bankruptcy) {callback(a);return;}
          const events = tx.objectStore("events");
          const broke = events.getKey(a.bankruptcy);
          const relief = events.getKey("relief:" + a.bankruptcy);
          relief.onsuccess = guard(() => {
            if (broke.result !== a.bankruptcy || relief.result !== undefined) {
              throw Error("补给状态与账本事件不符，已停止写入。");
            }
            callback(a);
          });
        });
      });
    }
    function history(limit=30,beforeVersion=Infinity) {
      if (!Number.isSafeInteger(limit) || limit < 1) return Promise.reject(Error("历史页数无效。"));
      return transaction(db,["hands"],"readonly",(tx,done,guard) => {
        const result = [];
        const request = tx.objectStore("hands").index("revision").openCursor(rangeBefore(beforeVersion),"prev");
        request.onsuccess = guard(() => {
          const cursor = request.result;
          if (cursor) result.push(cursor.value);
          if (cursor && result.length < limit) cursor.continue();
          else done(result);
        });
      });
    }
    let background;
    const useWorker = typeof location !== "undefined" &&
      location.origin === "https://appassets.androidplatform.net" && typeof Worker !== "undefined";
    let lastSource=null;
    async function prepareBot(c) {
      const a = await fetchOne("account","active"), s = a?.session, h = s?.hand;
      if (!h || h.finished || !h.actor || a.version!==c.version || s.id!==c.sessionId ||
          h.id!==c.handId || h.version!==c.handVersion) return;
      const choice = await decide(session.botView(s,BattleEngine.view(h,h.actor)),s.roster[h.actor],s.botRng);
      if(typeof StrategyData!=="undefined"){
        const version=typeof BattleV22Enabled!=="undefined"&&BattleV22Enabled?"v22":
          typeof BattleValueEnabled!=="undefined"&&BattleValueEnabled?"v21":"stable";
        lastSource={strategyVersion:version,...(version==="v21"?StrategyData.battleSource():
          {sourceType:"heuristic",datasetId:null,qualityStatus:"experimental"})};
      }
      // apply() rechecks all revisions atomically. Never accept a choice supplied by a command.
      return {bots:{decide:() => choice}};
    }
    async function decide(view,profile,seed) {
      if (!useWorker) return BattleBots.decide(view,profile,seed);
      let choice;
      try {
        background ??= decisionWorker();
        choice = await background.choose(view,profile,seed);
      } catch {
        background?.stop();
      }
      if (!choice) {
        background = undefined;
        // Same deterministic, legal check/fold path as an exhausted simulation budget.
        choice = BattleBots.decide(view,profile,seed,{samples:0});
      }
      return choice;
    }
    // Preserve request identity even if the caller changes its form controls during the transaction.
    function execute(input) {
      const encoded = JSON.stringify(input,(_,value) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(Object.keys(value).sort().map(k => [k,value[k]])) : value);
      const c = JSON.parse(encoded);
      if (c.type === "bot" && useWorker) {
        return prepareBot(c).then(runtime => commit(c,encoded,runtime));
      }
      return commit(c,encoded);
    }
    function receipt(tx,guard,id,callback) {
      const events=tx.objectStore("events");
      const hand=tx.objectStore("hands").get(id),settled=events.get("settled:"+id),paid=events.get("revealAll:"+id);
      paid.onsuccess=guard(()=>callback({record:hand.result,settled:settled.result,paid:paid.result}));
    }
    function handReveal(id) {
      return transaction(db,["hands","events","commands"],"readonly",(tx,done,guard)=>{
        receipt(tx,guard,id,({record:r,settled,paid:p})=>{
          if (!p || !session.settledRecord(r,settled) || !session.hasHidden(r)) return done(null);
          const {feeBB,feeChips}=session.revealPrice(r.roomId);
          if (p.type!=="revealAll" || p.handId!==id || p.sessionId!==r.sessionId || p.roomId!==r.roomId ||
              p.feeBB!==feeBB || p.feeChips!==feeChips || !Number.isSafeInteger(p.before) ||
              p.before-feeChips!==p.after || p.after<0 || p.version<=r.version || !p.commandId) return done(null);
          const command=tx.objectStore("commands").get(p.commandId);
          command.onsuccess=guard(()=>{
            const c=command.result && JSON.parse(command.result.encoded);
            if (c?.type!=="revealAll" || c.sessionId!==r.sessionId || c.payload.handId!==id ||
                c.version+1!==p.version || command.result.version!==p.version) return done(null);
            const seats=r.startStacks.flatMap((v,i)=>v>0?[i]:[]),seen=new Set(r.board);
            if (!Array.isArray(p.players) || p.players.length!==seats.length) return done(null);
            const players=[];
            for (const [i,{seat,hole,folded,allIn}] of p.players.entries()) {
              if (seat!==seats[i] || !Array.isArray(hole) || hole.length!==2 ||
                  typeof folded!=="boolean" || typeof allIn!=="boolean") return done(null);
              const known=seat===0?r.hole:r.shown.find(x=>x.seat===seat)?.hole;
              for (const [j,card] of hole.entries()) {
                if (!Number.isInteger(card) || card<0 || card>51 || seen.has(card) || (known && known[j]!==card)) return done(null);
                seen.add(card);
              }
              players.push({seat,hole,folded,allIn});
            }
            done({handId:id,feeBB,feeChips,before:p.before,after:p.after,at:p.at,players});
          });
        });
      });
    }
    function commit(c,encoded,runtime) {
      return transaction(db,[...core,"learning"],"readwrite",(tx,done,guard) => {
        const commands = tx.objectStore("commands"), account = tx.objectStore("account");
        const prior = commands.get(c.commandId);
        prior.onsuccess = guard(() => {
          loadAccount(tx,guard,a => {
            if (prior.result) {
              if (prior.result.encoded !== encoded) throw Error("命令标识已用于其他操作。");
              return done(session.project(a));
            }
            function write(context) {
              const {events,record} = session.apply(a,c,context);
              // add() rejects duplicated financial events or hands and rolls back all associated writes.
              for (const e of events) tx.objectStore("events").add(e);
              if (record) {
                tx.objectStore("hands").add(record);
                if (record.autoReviewReason) tx.objectStore("learning").add({id:record.id,version:record.version});
              }
              commands.add({commandId:c.commandId,encoded,version:a.version});
              account.put(a,"active");
              done(session.project(a));
            }
            if (c.type==="revealAll" && a.lastHandId) receipt(tx,guard,a.lastHandId,write);
            else write(runtime);
          });
        });
      });
    }
    function mark(id,flag=true) {
      return transaction(db,["hands","learning"],"readwrite",(tx,done,guard) => {
        const read = tx.objectStore("hands").get(id);
        read.onsuccess = guard(() => {
          if (!read.result) throw Error("找不到已结算的牌局。");
          const learning = tx.objectStore("learning");
          if (flag) learning.put({id,version:read.result.version});
          else learning.delete(id);
          done(!!flag);
        });
      });
    }
    function mistakes() {
      return transaction(db,["hands","learning"],"readonly",(tx,done,guard) => {
        const ids = tx.objectStore("learning").getAll();
        ids.onsuccess = guard(() => {
          const sorted = ids.result.sort((a,b) => b.version-a.version);
          const result = [];
          for (const {id} of sorted) {
            const read = tx.objectStore("hands").get(id);
            read.onsuccess = guard(() => {
              if (!read.result) throw Error("学习记录缺少对应牌局。");
              result.push(read.result);
            });
          }
          done(result);
        });
      });
    }
    function read() {
      return transaction(db,["account","hands","events"],"readonly",(tx,done,guard) =>
        loadAccount(tx,guard,a => done(session.project(a))));
    }
    return {read,decide,handReveal,diagnosticSource:()=>lastSource&&{...lastSource},
      execute,history,hand:id => fetchOne("hands",id),mark,mistakes,close:() => {background?.stop();db.close();}};
  }
  function open() {
    return new Promise((resolve,reject) => {
      const request = indexedDB.open(name,version);
      let failure;
      request.onupgradeneeded = event => {
        try {migrate(request,event.oldVersion);}
        catch (error) {failure=error;request.transaction.abort();}
      };
      request.onblocked = () => {
        failure = Error("请关闭旧版本的对战页面，然后重新打开。");
        reject(failure);
      };
      request.onerror = () => reject(failure || request.error || Error("无法打开对战数据。"));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        if (failure) db.close();
        else resolve(api(db));
      };
    });
  }
  return {open};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BattleStore;
