const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine"),B=require("../battle/bots"),{fixture}=require("../tools/calibrate-humanization.cjs");
const profile={role:"standard",ability:1,sizing:0,appetite:0};
test("premium defense and small-pair exposure across all buy-ins",()=>{
  for(const depth of [18,40,100,160]){
    let h=E.startHand({button:0,stacks:Array(6).fill(2*depth),seed:42,sb:1,bb:2,handId:"quality"});
    h=E.act(h,{type:"raise",raiseTo:2*depth});
    const v=E.view(h,h.actor);
    for(const [hole,expected] of [[[48,49],"call"],[[44,45],"call"],[[0,1],"fold"]]){
      const d=B.decide({...v,hole},profile,1972);
      assert.equal(d.action.type,expected,depth+"/"+hole);assert.ok(!d.diagnostic.fallback);
    }
  }
});
test("a monster draw needs a profitable paid branch against stations and crowds",()=>{
  for(const n of [2,3,4]){
    const v=E.view(fixture(6,100,n,"flop",false,114),0);
    v.reads=v.players.map(()=>({wtsd:{samples:64,mean:.8},foldFlop:{samples:64,mean:.12}}));
    const d=B.decide(v,profile,1972);
    assert.equal(d.basis.strategyClass,"semi-bluff",String(n));
    const r=d.diagnostic.candidates.find(x=>x.raiseTo===d.action.raiseTo);
    assert.ok(r.callEV>0&&r.raiseEV>0&&r.edge>0&&!r.jam);
    assert.equal(r.line,"cbet");
    const late=E.view(fixture(6,100,n,"turn",false,114),0);
    assert.notEqual(B.decide({...late,reads:v.reads},profile,1972).basis.strategyClass,"semi-bluff");
  }
});
test("distinct skill translates into positional selection and measured public reads",()=>{
  const a=[];
  for(let level=1;level<=6;level++){
    const p={...profile,ability:B.roster(level,6,193)[1].ability};
    const v=E.view(fixture(6,40,2,"flop",false,7),0);
    v.reads=v.players.map(()=>({foldFlop:{samples:80,mean:.91}}));
    a.push(B.decide(v,p,1972).diagnostic.pressure[0].foldShift);
    const strong=E.view(fixture(6,40,2,"flop",true,7),0);
    assert.equal(B.decide(strong,p,1972).action.type,"raise");
  }
  assert.ok(a.every((x,i)=>!i||x>a[i-1]));
});
test("AA vs KK with a real short shove never passes the opponent's hand to the policy",()=>{
  let h;
  for(let seed=1;seed<=5000;seed++){
    h=E.startHand({button:1,stacks:[200,36],sb:1,bb:2,seed,handId:"AA-KK",heroHole:[48,49]});
    if(h.players[1].hole.every(x=>(x>>2)===11))break;
  }
  assert.ok(h.players[1].hole.every(x=>(x>>2)===11));
  h=E.act(h,{type:"allin"});
  const v=E.view(h,0);assert.equal(v.players[1].hole,undefined);
  const d=B.decide(v,profile,47);assert.equal(d.action.type,"call");
  h=E.act(h,d.action);assert.ok(h.finished&&E.validate(h));
  assert.equal(h.result.pots[0].amount,72);
});
