const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../battle/bots.js'),P=require('../battle/bluff-policy.js');
const cards=s=>s.split(' ').map(x=>'23456789TJQKA'.indexOf(x[0])*4+'cdhs'.indexOf(x[1]));
function spot(board='Kh 7h 2c 3s Ad',hole='Qc 9d',count=1) {
  board=cards(board);
  const street=['flop','turn','river'][board.length-3],players=Array.from({length:count+1},(_,seat)=>({seat,stack:180,streetBet:0,contribution:20,folded:false}));
  const history=[];
  for(const s of ['preflop','flop','turn','river']){
    if(s!=='preflop')history.push({street:s,seat:1,type:'check',amount:0});
    if(s===street)break;
    history.push({street:s,seat:0,type:'raise',amount:6},{street:s,seat:1,type:'call',amount:6});
  }
  return {board,hole:cards(hole),bb:2,seat:0,actor:0,button:0,street,currentBet:0,players,history,
    pot:20*players.length,legal:{canRaise:true,check:true,fold:true,call:false,callAmount:0,minRaiseTo:2,maxRaiseTo:180}};
}
const profile={role:'standard',ability:1,appetite:0,sizing:0};
test('air can fire a third barrel, combo draw can semi-bluff and value remains available',()=>{
  for(const [v,kind] of [[spot(),'pure-bluff'],[spot('6h 7h Kc','8h 9h'),'semi-bluff'],[spot('6h 7h Kc','Ks Kd'),'value']]){
    const d=B.decide(v,profile,1972);
    assert.equal(d.action.type,'raise',JSON.stringify(d.diagnostic.candidates));
    assert.equal(d.basis.strategyClass,kind);
    const chosen=d.diagnostic.candidates.find(a=>a.raiseTo===d.action.raiseTo);
    assert.ok(chosen.value>0&&!chosen.rejected);
    assert.ok(Math.abs(chosen.fold+chosen.call+chosen.reraise-1)<1e-8);
    if(kind==='pure-bluff')assert.equal(d.basis.line,'triple-barrel');
  }
});
test('stop on dangerous runs, missed-draw blockers, strong aggression, crowds and budget failure',()=>{
  const pressure=spot();pressure.history.splice(-1,0,{street:'river',type:'raise',seat:1,amount:30});
  for(const v of [pressure,spot('6h 7h 8c 2d 9d','Qd 3c'),spot('Kh 7h 2c 3s Ad','Qh 9h'),spot(undefined,undefined,3)]){
    const d=B.decide(v,{...profile,role:'maniac'},1972);
    assert.notEqual(d.action.type,'raise');
  }
  assert.equal(B.decide(spot(),profile,1972,{samples:1}).basis.budgetFallback,true);
});
test('line classification depends on who checked back and who led',()=>{
  const v=spot('Kh 7h 2c As');
  assert.equal(P.line(B.context(v)),'turn-barrel');
  v.history=v.history.filter(a=>a.street!=='flop');
  v.history.push(...[1,0].map(seat=>({street:'flop',type:'check',seat})));
  assert.equal(P.line(B.context(v)),'delayed-cbet');
  v.history[0].seat=1;
  assert.equal(P.line(B.context(v)),'probe');
  v.history.push({street:'turn',seat:0,type:'check'},{street:'turn',seat:1,type:'raise',amount:6});
  assert.equal(P.line(B.context(v)),'check-raise');
});
test('role mixing uses one RNG step, with bounded cache and a positive edge',()=>{
  const freq={};
  for(const role of ['standard','caller','tag','lag','maniac','careful']){
    let n=0;
    for(let i=0;i<80;i++){
      const d=B.decide(spot(),{...profile,role},Math.imul(i,2654435761),{cacheSize:1});
      if(d.action.type==='raise')n++;
      assert.ok(!d.diagnostic.fallback);
    }
    freq[role]=n;
  }
  assert.ok(freq.caller<freq.lag&&freq.careful<freq.maniac&&freq.standard>0&&freq.tag>0,JSON.stringify(freq));
});

test('a clearly established station stops even a low ability barrel, a single fold does not',()=>{
  const v=spot();
  for(const ability of [.1,1]){
    const choose=(mean,samples)=>B.decide({...v,reads:[null,{foldRiver:{mean,samples},wtsd:{mean:1-mean,samples}}]},
      {...profile,role:'maniac',ability},1972);
    assert.equal(choose(.12,64).action.type,'check');
    assert.equal(choose(.9,64).action.type,'raise');
    assert.deepEqual(choose(.9,1).action,choose(.12,1).action);
  }
});
test('opponent raises, excessive size and negative EV cannot be revived by style',()=>{
  const v=spot();
  v.legal.minRaiseTo=65;
  const d=B.decide(v,{...profile,role:'maniac'},1972);
  assert.equal(d.action.type,'check');
  assert.ok(d.diagnostic.candidates.filter(x=>x.type==='raise').every(x=>x.rejected));
  const read=[null,{foldRiver:{mean:.25,samples:64},checkRaise:{mean:.72,samples:64}}];
  const low=B.decide({...spot(),reads:read},profile,1972);
  assert.ok(low.diagnostic.candidates.some(x=>x.value<0&&x.rejected));
  assert.equal(low.action.type,'check');
});
