const assert = require('node:assert/strict');
const test = require('node:test');
const engine = require('../battle/engine.js');

function actionView({street='flop', currentBet=20, streetBet=5, stack=195, pot=100,
  minRaiseTo=35, maxRaiseTo=200, canRaise=true, callAmount=15, history=[]}={}) {
  return {street,currentBet,pot,bb:2,seat:0,actor:0,players:[{streetBet,stack}],history,
    legal:{minRaiseTo,maxRaiseTo,canRaise,callAmount,call:callAmount>0}};
}

test('postflop half pot produces raiseTo 78 and an actual payment of 73', () => {
  const panel = require('../battle/action-panel.js');
  const view = actionView();
  assert.deepEqual(panel.presets(view).map(p=>[p.label,p.target]),[["1/3 池",58],["1/2 池",78],["满池",135]]);
  assert.deepEqual(panel.presets(actionView({minRaiseTo:80,maxRaiseTo:110})).map(p=>[p.target,p.allIn]),[[80,false],[110,true]]);
  const half = panel.presets(view).find(p => p.label === '1/2 池');
  assert.equal(half.target,78);
  assert.deepEqual(panel.amount(view,'78'),{target:78,additional:73,remaining:122,error:''});
});

test('precision amount accepts safe integers only and keeps the prior commitment separate', () => {
  const panel = require('../battle/action-panel.js');
  const view = actionView({streetBet:20,stack:180});
  assert.deepEqual(panel.amount(view,'200'),{target:200,additional:180,remaining:0,error:''});
  for (const raw of ['', '-18', '180.5', '1e2', '201', '34', '9007199254740992']) {
    assert.ok(panel.amount(view,raw).error,raw);
  }
});

test('minimum and maximum capping deduplicate presets and preserve raise rights', () => {
  const panel = require('../battle/action-panel.js');
  const short = actionView({minRaiseTo:32,maxRaiseTo:32,stack:27});
  assert.deepEqual(panel.presets(short),[{label:'1/3 池',target:32,allIn:true}]);
  assert.deepEqual(panel.presets(actionView({canRaise:false})),[]);
  assert.ok(panel.amount(actionView({canRaise:false}),'200').error);
  const open = actionView({street:'preflop',currentBet:2,streetBet:0,stack:100,pot:3,
    minRaiseTo:4,maxRaiseTo:100,callAmount:2});
  assert.deepEqual(panel.presets(open).map(p => p.target),[4,5,6,8]);
  assert.deepEqual(panel.presets(open,'preflop').map(p => p.target),[4,5,6,8]);
  const raised = actionView({street:'preflop',minRaiseTo:30,history:[{street:'preflop',type:'raise'}]});
  assert.deepEqual(panel.presets(raised,'preflop').map(p => p.target),[30,50,60,80]);
});

test('large-pot presets clamp before conversion and preserve exact half-up rounding', () => {
  const panel = require('../battle/action-panel.js');
  const max = Number.MAX_SAFE_INTEGER;
  const view = actionView({pot:max-2,currentBet:1,streetBet:0,stack:max,
    minRaiseTo:2,maxRaiseTo:max,callAmount:1});
  assert.deepEqual(panel.presets(view).map(p=>p.target),[
    1+Number((BigInt(max)-1n+1n)/3n),
    1+Number((BigInt(max)-1n+1n)/2n),
    max
  ]);
});

test('one accepted all-in call can run out three streets, refund, and distribute two pools', () => {
  const motion = require('../battle/motion.js');
  let hand = engine.startHand({stacks:[200,50,120],button:0,sb:1,bb:2,seed:1,handId:'test'});
  hand = engine.act(hand,{type:'raise',raiseTo:200});
  hand = engine.act(hand,{type:'call'});
  const finished = engine.act(hand,{type:'call'});
  const before = {version:3,session:{id:'session',hand:engine.view(hand,0)}};
  const after = {version:4,session:{id:'session',hand:engine.view(finished,0)}};
  const record = {id:'test',sessionId:'session',board:finished.board,history:finished.history,...finished.result};
  const sequence = motion.derive({type:'bot',before,after,record});
  assert.deepEqual(sequence.steps.map(s=>s.kind),['all-in','refund','collect','flop','turn','river','showdown','award','award']);
  assert.equal(sequence.steps[0].action.label,'全下跟注');
  assert.equal(sequence.steps[0].transfers[0].amount,118);
  assert.equal(sequence.steps[0].nextFrame.stacks[2],0);
  assert.deepEqual(sequence.steps[1].transfers,[{kind:'chip',from:'bet:0',to:'stack:0',amount:80}]);
  assert.equal(sequence.steps[2].nextFrame.collectedPot,290);
  assert.deepEqual(sequence.steps.slice(3,6).map(s=>s.nextFrame.board.length),[3,4,5]);
  assert.deepEqual(sequence.steps.slice(7).map(s=>s.transfers.reduce((sum,t)=>sum+t.amount,0)),[150,140]);
  assert.deepEqual(sequence.steps.at(-1).nextFrame.stacks,finished.players.map(p=>p.stack));
  assert.equal(sequence.steps.at(-1).nextFrame.totalPot,0);
  assert.equal(motion.derive({type:'bot',before,after:{...after,version:5},record}),null);
  assert.equal(motion.derive({type:'bot',before,after,record:null}),null);
});

