const test=require("node:test");
const assert=require("node:assert/strict");
const poker=require("../battle/engine.js");
const river=require("../battle/river.js");

function headsUp() {
  let h=poker.startHand({stacks:[300,150,200,240,200,200],button:0,sb:1,bb:2,seed:26,handId:"study"});
  // Button and small blind continue, big blind folds to the button's open. The two dead blind chips stay.
  for (const type of ["fold","fold","fold","raise","call","fold"])
    h=poker.act(h,type==="raise"?{type,raiseTo:6}:{type});
  while(h.street!=="river") h=poker.act(h,{type:"check"});
  return h;
}
const snapshot=h=>poker.view(h,h.actor);
const imported=v=>river.parse(new URL(river.link(v),"file:///poker/battle/index.html").hash);

test("public two-player river root is reconstructed after a bet using actual positions, dead chips and effective stack",()=>{
  const h=headsUp();
  assert.equal(h.actor,1);
  const {actor,hand,...root}=imported(snapshot(h));
  const codes=v=>v.hole.map(id=>"23456789TJQKA"[id>>2]+"cdhs"[id%4]);
  assert.equal(actor,"oop");assert.deepEqual(hand,codes(snapshot(h)));
  assert.deepEqual(root,{board:h.board.map(id=>"23456789TJQKA"[id>>2]+"cdhs"[id%4]),pot:14,stack:144,bb:2,oop:2,ip:1});
  const next=poker.act(h,{type:"raise",raiseTo:7});
  assert.deepEqual(imported(snapshot(next)),{...root,actor:"ip",hand:codes(snapshot(next))});
  const v=snapshot(next);
  const url=river.link(v);
  v.id="do-not-publish";v.players[1].hole=[49,50];
  assert.equal(river.link(v),url);
  assert.deepEqual([...new URLSearchParams(url.split("#")[1]).keys()],["study","board","pot","stack","bb","oop","ip","actor","hand"]);
});

test("unsupported river decisions do not open the restricted model",()=>{
  const v=snapshot(headsUp());
  function rejected(change) {
    const copy=structuredClone(v);change(copy);assert.equal(river.link(copy),null);
  }
  rejected(v=>v.street="turn");
  rejected(v=>v.players[2].folded=false);
  rejected(v=>v.players[0].stack=0);
  rejected(v=>v.players[0].contribution++);
  rejected(v=>v.players[2].contribution=10);
  rejected(v=>v.players[2].contribution=1); // odd-chip tie differs from exact half.
  rejected(v=>v.history.push({street:"river",seat:3,type:"fold"}));
  rejected(v=>v.history.push({street:"river",seat:0,type:"raise",raiseTo:300}));
  rejected(v=>v.history.push(...[2,5,14].map((n,i)=>({street:"river",seat:i%2,type:"raise",raiseTo:n}))));
  rejected(v=>v.finished=true);
});

test("normal solver URLs remain independent, malformed battle input is rejected",()=>{
  assert.equal(river.parse(""),null);
  assert.equal(river.parse("#gto-board"),null);
  const hash=river.link(snapshot(headsUp())).split("#")[1];
  for (const [field,value] of [["board","Ac,Ac,2c,3c,4c"],["pot","1e4"],["ip","2"],["stack","9007199254740991"]]) {
    const query=new URLSearchParams(hash);
    query.set(field,value);
    assert.throws(()=>river.parse("#"+query));
  }
});
