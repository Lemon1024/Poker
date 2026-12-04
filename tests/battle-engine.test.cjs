const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../battle/engine.js');
const evaluator = require('../web/equity.js')();

function deal(stacks = Array(6).fill(200), options = {}) {
  return E.startHand({stacks, sb:1, bb:2, button:0, seed:42, handId:'test-hand', ...options});
}
const play = (hand,type,raiseTo) => E.act(hand,{type,raiseTo});
function passive(hand) {
  while (!hand.finished) hand = play(hand,E.legalActions(hand).check ? 'check' : 'call');
  return hand;
}
function chips(hand) {
  return hand.players.reduce((total,p) => total + p.stack + p.contribution,0);
}

function stackDeck(hand,holes,board) {
  const parse = names => names.split(' ').map(n => evaluator.cards.indexOf(n));
  const community = parse(board);
  hand.players.forEach((p,i) => {p.hole = parse(holes[i]);});
  const used = [...community,...hand.players.flatMap(p=>p.hole)];
  assert.ok(!used.includes(-1) && new Set(used).size===used.length);
  const deck = Array.from({length:52},(_,i)=>i).filter(i=>!used.includes(i));
  const [flop1,flop2,flop3,turn,river] = community;
  const burns = deck.splice(0,3);
  hand.deck = [...deck,river,burns[2],turn,burns[1],flop3,flop2,flop1,burns[0]];
  return hand;
}

test('6/9 handed blinds, option and street order use the original button after folds', () => {
  for (const size of [6,9]) {
    let h = deal(Array(size).fill(200));
    assert.deepEqual([h.smallBlindSeat,h.bigBlindSeat,h.actor],[1,2,3]);
    while (h.actor !== 0) h = play(h,'fold');
    h = play(h,'call');
    h = play(h,'fold');
    assert.equal(h.actor,2);
    assert.ok(E.legalActions(h).check);
    h = play(h,'check');
    assert.deepEqual([h.actor,h.street,h.board.length],[2,'flop',3]);
    assert.deepEqual([passive(h).board.length,chips(passive(h))],[5,size*200]);
  }
});

test('everyone folding closes on current street with the unmatched amount refunded', () => {
  let h = deal();
  while (!h.finished) h = play(h,'fold');
  assert.deepEqual(h.board,[]);
  assert.deepEqual(h.result.shown,[]);
  assert.equal(h.result.showdown,false);
  assert.equal(h.players[2].stack,201);
  assert.deepEqual(h.result.refunds,[{seat:2,amount:1}]);
  assert.throws(() => play(h,'check'));
});

test('complete raises and short all-ins reopen rights separately at each seat', () => {
  // Seat 3 raised from 2 to 10 (last full increment 8); seat 5 calls the first short raise.
  let h = deal([18,200,200,200,14,200]);
  h = play(h,'raise',10);
  assert.deepEqual([E.legalActions(h).minRaiseTo,E.legalActions(h).maxRaiseTo],[14,14]);
  assert.throws(() => play(h,'raise',13));
  h = play(h,'raise',14);
  h = play(h,'call');
  h = play(h,'raise',18);
  h = play(h,'call');
  h = play(h,'call');
  assert.equal(h.actor,3);
  assert.equal(E.legalActions(h).minRaiseTo,26);
  h = play(h,'call');
  assert.equal(h.actor,5);
  assert.equal(E.legalActions(h).canRaise,false);
  assert.throws(() => play(h,'raise',26));
  assert.equal(play(h,'call').street,'flop');
});

test('unlimited full raises use street targets including chips already posted', () => {
  let h = deal(Array(6).fill(1000));
  for (let i=0; i<15; i++) {
    const target = E.legalActions(h).minRaiseTo;
    const seat = h.actor;
    h = play(h,'raise',target);
    assert.equal(h.players[seat].stack,1000-target);
    assert.equal(h.history.at(-1).streetBet,target);
  }
  assert.equal(chips(h),6000);
});

test('all-in decisions finish before runout; 50/120/200 layers and independent winners', () => {
  let h = deal([200,50,120]);
  h = play(h,'raise',200);
  assert.equal(h.actor,1);
  h = play(h,'call');
  assert.equal(h.actor,2);
  assert.equal(h.board.length,0);
  assert.equal(h.finished,false);
  assert.equal(E.legalActions(h).canRaise,false);
  assert.equal(E.legalActions(h).callAmount,118);
  const folded = play(h,'fold');
  assert.ok(folded.finished);
  assert.ok(folded.result.shown.every(s => s.seat !== 2));
  h = play(h,'call');
  assert.deepEqual(h.result.pots.map(p=>p.amount),[150,140]);
  assert.deepEqual(h.result.pots.map(p=>p.eligible),[[0,1,2],[0,2]]);
  assert.deepEqual(h.result.refunds,[{seat:0,amount:80}]);
  assert.equal(h.board.length,5);
  assert.equal(chips(h),370);
});

test('odd chips go clockwise left of button and folded chips remain in the same pot', () => {
  const setup = () => stackDeck(deal([100,100,100,100],{sb:1,bb:3}),
    ['2s 3s','4h 5h','6d 7d','8s 9h'],'Tc Jc Qc Kc Ac');
  let h = setup();
  h = play(h,'call'); // seat 3
  h = play(h,'call'); // button
  h = play(h,'fold'); // one dead chip from SB
  h = play(h,'check');
  h = play(h,'check');
  h = play(h,'fold'); // seat 3 can release its hand facing a check
  h = play(h,'check');
  h = passive(h);
  assert.deepEqual(h.result.pots.map(p=>p.amount),[10]);
  assert.deepEqual(h.result.pots[0].winners,[2,0]);
  // A three-way dead small blind produces 7 chips when only BTN and BB see the flop.
  let odd = setup();
  odd = play(odd,'fold'); odd = play(odd,'call'); odd = play(odd,'fold'); odd = play(odd,'check');
  odd = passive(odd);
  assert.deepEqual(odd.result.pots[0].awards,[{seat:2,amount:4},{seat:0,amount:3}]);
});

