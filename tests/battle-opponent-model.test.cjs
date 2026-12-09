const test=require('node:test'),assert=require('node:assert/strict');
const O=require('../battle/opponent-model'),S=require('../battle/session'),E=require('../battle/engine'),B=require('../battle/bots');
const actors=[null,{name:'A'},{name:'B'},{name:'C'},{name:'D'},{name:'E'}];
const a=(seat,type,street='preflop')=>({seat,type,street});
const record={button:0,board:[1,2,3],history:[a(1,'sb'),a(2,'bb'),a(3,'fold'),a(4,'fold'),a(5,'fold'),a(0,'raise'),
  a(1,'fold'),a(2,'call'),a(2,'check','flop'),a(0,'raise','flop'),a(2,'fold','flop')],shown:[]};
test('opportunities, smoothing, identity isolation, bounded and damaged state',()=>{
  let m=O.update(null,'s',actors,record);
  const once=O.read(m,'s',actors)[2].foldFlop;
  assert.ok(once.mean<.6 && once.mean>.4);assert.equal(once.confidence,'low');
  assert.equal(m.seats[1].stats.foldSteal.numerator,1);
  assert.equal(m.seats[2].stats.checkRaise.denominator,1);
  for(let i=0;i<42;i++)m=O.update(m,'s',actors,record);
  const r=O.read(m,'s',actors);
  assert.ok(r[2].foldFlop.mean>.8);assert.equal(r[2].foldFlop.confidence,'high');
  assert.equal(O.read(m,'x',actors)[2].foldFlop.samples,0);
  assert.equal(O.read(m,'s',[null,...actors.slice(1).reverse()])[2].foldFlop.samples,0);
  m.seats[2].stats.foldFlop.numerator=1e8;
  assert.equal(O.read(m,'s',actors)[2].foldFlop.samples,0);
  assert.equal(O.read({schema:3},'s',actors)[2].foldFlop.samples,0);
});
test('old session restores and updates exactly at settlement, challenge projection excludes reads',()=>{
  const state=S.initial();
  const send=(type,payload)=>S.apply(state,S.command(S.project(state),type,payload),{seeds:[1,2,3],
    bots:{...B,decide:(v,p,rngState)=>({action:{type:'fold'},rngState})}});
  send('enter',{roomId:1,size:6,mode:'challenge'});send('start');delete state.session.opponents;
  while(!state.session.hand.finished) state.session.hand.actor?send('bot'):send('act',{action:{type:'fold'}});
  assert.equal(state.session.opponents.hands,1);send('start');
  assert.equal(state.session.opponents.hands,1);assert.equal(S.project(state).session.opponents,undefined);
  assert.doesNotMatch(JSON.stringify(state.session.opponents),/hole|deck|burn|seed/);
  state.session.opponents={schema:1,seats:'bad'};S.check(state);
  assert.doesNotThrow(()=>send('bot'));
});
test('CO K6s opens selectively against tight blinds, never against frequent re-raises or stations',()=>{
  let h=E.startHand({stacks:Array(6).fill(200),button:1,sb:1,bb:2,seed:1,heroHole:[44,16],handId:'co'});
  for(let i=0;i<2;i++)h=E.act(h,{type:'fold'});
  const v=E.view(h,0);
  const play=(fold,three,ability=1)=>B.decide({...v,reads:v.players.map(()=>({
    foldSteal:{mean:fold,samples:60},threeBet:{mean:three,samples:60}
  }))},{role:'standard',ability,appetite:0,sizing:0},1972);
  assert.equal(play(.94,.01).action.type,'raise');
  assert.equal(play(.94,.01).basis.strategyClass,'steal');
  assert.equal(play(.94,.01,.1).action.type,'fold');
  assert.equal(play(.1,.05).action.type,'fold');
  assert.equal(play(.72,.28).action.type,'fold');
});