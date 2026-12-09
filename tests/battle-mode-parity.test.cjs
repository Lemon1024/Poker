const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine"),B=require("../battle/bots"),S=require("../battle/session"),O=require("../battle/opponent-model");
function setup(mode,size){
  const a=S.initial();
  const send=(type,payload)=>S.apply(a,S.command(S.project(a),type,payload),{seeds:[107,209,47]});
  send("enter",{roomId:1,size,mode});send("start");return {a,send};
}
test("same seats, RNG, solver metadata and public evidence in both modes",()=>{
  for(const n of [6,9]){
    const [training,challenge]=["training","challenge"].map(mode=>setup(mode,n));
    const t=training.a.session,c=challenge.a.session;
    assert.deepEqual(t.roster,c.roster);
    const projected=S.project(challenge.a).session;
    assert.doesNotMatch(JSON.stringify(projected),/ability|role|tendency|appetite|diagnostic|opponents|botBases|reads/);
    assert.ok(S.project(training.a).session.roster[1].role);
    t.riverStudy=c.riverStudy={id:"study",hash:"invalid"};
    let h=c.hand;
    while(!h.finished){
      const v=E.view(h,h.actor);
      const [x,y]=[t,c].map(s=>S.botView(s,v));
      assert.deepEqual(x,y);
      const p=c.roster[h.actor]||c.roster[1];
      const a=B.decide(x,p,47),b=B.decide(y,p,47);
      assert.deepEqual(a.action,b.action);assert.equal(a.rngState,b.rngState);
      h=E.act(h,{type:v.legal.check?"check":"call"});
    }
    let result;
    while(!c.hand.finished)result=c.hand.actor?challenge.send("bot"):challenge.send("act",{action:{type:"fold"}});
    const rec=result.record;
    assert.ok(rec);assert.equal(rec.botBases,undefined);
    assert.doesNotMatch(JSON.stringify(rec),/ability|tendency|diagnostic|opponents|reads|deck|burns/);
    assert.ok(rec.decisions.every(d=>d.view.players.slice(1).every(p=>!p.hole)));
    for(const row of rec.shown)assert.ok(!c.hand.players[row.seat].folded);
  }
});
test("count only actual opportunities, including limp then face open, no steal after limp or 3bet after cold 3bet",()=>{
  const roster=B.roster(4,6,31);
  const a=(seat,type,street="preflop")=>({seat,type,street});
  const record={handId:"h1",button:0,board:[1,2,3],shown:[],history:[
    a(1,"sb"),a(2,"bb"),a(3,"call"),a(4,"fold"),a(5,"raise"),a(0,"fold"),a(1,"call"),a(2,"fold"),a(3,"call"),
    a(1,"check","flop"),a(3,"check","flop"),a(5,"raise","flop"),a(1,"raise","flop"),a(3,"fold","flop"),a(5,"fold","flop")]};
  const state=O.update(null,"x",roster,record),s=state.seats.map(x=>x.stats);
  assert.equal(s[3].threeBet.denominator,1);assert.equal(s[5].threeBet.denominator,0);
  assert.equal(s[1].foldSteal.denominator,0);assert.equal(s[2].wtsd.denominator,0);
  assert.equal(s[3].wtsd.denominator,1);assert.equal(s[1].checkRaise.numerator,1);
  assert.equal(s[3].foldFlop.denominator,0);assert.equal(s[1].foldFlop.denominator,1);
  assert.deepEqual(O.update(state,"x",roster,record),state);
  const cold=O.update(null,"y",roster,{...record,board:[],history:[a(1,"sb"),a(2,"bb"),a(3,"raise"),a(4,"raise"),a(5,"fold")]});
  assert.equal(cold.seats[4].stats.threeBet.numerator,1);
  assert.equal(cold.seats[5].stats.threeBet.denominator,0);
});
test("a covered all-in is not a three-bet opportunity if no opponent can respond",()=>{
  let h=E.startHand({stacks:[100,36],sb:1,bb:2,button:1,handId:"facing",seed:43});
  h=E.act(E.act(h,{type:"allin"}),{type:"call"});
  const m=O.update(null,"same",[null,{name:"A"}],{handId:h.id,startStacks:[100,36],bb:2,button:1,
    history:h.history,shown:h.result.shown.map(({seat})=>({seat})),board:h.board});
  assert.equal(m.seats[0].stats.threeBet.denominator,0);
  assert.equal(m.seats[0].stats.wtsd.denominator,1);
  assert.equal(m.seats[0].stats.wtsd.numerator,1);
});
