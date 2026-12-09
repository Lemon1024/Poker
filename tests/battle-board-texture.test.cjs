const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../battle/board-texture.js'),B=require('../battle/bots.js'),E=require('../battle/engine.js');
const cards=s=>s.split(' ').map(x=>'23456789TJQKA'.indexOf(x[0])*4+'cdhs'.indexOf(x[1]));
const analyze=(board,hole,n=1)=>T.analyze(cards(board),cards(hole),n);
test('combo outs are unique, discounted for field and pairing, river has no future outs',()=>{
  const t=analyze('6h 7h Kc','8h 9h');
  assert.equal(t.draw.kind,'combo'); assert.equal(t.draw.outs,15);
  assert.ok(t.draw.cleanOuts<15);
  assert.ok(analyze('6h 7h Kc Kd','8h 9h',3).draw.cleanOuts<t.draw.cleanOuts);
  assert.equal(analyze('6h 7h Kc Kd 2s','8h 9h').draw.outs,0);
  assert.equal(analyze('2c 3d 9h','Ac 5s').draw.kind,'gutshot');
  assert.equal(analyze('6h 7d Kc','8c 9h').draw.kind,'open-ended');
  assert.ok(analyze('6h 7d Kc','Ac Jc').draw.backdoorFlush);
});
test('nut flush blocker vs missed flush blocker, high scare and four-straight',()=>{
  assert.ok(analyze('6h Th 2c 3h Kd','Ah 8s').blockers.strong);
  assert.ok(analyze('6h Th 2c 3s Kd','Ah 8s').blockers.folds);
  assert.ok(analyze('6h Th 2c 3s Kd','Ac 8s').scare);
  assert.ok(analyze('6h 7d 8c Kd 9h','Ac 2s').danger);
});
test('public context includes fixed position, prior aggressors, budget and actual eligible pool',()=>{
  let h=E.startHand({stacks:Array(6).fill(200),button:0,bb:2,sb:1,seed:72,handId:'spot'});
  for(const type of ['fold','fold','fold','raise','fold','call','check'])
    h=E.act(h,{type,raiseTo:6});
  const v=E.view(h,h.actor),p=B.roster(6,6,9)[1],d=B.decide(v,p,1).diagnostic;
  assert.equal(d.positionName,'BTN');assert.equal(d.aggressors.preflop,0);
  assert.equal(d.opponents,1);assert.equal(d.eligiblePot,v.pot);
  assert.equal(d.budget,96);assert.equal(d.texture.source,'heuristic');
  assert.deepEqual(B.decide(v,p,1),B.decide({...v,deck:[50],burns:[3]},p,1));
});
