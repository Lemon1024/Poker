const test=require("node:test"),assert=require("node:assert/strict");
const game=require("./release-storage-v24.cjs");
const Ledger=require("../web/full-ledger");

for (const mode of ["training","challenge"]) test("private runtime never enters "+mode+" JSON",()=>{
  const {data,send,settle}=game(mode,9);
  const portable=Ledger.pack(data,"test-token");
  const raw=JSON.stringify(portable);
  assert.doesNotMatch(raw,/dealRng|botRng|deck|burns|botBases|roleName/);
  assert(!portable.account.session.hand.players[1].hole);
  assert.throws(()=>Ledger.unpack(portable,null));
  assert.deepEqual(Ledger.unpack(portable,data.account.session),data);
  const altered=structuredClone(data.account.session);altered.stacks[0]++;
  assert.throws(()=>Ledger.unpack(portable,altered));
  settle();
  assert.doesNotMatch(JSON.stringify(Ledger.pack(data,"test-token")),/dealRng|botRng|deck|burns/);
  send("leave");
  assert.deepEqual(Ledger.unpack(Ledger.pack(data),null),data);
});

test("ledger binds command revisions, paid receipts, stats and learning",()=>{
  const {data,send,settle}=game();
  settle();
  const hand=data.hands[0];
  data.learning.push({id:hand.id,version:hand.version});
  send("revealAll",{handId:hand.id});send("leave");
  const exported=Ledger.pack(data);
  assert.equal(exported.events.find(e=>e.type==="revealAll").players.length,6);
  assert.equal(exported.hands[0].shown.length,0);
  assert.deepEqual(Ledger.unpack(exported),data);
  for(const change of [
    d=>d.events.pop(), d=>d.events[2].handId="bad",d=>d.commands[0].version++,
    d=>d.events.find(e=>e.type==="revealAll").feeChips++,
    d=>d.events.find(e=>e.type==="revealAll").players[1].hole=[1,1],
    d=>d.learning[0].version++,d=>d.account.wallet++,d=>d.account.grants++,
    d=>d.account.stats[0].hands++,d=>d.account.lastHandId="bad",
    d=>d.hands[0].mode="challenge",d=>d.hands[0].deck=[1],d=>d.events.push({...d.events[0]}),
    d=>d.hands[0].history[0].hole=[1,2],d=>d.events[1].hole=[7,8],
    d=>d.commands[1].encoded=JSON.stringify({...JSON.parse(d.commands[1].encoded),hole:[7,8]}),
    d=>d.account.stats[0].revealSpend=0,d=>d.hands[0].decisions.push({view:{players:[{}, {hole:[1,3]}]}})
  ]){
    const altered=structuredClone(exported);change(altered);
    assert.throws(()=>Ledger.unpack(altered),String(change));
  }
});

test("wallet forks require a choice and private opponent counts must be valid",async()=>{
  const F=require("../web/full-backup"),a=F.empty(),b=F.empty();
  for(const d of [a,b]){
    const g=game();g.settle();
    const bad=structuredClone(g.data);
    bad.account.session.opponents.seats[0].stats.vpip.numerator=10000;
    assert.throws(()=>Ledger.pack(bad,"local"));
    g.send("leave");d.battle=g.data;
  }
  assert.deepEqual(F.plan(a,b,"merge").blocked,["battle"]);
  for(const [choice,expected] of [["local",a],["incoming",b]]){
    const p=F.plan(a,b,"merge",{battle:choice});
    assert.deepEqual(p.data.battle,expected.battle);
    await F.validate(p.data);
  }
});

test("an all-in intent is normalized to the recorded raise and still round-trips",()=>{
  const {data,send}=game("training",6);
  while(data.account.session.hand.actor!==0&&!data.account.session.hand.finished)send("bot");
  assert.equal(data.account.session.hand.actor,0);
  send("act",{action:{type:"allin"}});
  while(!data.account.session.hand.finished)send("bot");
  send("leave");
  assert.deepEqual(Ledger.unpack(Ledger.pack(data)),data);
});
