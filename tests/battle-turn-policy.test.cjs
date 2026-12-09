const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine"),{fixture}=require("../tools/calibrate-humanization.cjs");
const bot=require("../battle/strategy-evaluator")(require("../battle/value-release"));
const profile={role:"lag",ability:1,appetite:0,sizing:0};
const cards=s=>s.split(" ").map(x=>"23456789TJQKA".indexOf(x[0])*4+"cdhs".indexOf(x[1]));
function spot(board,hole,{n=2,depth=100,fold=.79,line="turn-barrel",samples=64}={}){
  const v=E.view(fixture(6,depth,n,"turn",false,18),0);
  v.board=cards(board);v.hole=v.players[0].hole=cards(hole);
  if(line!=="turn-barrel"){
    v.history=v.history.filter(a=>a.street!=="flop"&&a.street!=="turn");
    if(line==="probe"){
      v.history.find(a=>a.type==="raise").seat=2;
      v.history.find(a=>a.type==="call").seat=0;
      v.button=2;
    }
    for(const seat of line==="probe"?[0,2]:[2,0])v.history.push({seat,street:"flop",type:"check",amount:0});
    if(line!=="probe")v.history.push({seat:2,street:"turn",type:"check",amount:0});
    for(const p of v.players)if(!p.folded){p.stack+=4;p.contribution-=4;v.pot-=4;}
    v.legal.maxRaiseTo+=4;
  }
  v.reads=v.players.map(()=>({foldTurn:{mean:fold,samples}}));
  return bot.decide(v,profile,1);
}
test("A/K turns support profitable second barrels, delayed bets and positional probes",()=>{
  for(const card of ["As","Ks"])for(const line of ["turn-barrel","delayed-cbet","probe"]){
    const d=spot("6h 7h 2c "+card,"8h 9h",{line});
    assert.equal(d.basis.line,line);
    assert.equal(d.basis.strategyClass,"semi-bluff");
    assert.equal(d.action.type,"raise");
    assert.ok(d.diagnostic.selectedEV>d.diagnostic.passive);
  }
});
test("turn stops on a flush, four connected cards, pairs, missed draws, low SPR or sticky fields",()=>{
  for(const [board,hole,opt] of [
    ["6h 7h 2c Kh","8d 9d"],["6h 7s 8c 9d","Qc Jc"],["6h 7h 2c 2s","Qc Jc"],
    ["6h 7h 2c 3s","Qc Jc"],["6h 7h 2c As","8h 9h",{fold:.06}],
    ["6h 7h 2c As","8h 9h",{depth:18}],["6h 7h 2c As","8h 9h",{n:4}],
    ["6h 7h 2c 3s","Qc Jc",{line:"probe",samples:1}]
  ]){
    const d=spot(board,hole,opt);
    assert.equal(d.diagnostic.version,"v22");
    assert.equal(d.action.type,"check",board+JSON.stringify(opt));
  }
});
test("turn value survives stack changes and low-sample reads are shrunk",()=>{
  for(const depth of [18,40,100,160]){
    const d=spot("6h 7h Kc As","Ks Kd",{depth,fold:.2});
    assert.equal(d.action.type,"raise");assert.equal(d.basis.strategyClass,"value");
  }
  const one=fold=>spot("6h 7h 2c As","8h 9h",{samples:1,fold}).diagnostic.candidates;
  assert.deepEqual(one(0),one(1));
});
