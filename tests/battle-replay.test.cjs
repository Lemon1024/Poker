"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine.js"),Replay=require("../battle/replay.js");

function make(seed,stacks=[100,100,100,100],choose=(_,legal)=>({type:legal.call?"call":"check"})){
  let hand=E.startHand({stacks,seed,button:0,sb:1,bb:2,handId:"fixture-"+seed});
  const expected=hand.history.map((a,i)=>({before:stacks[a.seat],call:null,pot:i===0?a.amount:hand.history[0].amount+a.amount}));
  while(!hand.finished){
    const legal=E.legalActions(hand),actor=hand.players[hand.actor];
    const pot=hand.players.reduce((n,p)=>n+p.contribution,0);
    const next=E.act(hand,choose(hand,legal));
    expected.push({before:actor.stack,call:legal.callAmount,pot:pot+next.history.at(-1).amount});
    hand=next;
  }
  const {id,button,board,history,result}=hand;
  const {pots,refunds,shown,showdown}=result;
  return {
    record:{id,button,board,history,pots,refunds,shown,showdown,size:stacks.length,startStacks:stacks,
      bb:2,hole:hand.players[0].hole,net:result.net[0],
      stack:hand.players[0].stack},
    expected,final:hand.players.map(p=>p.stack)
  };
}
function verify({record,expected,final}){
  const snapshot=structuredClone(record),replay=Replay.project(record);
  const all=replay.streets.flatMap(s=>s.actions);
  assert.equal(all.length,record.history.length);
  all.forEach((a,i)=>{
    const raw=record.history[i],exp=expected[i];
    assert.equal(a.seat,raw.seat);
    assert.equal(a.type,raw.type);
    assert.equal(a.street,raw.street);
    assert.equal(a.invested,raw.amount);
    assert.equal(a.raiseTo,raw.raiseTo??null);
    assert.equal(a.callCost,exp.call);
    assert.equal(a.pot,exp.pot);
    assert.equal(a.remaining,exp.before-raw.amount);
  });
  const boardCounts={preflop:0,flop:3,turn:4,river:5};
  for(const s of replay.streets)assert.deepEqual(s.board,record.board.slice(0,boardCounts[s.street]));
  assert.deepEqual(replay.settlement.pots,record.pots);
  assert.deepEqual(replay.settlement.refunds,record.refunds);
  assert.deepEqual(replay.settlement.stacks,final);
  assert.equal(replay.settlement.net,record.net);
  for(const seat of replay.seats){
    const known=seat.seat===0?record.hole:record.shown.find(x=>x.seat===seat.seat)?.hole??null;
    assert.deepEqual(seat.hole,known);
  }
  assert.deepEqual(record,snapshot);
  assert.equal(replay.bb,2);
  assert.equal(Replay.format(11,replay.bb,true),"5.5 BB");
  assert.equal(Replay.format(-11,replay.bb,false),"−11 筹码");
  return replay;
}
test("逐街对照真实事件，覆盖胜、负和平分",()=>{
  const needed=new Set(["win","loss","split"]);
  for(let seed=1;seed<800&&needed.size;seed++){
    const fixture=make(seed),{pots,net}=fixture.record;
    const label=pots.some(p=>p.awards.length>1)?"split":net>0?"win":"loss";
    if(!needed.has(label))continue;
    const replay=verify(fixture);
    assert.deepEqual(replay.streets.map(s=>s.street),["preflop","flop","turn","river"]);
    needed.delete(label);
  }
  assert.deepEqual([...needed],[]);
});
test("不同栈深全下保留主池、边池和未跟注退款",()=>{
  const stacks=[30,70,100,200];
  const fixture=make(71,stacks,(_,legal)=>legal.canRaise?{type:"raise",raiseTo:legal.maxRaiseTo}:{type:legal.call?"call":"check"});
  const replay=verify(fixture);
  assert.ok(replay.settlement.pots.length>=3);
  assert.ok(replay.settlement.refunds.some(x=>x.amount>0));
  assert.equal(replay.streets.at(-1).street,"river");
});
test("未摊牌弃牌结束，未知底牌和未发街道不显示",()=>{
  const fixture=make(14,[100,100,100,100],()=>({type:"fold"}));
  fixture.record.reveal={players:[{seat:1,hole:["As","Ah"]}]};
  fixture.record.players=[{hole:["Ks","Kh"]}];
  const replay=verify(fixture);
  assert.equal(replay.streets.length,1);
  assert.deepEqual(replay.seats.slice(1).map(x=>x.hole),[null,null,null]);
});
test("旧版缺少开局余额和原盲注时仍展示事件，未知值和 BB 不做推测",()=>{
  const {record}=make(731,[100,100,100,100],()=>({type:"fold"}));
  delete record.bb;delete record.startStacks;delete record.hole;
  const replay=Replay.project(record);
  assert.equal(replay.bb,null);
  assert.equal(replay.streets[0].actions[2].callCost,null);
  assert.equal(replay.streets[0].actions[2].remaining,null);
  assert.equal(replay.settlement.stacks,null);
  assert.equal(Replay.format(12,null,true),"12 筹码");
  assert.equal(Replay.format(null,2,true),"—");
});