test('a normal final preflop action moves the old street bets before revealing the flop', () => {
  const motion = require('../battle/motion.js');
  let hand = engine.startHand({stacks:[200,200,200],button:0,sb:1,bb:2,seed:2,handId:'open'});
  hand = engine.act(hand,{type:'call'});
  hand = engine.act(hand,{type:'call'});
  const next = engine.act(hand,{type:'check'});
  const before = {version:4,session:{id:'session',hand:engine.view(hand,0)}};
  const after = {version:5,session:{id:'session',hand:engine.view(next,0)}};
  const sequence = motion.derive({type:'bot',before,after});
  assert.deepEqual(sequence.steps.map(s=>s.kind),['check','collect','flop']);
  const check=sequence.steps.shift();
  assert.deepEqual(check.transfers,[]);
  assert.equal(check.action.label,'过牌');
  assert.equal(check.action.actionIndex,hand.history.length);
  assert.equal(check.action.seat,hand.actor);
  assert.equal(check.action.street,'preflop');
  assert.equal(check.action.source,'bot');
  assert.deepEqual(sequence.steps[0].transfers.map(t=>t.amount),[2,2,2]);
  assert.deepEqual(sequence.steps[0].nextFrame.streetBets,[0,0,0]);
  assert.equal(sequence.steps[1].nextFrame.board.length,3);
});

test('committed actions preserve payer, paid vs target, blinds and fold before settlement',()=>{
  const motion=require('../battle/motion.js');
  let h=engine.startHand({stacks:[200,200],button:0,sb:1,bb:2,seed:1,handId:'f'});
  function state(hand){return {version:hand?hand.version+1:0,session:{id:'s',hand:hand&&engine.view(hand,0)}};}
  const start=motion.derive({type:'start',before:state(null),after:state(h)});
  assert.deepEqual(start.steps[1].actions.map(a=>a.source+':'+a.actionType),['blind:sb','blind:bb']);
  function play(action){
    const old=h; h=engine.act(h,action);
    return motion.derive({type:old.actor?'bot':'act',before:state(old),after:state(h),record:{id:'f',sessionId:'s',...h.result}}).steps;
  }
  const raise=play({type:'raise',raiseTo:8})[0].action;
  assert.deepEqual([raise.label,raise.amount,raise.target,raise.isHero],['加注',7,8,true]);
  assert.equal(play({type:'call'})[0].action.label,'跟注');
  assert.equal(play({type:'raise',raiseTo:10})[0].action.label,'下注');
  assert.equal(play({type:'allin'})[0].action.actionType,'all-in');
  const end=play({type:'fold'});
  assert.deepEqual(end.map(s=>s.kind),['fold','refund','collect','award']);
  assert.equal(end[0].action.label,'弃牌');
  assert.equal(end[0].action.actionIndex,h.history.length-1);
  assert.deepEqual(end[0].transfers,[{kind:'card',from:'card:1',to:'discard'}]);
  assert.equal(end[0].nextFrame.folded[1],true);
  assert.equal(end[1].action.label,'未跟注筹码退回');
});

test('a slow WebView gets a frame before a committed action can expire and cancellation invalidates pending frames',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  let next=1;
  const frames=new Map(),timers=new Map(),shown=[];
  const window={matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),
    requestAnimationFrame(fn){frames.set(next,fn);return next++;},
    cancelAnimationFrame(id){frames.delete(id);}};
  const box={window,document:{hidden:false},Element:{prototype:{animate(){}}},
    setTimeout(fn,ms){timers.set(next,{fn,ms});return next++;},clearTimeout(id){timers.delete(id);}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../battle/motion.js'),'utf8')+'\nthis.api=BattleMotion;',box);
  const player=box.api.create({root:{},onChange(){},onFeedback(actions){if(actions.length)shown.push(actions[0].actionType);}});
  const step=kind=>({kind,frame:{},transfers:[],actions:[{actionType:kind}]});
  assert.ok(player.play({version:1,steps:[step('check'),step('fold')]}));
  assert.deepEqual(shown,['check']);
  assert.equal(timers.size,0,'a delayed first paint must not consume the visible duration');
  assert.equal(frames.size,1);
  const frame=[...frames.values()][0];frames.clear();frame();
  const timer=[...timers.values()][0];assert.equal(timer.ms,540);
  timers.clear();timer.fn();
  assert.deepEqual(shown,['check','fold']);
  assert.equal(frames.size,1);
  const stale=[...frames.values()][0];
  player.cancel();assert.equal(frames.size,0);stale();assert.equal(timers.size,0);
  assert.equal(player.active,false);
  player.destroy();
});
