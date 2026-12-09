const test = require("node:test");
const assert = require("node:assert/strict");
const bots = require("../battle/bots.js");
const engine = require("../battle/engine.js");
const {cards,score} = require("../web/equity.js")();

function fixture({size=9,seat=3,depth=100,foldSeats=[],raises=0,bet=2,street="preflop",board=[]}={}) {
  const players = Array.from({length:size},(_,i) => {
    const streetBet = street==="preflop" ? (i===1 ? 1 : i===2 ? bet : 0) : 0;
    const contribution = streetBet+(street==="preflop"?0:4);
    return {seat:i,startStack:depth*2,stack:depth*2-contribution,streetBet,contribution,folded:foldSeats.includes(i)};
  });
  const callAmount = Math.min(players[seat].stack,Math.max(0,bet-players[seat].streetBet));
  return {seat,button:0,actor:seat,street,board,hole:[],bb:2,sb:1,
    currentBet:bet,players,history:Array.from({length:raises},(_,i)=>({seat:4+i,street,type:"raise"})),
    pot:players.reduce((sum,p)=>sum+p.contribution,0),
    legal:{check:!callAmount,call:!!callAmount,callAmount,fold:true,canRaise:true,minRaiseTo:Math.max(2,bet*2),
      maxRaiseTo:players[seat].streetBet+players[seat].stack}};
}
const normal = {...bots.roster(6,6,7).find(p=>p?.role==="standard"),appetite:0,sizing:0};

function tally(view,profile) {
  const counts={raise:0,call:0,fold:0,check:0}, board=new Set(view.board);
  for(let a=0; a<51; a++) for(let b=a+1; b<52; b++) {
    if (board.has(a) || board.has(b)) continue;
    const {action}=bots.decide({...view,hole:[a,b]},profile,713);
    counts[action.type]++;
  }
  return counts;
}

test("all rooms persist separate role, room ability, individual traits and neutral aliases",()=>{
  const seen=new Set(), mixes=new Set();
  for (let room=1; room<=6; room++) {
    for (const size of [6,9]) {
      const roster=bots.roster(room,size,42);
      assert.deepEqual(roster,bots.roster(room,size,42));
      assert.equal(roster[0],null);
      assert.equal(roster.length,size);
      const botsOnly=roster.slice(1);
      assert.equal(new Set(botsOnly.map(p=>p.name)).size,size-1);
      assert.equal(new Set(botsOnly.map(p=>p.appetite)).size,size-1);
      assert.ok(botsOnly.every(p=>p.tendency && p.roleName && p.name!==p.roleName));
      botsOnly.forEach(p=>seen.add(p.roleName));
      if (size===9) mixes.add(botsOnly.map(p=>p.role).sort().join("/"));
    }
  }
  assert.equal(seen.size,6);
  assert.equal(mixes.size,6);
  assert.notDeepEqual(bots.roster(2,9,42),bots.roster(2,9,43));
});

test("a fixed role actually changes ranges across all six skills, positions, stack depths and action histories",()=>{
  const view=fixture();
  const signatures=new Set();
  for (let room=1; room<=6; room++) {
    const profile={...normal,ability:bots.roster(room,6,42)[1].ability};
    signatures.add(JSON.stringify(tally(view,profile)));
  }
  assert.equal(signatures.size,6);
  const early=tally(view,normal);
  assert.ok(tally(fixture({seat:0}),normal).raise > early.raise);
  assert.notDeepEqual(tally(fixture({depth:16}),normal),early);
  assert.notDeepEqual(tally(fixture({size:6}),normal),early);
  assert.ok(tally(fixture({foldSeats:[4,5,6,7,8]}),normal).raise>early.raise);
  const facing=tally(fixture({raises:1,bet:8}),normal);
  assert.ok(tally(fixture({raises:2,bet:8}),normal).fold>facing.fold);
});

test("a face-up teaching spot produces stable, interpretable style and sizing differences",()=>{
  const view=fixture({size:6,seat:0,street:"flop",board:[4,25,42],bet:0});
  const profiles = bots.roster(3,9,42).slice(1);
  const compare = role=>({...profiles.find(p=>p.role===role),appetite:0,sizing:0});
  assert.ok(tally(view,compare("maniac")).raise>tally(view,compare("careful")).raise);
  const facing={...view,legal:{...view.legal,check:false,call:true,callAmount:8},currentBet:8};
  assert.ok(tally(facing,compare("caller")).fold<tally(facing,compare("careful")).fold);
  const premium={...view,hole:[40,41]};
  const small=bots.decide(premium,{...normal,sizing:-0.08},15);
  const large=bots.decide(premium,{...normal,sizing:0.08},15);
  assert.equal(large.action.type,"raise");
  assert.ok(large.action.raiseTo>small.action.raiseTo);
});