test('three independent contested pots award different winners and refund the excess', () => {
  let h = stackDeck(deal([20,50,100,140]),['As Ac','Ks Kc','Qs Qc','Js Jc'],'2s 4d 6h 8s Tc');
  h = play(h,'allin');
  h = passive(h);
  assert.deepEqual(h.result.pots.map(p=>[p.amount,p.winners]),[[80,[0]],[90,[1]],[100,[2]]]);
  assert.deepEqual(h.players.map(p=>p.stack),[80,90,100,40]);
  assert.deepEqual(h.result.refunds,[{seat:3,amount:40}]);
  assert.deepEqual(h.result.net,[60,40,0,-100]);
});

test('short opening all-in after a check leaves a previous checker without a raise', () => {
  let h = deal([200,200,13,200],{sb:5,bb:10});
  for (let i=0; i<3; i++) h = play(h,'call');
  h = play(h,'check');
  assert.deepEqual([h.street,h.actor],['flop',1]);
  h = play(h,'check');
  h = play(h,'allin');
  assert.equal(E.legalActions(h).minRaiseTo,13);
  h = play(h,'call');
  h = play(h,'call');
  assert.equal(h.actor,1);
  assert.equal(E.legalActions(h).canRaise,false);
  assert.equal(E.legalActions(h).callAmount,3);
});

test('short BB retains nominal opening for multiple active seats; lone caller faces actual wager', () => {
  let h = deal([100,1,1,100],{bb:4,sb:2});
  assert.deepEqual([h.currentBet,E.legalActions(h).minRaiseTo],[4,8]);
  assert.equal(E.legalActions(h).callAmount,4);
  h = play(h,'fold');
  assert.equal(E.legalActions(h).callAmount,1);
  assert.equal(E.legalActions(h).canRaise,false);
  assert.ok(play(h,'call').finished);
});

test('hidden cards never enter public view, saved state resumes the identical hand', () => {
  const h = deal();
  const v = E.view(h,h.actor);
  assert.deepEqual(v.hole,h.players[h.actor].hole);
  assert.ok(!('deck' in v));
  assert.ok(!('seed' in v));
  assert.ok(v.players.every((p,i)=>i===h.actor || !p.hole?.length));
  v.hole[0]=-1; v.board.push(44); v.history[0].amount=-1;
  assert.ok(h.board.length===0 && h.history[0].amount===1 && h.players[h.actor].hole[0]>=0);
  const first = play(h,'raise',4);
  const restored = JSON.parse(JSON.stringify(first));
  assert.deepEqual(passive(restored),passive(first));
  assert.equal(h.version+1,first.version);
  assert.equal(h.players[h.actor].streetBet,0);
});

test('tutorial deals condition on exactly the supplied private hand', () => {
  for (let seed=0; seed<12; seed++) {
    const h = deal(Array(9).fill(100),{heroHole:[51,48],seed});
    assert.deepEqual(h.players[0].hole,[51,48]);
    assert.equal(new Set([...h.deck,...h.players.flatMap(p=>p.hole)]).size,52);
  }
  assert.throws(()=>deal(undefined,{heroHole:[1,1]}));
});

test('unsafe chips are rejected before play', () => {
  assert.throws(()=>deal([Number.MAX_SAFE_INTEGER,1]));
  assert.throws(()=>deal([-1,1,2]));
  assert.throws(()=>deal([1.5,200,200]));
});

test('saved hand rejects duplicate cards, invalid actor and mismatched seat balances', () => {
  const h = deal();
  assert.ok(E.validate(h));
  assert.ok(E.validate(passive(h)));
  for (const mutate of [x=>{x.deck[0]=x.players[0].hole[0];}, x=>{x.actor=11;},
    x=>{x.players[0].stack--;x.players[1].stack++;}, x=>{x.board.pop();x.burns.push(7);},
    x=>{x.history[1].amount=-1;}]) {
    const broken = structuredClone(h);
    mutate(broken);
    assert.throws(()=>E.validate(broken));
  }
});

test('2000 seeded short/deep-stack games terminate and conserve every chip and card after each action', () => {
  let state = 888;
  const draw = n => {
    state = (Math.imul(state,1664525)+1013904223)>>>0;
    return Math.floor(state/0x100000000*n);
  };
  for (let trial=0; trial<2000; trial++) {
    const size = trial%2 ? 6 : 9;
    const stacks = Array.from({length:size},()=>1+draw(draw(3) ? 15 : 1500));
    let h = deal(stacks,{button:draw(size),seed:state,bb:4,sb:2});
    while (!h.finished) {
      E.validate(h);
      const legal = E.legalActions(h);
      const actions = [{type:'fold'},{type:legal.check ? 'check' : 'call'}];
      if (legal.canRaise) actions.push({type:'raise',raiseTo:legal.minRaiseTo+draw(1+legal.maxRaiseTo-legal.minRaiseTo)});
      h = E.act(h,actions[draw(actions.length)]);
      assert.ok(h.version<500);
    }
    E.validate(h);
    assert.equal(h.result.net.reduce((total,value)=>total+value,0),0);
  }
});
