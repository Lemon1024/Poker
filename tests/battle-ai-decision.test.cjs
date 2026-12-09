const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../battle/engine.js"),B=require("../battle/bots.js");
const profile=B.roster(1,9,7).find(x=>x?.role==="maniac");
function terminalView(amount){
 return {seat:0,button:1,bb:2,street:"river",board:[0,5,16,27,36],hole:[10,13],currentBet:amount,pot:100+amount,
   players:[{seat:0,stack:200,streetBet:0,contribution:50},{seat:1,stack:0,streetBet:amount,contribution:50+amount}],
   history:[{seat:1,street:"river",type:"raise",amount}],legal:{fold:true,check:false,call:true,callAmount:amount,canRaise:false}};
}
function line(actions=[],stacks=Array(6).fill(200)){
 let h=E.startHand({stacks,button:0,sb:1,bb:2,seed:45,handId:"test"});
 for(const x of actions)h=E.act(h,typeof x==="number"?{type:"raise",raiseTo:x}:{type:x});
 return h;
}
const view=(h,hole=[0,21])=>({...E.view(h,h.actor),hole});
test("AI-04/05/06: controlled terminal call prices and EV",()=>{
 for(const [e,ev,type] of [[.2,-40,"fold"],[.5,50,"call"]]){
  const r=B.terminal(200,100,e);
  assert.equal(r.price,1/3);assert.equal(r.ev,ev);assert.equal(r.type,type);
 }
 for(const e of [.2,.5])for(let i=0;i<200;i++){
   const d=B.decide(terminalView(100),profile,i,{knownEquity:e});
   assert.equal(d.action.type,e===.2?"fold":"call");
   assert.equal(d.diagnostic.candidates.find(a=>a.type==="call").value,e===.2?-40:50);
 }
 const rows=[25,50,100,200].map(x=>B.terminal(100+x,x,.2));
 for(let i=1;i<rows.length;i++){assert.ok(rows[i].price>rows[i-1].price);assert.ok(rows[i].ev<rows[i-1].ev);}
});
test("AI-01/02/11: pressure cannot revive rejected raises",()=>{
 for(const actions of [[6],[6,22,"fold","fold","fold","fold"],[6,22,56,"fold","fold","fold"]]){
  const v=view(line(actions));
  for(let seed=0;seed<200;seed++){
   const {action,diagnostic:d}=B.decide(v,profile,Math.imul(seed,2654435761));
   assert.notEqual(action.type,"raise");assert.ok(d.candidates.filter(c=>c.type==="raise").every(c=>c.rejected));
  }
 }
});
test("AI-03: value stays available versus raises",()=>{
 for(const a of [[6],[6,22,"fold","fold","fold","fold"]]){
  const v=view(line(a),[48,49]);assert.equal(B.decide(v,profile,1).action.type,"raise");
 }
});
test("AI-07/08: stack cap and refunds, eligible layers and split",()=>{
 const v=view(line([200],[200,200,200,200,20,200]),[48,49]);
 const d=B.decide(v,profile,23).diagnostic;
 assert.equal(d.callCost,20);assert.equal(d.callOff,true);assert.equal(d.activeJam,false);
 assert.equal(d.eligiblePot,43);
 const players=[50,120,200].map((contribution,seat)=>({seat,contribution,folded:false}));
 const pots=B.layers({...v,players,seat:0},0);
 assert.deepEqual(pots.pots,[{amount:150,eligible:[0,1,2]}]);assert.equal(pots.total,150);
 assert.equal(E.splitAwards(150,[0,1,2],1,3)[0].amount,50);
 assert.equal(B.layers({...v,players,seat:2},0).refund,80);
});
test("AI-09: full bet followed by short shove does not reopen",()=>{
 const h=line([10,13,"fold","fold","fold","fold"],[200,200,200,200,13,200]);
 const v=view(h,[48,49]);assert.equal(v.legal.canRaise,false);
 assert.equal(B.decide(v,profile,1).diagnostic.candidates.some(c=>c.type==="raise"),false);
});
test("AI-10/13: private cards, deck and UI mode are outside the policy",()=>{
 const h=line([6]),v=E.view(h,h.actor),other=structuredClone(h);
 [other.players[3].hole[0],other.deck[0]]=[other.deck[0],other.players[3].hole[0]];
 assert.deepEqual(B.decide({...v,mode:"training"},profile,17),B.decide({...E.view(other,h.actor),mode:"challenge"},profile,17));
});
test("AI-12: real deal, all fields, finite diagnostics, deterministic and safe on budget exhaustion",()=>{
 const roles=new Set();
 for(const n of [6,9])for(let r=1;r<=6;r++)for(const p of B.roster(r,n,48).slice(1)){
  roles.add(p.role);let h=line([6],Array(n).fill(200));
  const v=E.view(h,h.actor),d=B.decide(v,p,r);
  assert.deepEqual(d,B.decide(v,p,r));assert.ok(E.validate(E.act(h,d.action)));
  JSON.stringify(d,(k,x)=>{if(typeof x==="number")assert.ok(Number.isFinite(x));return x;});
  const low=B.decide(v,p,r,{samples:0});assert.equal(low.diagnostic.fallback,"budget");assert.equal(low.action.type,"fold");
 }
 assert.equal(roles.size,6);
});