test("short all-in target and no-reopen call both follow engine bounds",()=>{
  const view={...fixture(),hole:[48,49]};
  view.legal.minRaiseTo=view.legal.maxRaiseTo=3;
  assert.deepEqual(bots.decide(view,normal,3).action,{type:"raise",raiseTo:3});
  view.legal.canRaise=false;
  assert.deepEqual(bots.decide(view,normal,3).action,{type:"call"});
});

test("a response to our open is a three-bet, not a second opposing player",()=>{
  const view=fixture({bet:8,raises:1});
  const ownRaise={seat:view.seat,street:view.street,type:"raise"};
  const previousRaise={...view,history:[ownRaise,...view.history]};
  const a=bots.context(view),b=bots.context(previousRaise);
  assert.equal(b.raises,2);
  assert.equal(b.aggressor,a.aggressor);
  assert.deepEqual(b.pressure.map(x=>x.seat),a.pressure.map(x=>x.seat));
  assert.ok(tally(previousRaise,normal).fold>tally(view,normal).fold);
});

function cardIds(labels) {
  return labels.split(" ").map(label=>cards.indexOf(label));
}

function postflopFixture({seat,hole,board,preflop,stacks=Array(6).fill(200),street="river"}) {
  let hand=engine.startHand({stacks,button:0,sb:1,bb:2,seed:184,handId:"strategy-regression"});
  const boardIds=cardIds(board);
  const fixed=new Set(boardIds.concat(cardIds(hole)));
  const spare=Array.from({length:52},(_,i)=>i).filter(i=>!fixed.has(i));
  hand.players.forEach(p=>{ if (p.hole.length) p.hole=p.seat===seat ? cardIds(hole) : spare.splice(0,2); });
  const burns=spare.splice(0,3);
  hand.deck=spare.concat([burns[0],...boardIds.slice(0,3),burns[1],boardIds[3],burns[2],boardIds[4]].reverse());
  for (const [type,raiseTo] of preflop) hand=engine.act(hand,{type,raiseTo});
  while (hand.street!==street) hand=engine.act(hand,{type:"check"});
  assert.deepEqual(hand.board,boardIds.slice(0,{flop:3,turn:4,river:5}[street]));
  assert.ok(engine.validate(hand));
  return hand;
}

function botContinues(hand,seat) {
  assert.equal(hand.actor,seat);
  for (const role of ["standard","careful","maniac"]) {
    for (const ability of [0.1,1]) {
      for (const seed of [0,713,579989697,1883999972,3141592653,4294967295]) {
        const {action}=bots.decide(engine.view(hand,seat),{...normal,role,ability},seed);
        assert.ok(action.type==="call" || action.type==="raise",`${role}, ability=${ability}, seed=${seed}: ${action.type}`);
        assert.ok(engine.validate(engine.act(hand,action)));
      }
    }
  }
}

test("a shared royal flush recovers 43 chips by calling a 100-chip river bet",()=>{
  let hand=postflopFixture({seat:0,hole:"2c 3d",board:"Tc Jc Qc Kc Ac",
    preflop:[["fold"],["fold"],["fold"],["raise",42],["call"],["fold"]]});
  hand=engine.act(hand,{type:"raise",raiseTo:100});
  const view=engine.view(hand,0);
  assert.equal(view.pot,186);
  assert.equal(view.legal.callAmount,100);
  const called=engine.act(hand,{type:"call"});
  const folded=engine.act(hand,{type:"fold"});
  assert.deepEqual(called.result.pots[0].awards,[{seat:1,amount:143},{seat:0,amount:143}]);
  assert.equal(called.players[0].stack-folded.players[0].stack,43);
  botContinues(hand,0);
});

for (const street of ["river","flop"]) {
  test(`a locked royal flush calls a ${street} shove after a multiway check-raise`,()=>{
    let hand=postflopFixture({seat:1,hole:"Ac Kc",board:"Qc Jc Tc 3d 2h",street,
      preflop:[["raise",4],["call"],["fold"],["call"],["call"],["fold"]]});
    for (const [type,raiseTo] of [["check"],["raise",2],["call"],["call"],["raise",6],["call"],["call"],["raise",196]]) {
      hand=engine.act(hand,{type,raiseTo});
    }
    assert.equal(hand.players.filter(p=>!p.folded).length,4);
    assert.equal(engine.legalActions(hand).callAmount,190);
    assert.equal(score(hand.players[1].hole,hand.board),8*8192*8192+13);
    assert.equal(score([],hand.board)<score(hand.players[1].hole,hand.board),true);
    function settleWithFoldedOthers(action) {
      let settled=engine.act(hand,{type:action});
      while (!settled.finished) settled=engine.act(settled,{type:"fold"});
      return settled;
    }
    const called=settleWithFoldedOthers("call");
    const folded=settleWithFoldedOthers("fold");
    assert.equal(called.players[1].stack-folded.players[1].stack,232);
    botContinues(hand,1);
  });
}

