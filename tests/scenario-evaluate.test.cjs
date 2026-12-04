const test = require('node:test');
const assert = require('node:assert/strict');
const evaluate = require('../tools/scenario-evaluate.cjs');
const {cards} = require('../web/equity.js')();
const close = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-9,actual+' vs '+expected);
const hand = (a,b,weight=1)=>({cards:[a,b],weight});
const game = {board:['Ts','Js','Qs'],potBB:5,stackBB:10,
  game:{oop_range:[hand('As','Ks'),hand('2h','3d')],ip_range:[hand('8s','9s')]}};
const policy = ()=>new Float64Array((53+52*52)*6);
test('one flop decision: IP cannot see which straight flush wins', ()=>{
  const p = policy();
  p[0]=p[1]=1; // Both OOP hands jam. IP always folds.
  const r = evaluate(game,p);
  close(r.rootEvBB[0],5);
  close(r.infos[2].reach,1);
  // Against air the board itself makes a royal flush in two ordered
  // runouts, so IP ties there rather than winning every deal.
  const call=2.5-25/(2*45*44);
  close(r.infos[2].ev[1],call);
  close(r.bestResponseBB[1],call); // a clairvoyant caller gets nearly 7.5
  close(r.bestResponseBB[0],5);
  close(r.exploitabilityBB,call/2);
  close(r.infos[3].reach,0);
  assert.deepEqual(r.infos[3].ev,[null,null]);
});
test('two streets of checks retain future betting, even when the flop is already decided', ()=>{
  const p = policy();
  for(let i=0;i<p.length;i+=6) {
    if(i>=53*6) p[i+3]=1; // IP always bets river after a check
    p[i+4]=1; // royal calls
    p[i+5]=0; // air folds
  }
  const r = evaluate(game,p);
  close(r.infos[0].ev[0],15);
  close(r.infos[1].ev[0],0);
  close(r.infos[3].ev[0],-2.5);
  close(r.rootEvBB[0],7.5);
  close(r.rootEvBB[1],-2.5);
  close(r.bestResponseBB[0],10); // check the royal, jam air against folds
  close(r.bestResponseBB[1],2.5); // check, except bet out air on the royal board
  close(r.exploitabilityBB,3.75);
});
test('turn reaches use root deal weights, blockers, both checks and exactly 45 live cards', ()=>{
  const p=policy();
  p[0]=.25; p[1]=.5; p[3]=.5;
  const r=evaluate({...game,game:{...game.game,oop_range:[hand('As','Ks',.5),hand('2h','3d')]}},p);
  const base=card=>(1+cards.indexOf(card))*6;
  close(r.infos[base('As')+3].reach,2/3*.5*.5/45);
  close(r.infos[base('As')+3].ev[0],5-2.5/44); // Ks splits
  close(r.infos[base('2h')+3].ev[0],0);
  close(r.infos[base('2c')+3].ev[0],5*(2/3*.5)/(1/3*.75+2/3*.5));
  close(cards.reduce((sum,c)=>sum+(r.infos[base(c)+3]?.reach||0),0),(1/3*.75+2/3*.5)*.5);
});
test('multistreet BR rejects invalid policies and third players',()=>{
  const p=policy();
  p[0]=1.1;
  assert.throws(()=>evaluate(game,p));
  assert.throws(()=>evaluate({...game,playersEligibleForPot:3},policy()));
});
