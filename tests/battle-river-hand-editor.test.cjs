const assert=require("node:assert/strict"),test=require("node:test"),R=require("../battle/river.js");
const v={seat:0,actor:0,button:1,bb:2,street:"river",board:[0,1,2,3,4],hole:[51,41],history:[],
  players:[0,1].map(seat=>({seat,stack:100,streetBet:0,contribution:10}))};
const hash=view=>R.link(view).split("#")[1];
test("actor-only link imports either side and omits private state",()=>{
  for(const i of [0,1]){
    const view={...v,actor:i,seat:i};
    const q=hash(view),s=R.parse(q);
    assert.equal(s.actor,i?"ip":"oop");assert.deepEqual(s.hand,["As","Qd"]);
    assert.equal(q,hash({...view,deck:[1,2],rng:123,burns:[3],players:v.players.map(p=>({...p,hole:[11,12]}))}));
    assert.deepEqual([...new URLSearchParams(q).keys()],["study","board","pot","stack","bb","oop","ip","actor","hand"]);
  }
});
test("legacy links and invalid or ambiguous actor hands",()=>{
  const legacy=hash(v).split("&actor=")[0];
  assert.equal(R.parse(legacy).actor,undefined);
  for(const bad of ["&actor=ip","&hand=As,Qd","&actor=other&hand=As,Qd","&actor=oop&hand=As,As",
    "&actor=ip&hand=As,2c","&actor=ip&hand=As,AX","&actor=oop&hand=As,Qd&actor=ip","&actor=ip&hand=As,Qd,Ts"])
    assert.throws(()=>R.parse(legacy+bad));
  for(const hole of [undefined,[51,51],[51,0],[1,56],[]])assert.equal(R.link({...v,hole}),null);
});