test("a shared royal returns the short caller's main and side-pot shares only",()=>{
  let hand=postflopFixture({seat:0,hole:"2c 3d",board:"Tc Jc Qc Kc Ac",stacks:[70,200,200,20,200,200],
    preflop:[["raise",20],["fold"],["fold"],["call"],["fold"],["call"]]});
  hand=engine.act(hand,{type:"raise",raiseTo:100});
  const view=engine.view(hand,0);
  assert.equal(view.legal.callAmount,50);
  const called=engine.act(hand,{type:"call"});
  const folded=engine.act(hand,{type:"fold"});
  assert.deepEqual(called.result.refunds,[{seat:2,amount:50}]);
  assert.deepEqual(called.result.pots.map(p=>[p.eligible,p.amount]),[[[0,2,3],61],[[0,2],100]]);
  assert.equal(called.players[0].stack-folded.players[0].stack,20);
  botContinues(hand,0);
});

test("the same public river action distinguishes relative flushes, straights, full houses and quads",()=>{
  function raises(board,hole) {
    let hand=postflopFixture({seat:1,hole,board,
      preflop:[["raise",42],["fold"],["fold"],["call"],["call"],["fold"]]});
    hand=engine.act(hand,{type:"check"});
    hand=engine.act(hand,{type:"check"});
    hand=engine.act(hand,{type:"raise",raiseTo:100});
    const view=engine.view(hand,1);
    return Array.from({length:32},(_,i)=>bots.decide(view,normal,Math.imul(i,2654435761)>>>0).action)
      .filter(a=>a.type==="raise").length;
  }
  for (const [board,lower,higher] of [["As Ks Qs 9s 2d","3s 4d","Js 4d"],
    ["2c 3d 4s 5h Kd","Ac Td","6c Td"],["8c 8d 8s 2h 2d","3c 4c","Kc Kd"],
    ["8c 8d 8s 8h 2d","3c 4c","Ac Kd"]]) {
    assert.ok(raises(board,higher)>raises(board,lower),board);
  }
});

test("dealing and policy are invariant to hidden-card permutations and extraneous analysis draws",()=>{
  const options={stacks:Array(9).fill(200),button:0,sb:1,bb:2,seed:776,handId:"audit"};
  const hand=engine.startHand(options);
  const actor=hand.actor;
  const first=engine.view(hand,actor);
  const other=JSON.parse(JSON.stringify(hand));
  const opponents=other.players.filter((_,i)=>i!==actor);
  [opponents[0].hole,opponents[1].hole]=[opponents[1].hole,opponents[0].hole];
  const last=other.deck.length-1;
  [other.deck[last],other.deck[last-1]]=[other.deck[last-1],other.deck[last]];
  assert.notDeepEqual(other.deck,hand.deck);
  const second=engine.view(other,actor);
  assert.deepEqual(first,second);
  assert.equal(Object.hasOwn(first,"deck"),false);
  assert.ok(first.players.every((p,i)=>i===actor || !p.hole?.length));
  const profile=bots.roster(4,9,27)[actor];
  const result=bots.decide(first,profile,1234);
  for(let i=0;i<37;i++) bots.decide(first,profile,i);
  assert.deepEqual(result,bots.decide(second,profile,1234));
  assert.deepEqual(engine.startHand(options),hand);
});

test("official session passes only a seat view and independently advances subsequent hands after review",()=>{
  const session=require("../battle/session.js");
  const {createBattleAnalysis}=require("../battle/review.js");
  const analysis=createBattleAnalysis(require("../web/equity.js")().score);
  function play(reviewSamples) {
    const account=session.initial();
    let decisions=0;
    const checkingBots={...bots,decide(view,profile,rngState) {
      for (const secret of ["deck","burns","dealRng","dealRngState","seed","roster"]) assert.ok(!(secret in view));
      assert.equal(view.seat,view.actor);
      assert.deepEqual(view.players.filter(p=>p.hole).map(p=>p.seat),[view.seat]);
      decisions++;
      return bots.decide(view,profile,rngState);
    }};
    function send(type,payload) {
      const command=session.command(session.project(account),type,payload);
      command.commandId="fixed-"+account.version;
      return session.apply(account,command,{seeds:[11,443,997],at:1,bots:checkingBots});
    }
    send("enter",{roomId:1,size:9,mode:"challenge"});
    send("start");
    let record;
    while (!account.session.hand.finished) {
      const {actor}=account.session.hand;
      const result=actor===0 ? send("act",{action:{type:"fold"}}) : send("bot");
      if (result.record) record=result.record;
    }
    assert.ok(decisions>0 && record.decisions.length);
    if (reviewSamples) analysis.estimate(record.decisions[0].view,reviewSamples,176);
    send("start");
    return {hand:account.session.hand,dealRng:account.session.dealRng,botRng:account.session.botRng};
  }
  assert.deepEqual(play(0),play(79));
});
