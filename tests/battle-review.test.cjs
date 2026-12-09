const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const createPokerEngine = require("../web/equity.js");
const {createBattleAnalysis,BattleReview} = require("../battle/review.js");
const engine = require("../battle/engine.js");
const ranges = require("../preflop/ranges.js");
const poker = createPokerEngine();
const analysis = createBattleAnalysis(poker.score);
const ids = text => text.split(" ").map(c => poker.cards.indexOf(c));
function view(hole,board,contributions) {
  return {seat:0,hole:ids(hole),board:ids(board),legal:{callAmount:0},pot:contributions.reduce((a,b)=>a+b),
    players:contributions.map(contribution=>({contribution,folded:false}))};
}
test("three-way board tie counts fractional shares and excludes inaccessible side pots",()=>{
  const v=view("2c 3c","As Ks Qs Js Ts",[50,120,200]);
  assert.deepEqual(analysis.contestedPots(v),[{amount:150,eligible:[0,1,2]}]);
  const sampled=analysis.estimate(v,200,5);
  assert.ok(Math.abs(sampled.share-1/3)<1e-12);
});
test("independent winners of projected main and side pot and unmatched refund",()=>{
  const v=view("Kh Kc","2s 4s 7h 9d Jc",[120,50,200]);
  const fixed={1:[{hand:ids("Ad Ah"),weight:1}],2:[{hand:ids("Qh Qc"),weight:1}]};
  const sampled=analysis.estimate(v,220,35,fixed);
  assert.equal(sampled.eligiblePot,290);
  assert.ok(Math.abs(sampled.share-140/290)<1e-12);
  v.players[1].folded=true;
  assert.equal(analysis.estimate(v,50,35,fixed).share,1);
});
test("weighted colliding ranges sample the product distribution conditional on compatibility",()=>{
  const v=view("Kh Kc","2s 4s 7h 9d Jc",[100,100,100]);
  // Of the product weights, only (QQ, 55)=2 lets KK win. (AA, Ax)=3 is impossible.
  const ranges={1:[{hand:ids("Ac Ah"),weight:3},{hand:ids("Qs Qc"),weight:1}],
    2:[{hand:ids("Ac Ad"),weight:1},{hand:ids("5s 5c"),weight:2}]};
  const result=analysis.estimate(v,14000,22,ranges);
  assert.ok(Math.abs(result.share-2/9)<0.018,String(result.share));
  assert.deepEqual(result,analysis.estimate(v,14000,22,ranges));
});
test("stale Worker messages after a new hand, cancellation or changed selection cannot publish",()=>{
  const workers=[];
  class Worker {constructor(){workers.push(this);} postMessage(data){this.request=data;} terminate(){} }
  const ctx={Worker,createPokerEngine,Blob,URL};
  vm.runInNewContext(fs.readFileSync(require.resolve("../battle/review.js"),"utf8")+";this.runner=BattleReview.runner();",ctx);
  const out=[];const run=id=>ctx.runner.start(id,0,{},d=>out.push(d.id));
  run("hand-1");run("hand-2");workers[0].onmessage({data:workers[0].request});
  workers[1].onmessage({data:{...workers[1].request,index:1}});
  assert.deepEqual(out,[]);workers[1].onmessage({data:workers[1].request});
  run("hand-3");ctx.runner.cancel();workers[2].onmessage({data:workers[2].request});
  assert.deepEqual(out,["hand-2"]);
  assert.match(BattleReview.explain({view:view("Kh Kc","2s 4s 7h",[2,2]),action:{type:"check"}}).facts,/免费过牌/);
});
test("the key decision accounts for new chips risked by a raise and preserves marked review spots",()=>{
  const decisions=[{view:{legal:{callAmount:2}},action:{type:"call"}},
    {view:{seat:0,players:[{streetBet:0}],legal:{callAmount:0}},action:{type:"raise",raiseTo:198}}];
  assert.equal(BattleReview.keyDecision({decisions}),1);
  assert.equal(BattleReview.keyDecision({decisions,autoReviewIndex:0}),0);
});
test("review focus separates the price of folding from chips actually invested",()=>{
  const previous = view("Kh Kc","2s 4s 7h",[20,80]);
  previous.players[0].streetBet = 20;
  previous.legal.callAmount = 60;
  const decision = {view:previous,action:{type:"fold"}};
  const [focus] = BattleReview.focus({id:"one",decisions:[decision]});
  assert.equal(focus.index,0);
  assert.equal(focus.actualInvested,0);
  assert.equal(focus.facedCallAmount,60);
  assert.match(focus.focus,/面对.*下注/);
  assert.match(focus.reason,/不足以判定/);
  const second = {view:{...previous,legal:{check:true,callAmount:0}},action:{type:"fold"}};
  const [rule] = BattleReview.focus({id:"one",decisions:[decision,second]});
  assert.equal(rule.index,1);
  assert.equal(rule.basis,"规则事实");
  assert.deepEqual(BattleReview.focus({decisions:[]}),[]);
});
test("settlement uses recorded awards separately from refunds and player net",()=>{
  const pots = [{amount:150,awards:[{seat:1,amount:150}]},{amount:140,awards:[{seat:0,amount:140}]}];
  const record = {net:-20,pots,refunds:[{seat:0,amount:80}],showdown:true};
  const result = BattleReview.settlement(record,i=>["星河","青竹"][i]);
  assert.equal(result.outcome,"青竹、星河多人获池");
  assert.equal(result.net,-20);
  assert.equal(result.pots[0].amount,150);
  assert.equal(result.pots[1].amount,140);
  assert.equal(result.refunds[0].amount,80);
  assert.equal(BattleReview.settlement({net:0,pots:[{awards:[{seat:0,amount:1},{seat:2,amount:1}]} ]},i=>["星河","青竹","远帆"][i]).outcome,"星河、远帆平分底池");
  assert.equal(BattleReview.settlement({net:1,pots:[{awards:[{seat:0,amount:3}]}],showdown:false}).outcome,"你获池 · 其余玩家弃牌");
});
test("preflop review grades the raise action and reports its actual and reference amounts separately",()=>{
  const hand = engine.startHand({stacks:Array(6).fill(200),button:3,sb:1,bb:2,seed:29,handId:"lesson",heroHole:ids("2c 7d")});
  assert.equal(hand.actor,0);
  const spot = engine.view(hand,0);
  const assess = (decisionView,raiseTo) => BattleReview.focus({id:hand.id,decisions:[{view:decisionView,action:{type:"raise",raiseTo}}]},ranges)[0];
  assert.equal(assess(spot,5).basis,"教学范围");
  assert.match(assess(spot,5).reason,/UTG · 主动开池/);
  const alternativeSize = assess(spot,6);
  assert.equal(alternativeSize.basis,"教学范围");
  assert.match(alternativeSize.focus,/加注动作.*不建议/);
  assert.match(alternativeSize.reason,/教学参考加到 5.*实际加到 6/);
  spot.players[4].startStack = 199;
  assert.equal(assess(spot,5).basis,"启发式回看");
});

test("preflop review matches the preceding open size before assessing the chosen action",()=>{
  let opening = engine.startHand({stacks:Array(6).fill(200),button:4,sb:1,bb:2,seed:29,handId:"defense",heroHole:ids("2c 7d")});
  for (let seat=1;seat<=3;seat++) {
    assert.equal(opening.actor,seat);
    opening = engine.act(opening,{type:"fold"});
  }
  assert.equal(opening.actor,4);
  const assess = raiseTo => {
    const hand = engine.act(engine.act(opening,{type:"raise",raiseTo}),{type:"fold"});
    assert.equal(hand.actor,0);
    const view = engine.view(hand,0);
    return BattleReview.focus({id:hand.id,decisions:[{view,action:{type:"call"}}]})[0];
  };
  assert.equal(assess(5).basis,"教学范围");
  const review = assess(6);
  assert.equal(review.basis,"启发式回看");
  assert.match(review.reason,/前序下注尺度/);
});
