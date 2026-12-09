const test=require("node:test"),assert=require("node:assert/strict"),S=require("../battle/session");
function setup({size=6,mode="training",grant=300,show=false}={}){
  const a=S.initial();a.wallet=a.grants=grant;
  const choose=v=>({type:show?(v.legal.call?"call":"check"):"fold"});
  const send=(type,payload={},runtime={})=>S.apply(a,S.command(S.project(a),type,payload),{...runtime,seeds:[1,2,3],
    ...(type==="bot"&&{bots:{decide:(v,p,rngState)=>({action:choose(v),rngState})}})});
  send("enter",{roomId:1,size,mode});a.session.button=size-1;send("start");
  const live=structuredClone(a);
  let outcome;
  while(!a.session.hand.finished){
    const h=a.session.hand;outcome=send(h.actor?"bot":"act",{action:choose(require("../battle/engine").view(h,h.actor))});
  }
  const {record,events}=outcome,ctx={record,settled:events.find(e=>e.type==="settled")};
  const buy=(over={})=>send("revealAll",{handId:record.id},{...ctx,...over});
  return {a,live,record,ctx,buy,send};
}
test("six configuration prices in whole chips, no silent rounding",()=>{
  assert.deepEqual(S.rooms.map(r=>S.revealPrice(r.id).feeChips),[4,9,25,60,175,400]);
  assert.deepEqual(S.rooms.map(r=>r.revealAllCostBB),[2,2.25,2.5,3,3.5,4]);
  assert.throws(()=>S.revealPrice(7));
});
for(const size of [6,9])test("only paid events expose dealt seats, immutable result, independent ledger "+size,()=>{
  const {a,buy,record,send}=setup({size}),s=a.session,h=s.hand;
  const original=structuredClone({h,record}),before=S.project(a);
  assert.ok(!before.session.hand.players[1].hole&&!record.players&&!record.shown.length);
  delete a.stats[0].revealSpend;S.check(a);
  const paid=buy().events[0];
  assert.equal(paid.id,"revealAll:"+record.id);
  assert.deepEqual(paid.players.map(p=>p.hole),h.players.map(p=>p.hole));
  assert.equal(paid.players.filter(p=>p.folded).length,size-1);
  assert.deepEqual({h,record},original);assert.equal(s.hand,null);
  assert.equal(a.wallet,before.wallet);assert.equal(s.stacks[0],195);assert.equal(a.net,-5);
  assert.deepEqual([a.stats[0].net,a.stats[0].bbNet,a.stats[0].revealSpend],[-1,-.5,4]);
  assert.equal(S.canReviewCurrentHand(S.project(a),record,false),true);S.check(a);
  assert.throws(()=>buy({paid}));assert.throws(()=>S.check({...a,net:a.net+4}));
  assert.throws(()=>buy());
  for(const spend of [-1,null,1.5,5,8,Number.MAX_SAFE_INTEGER+1]){
    const invalid=structuredClone(a);invalid.stats[0].revealSpend=spend;assert.throws(()=>S.check(invalid));
  }
  send("start");assert.equal(S.currentRecord(a,record),false);assert.throws(()=>buy());
  assert.ok(!S.project(a).session.hand.players[1].hole);
});
test("denies challenge, live hands, complete showdown, insufficient chips and wrong receipts without mutation",()=>{
  for(const opts of [{mode:"challenge"},{show:true},{grant:4}]){
    const {a,buy}=setup(opts),old=structuredClone(a);assert.throws(()=>buy());assert.deepEqual(a,old);
  }
  const {a,buy,record,ctx,live}=setup(),old=structuredClone(a);
  for(const recordPatch of [{sessionId:"x"},{id:"x"},{number:2},{mode:"challenge"},{roomId:3},{version:0}]){
    assert.throws(()=>buy({record:{...record,...recordPatch}}));
  }
  assert.throws(()=>buy({settled:null}));assert.deepEqual(a,old);
  assert.throws(()=>S.apply(live,S.command(S.project(live),"revealAll",{handId:record.id}),ctx));
});
test("after top-up replays only the original deal, after exact spend relief remains claimable",()=>{
  const {send,buy,a}=setup(),p=a.session.hand.players;
  send("topUp");assert.equal(a.session.hand,null);
  assert.deepEqual(buy().events[0].players.map(x=>x.hole),p.map(x=>x.hole));S.check(a);
  const zero=setup({grant:5});zero.buy();assert.ok(zero.a.bankruptcy);zero.send("claim");zero.send("rebuy");S.check(zero.a);
});
test("zero start stacks never count as cards to expose",()=>{
  const {record}=setup();record.startStacks=[100,0,100,0,0,0];record.shown=[{seat:2}];
  assert.equal(S.hasHidden(record),false);
});
