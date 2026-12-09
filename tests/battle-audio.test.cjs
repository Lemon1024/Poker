const test=require("node:test"),assert=require("node:assert/strict"),A=require("../battle/audio");
const session={id:"s",mode:"training",roster:[null,{role:"松凶型",name:"甲"},{role:"紧凶型",name:"乙"}]};
const context=(version,actions,record=null,table=session)=>({type:"bot",before:{version:version-1,session:table},after:{version,session:table},
  record,sequence:{version,key:"h"+version,steps:actions.map(([kind,seat=1])=>({kind,actions:[{seat,handId:"h",actionType:kind}]}))}});
function create(){
  let time=0;const sounds=[],lines=[],store={};
  const api=A.create({host:{localStorage:{getItem:k=>store[k],setItem:(k,v)=>store[k]=v}},now:()=>time,caption:x=>lines.push(x),onSound:x=>sounds.push(x)});
  api.unlock();return {sounds,lines,api,store,tick:()=>time+=2600};
}
test("public action mapping, order, deduplication and no commit on stale versions",()=>{
  const {api,sounds}=create(),kinds=["deal","sb","bb","check","fold","call","bet","raise","all-in","collect","refund","showdown","award"];
  const c=context(2,kinds.map(k=>[k]));const play=api.committed(c);
  play();play();api.committed(c)?.();api.committed(context(1,[["fold"]]))?.();
  assert.deepEqual(sounds,kinds);
  assert.equal(api.committed({...c,after:{...c.after,version:9}}),null);
  api.committed({...context(3,[]),type:"revealAll",sequence:null})();assert.equal(sounds.at(-1),"revealAll");
});
test("six distinct profiles, spacing, per-hand cap, priority, preferences and cancellation",()=>{
  assert.equal(new Set(Object.values(A.roles).map(r=>r.pitch)).size,6);
  const {api,lines,sounds,store,tick}=create();api.configure({frequency:"often",master:.35});
  api.committed(context(1,[["check"],["all-in"]]))();assert.match(lines[0],/全下/);
  api.committed(context(2,[["call"]]))();assert.equal(lines.length,1);
  for(const [i,k] of ["check","fold","raise"].entries()){tick();api.committed(context(i+3,[[k]]))()}
  assert.equal(lines.length,3);assert.equal(JSON.parse(store[A.key]).master,.35);
  const n=sounds.length;api.configure({enabled:false});assert.equal(api.committed(context(6,[["check"]])),null);assert.equal(sounds.length,n);
  api.stop();api.destroy();
});
test("challenge and hidden cards never classify intent, only public showdown permits caught line",()=>{
  const r={showdown:true,shown:[],board:[0,5,10,27,33],history:[{type:"raise",seat:1,street:"river"},{type:"call",seat:0,street:"river"}],
    pots:[{awards:[{seat:0}]}]};
  Object.defineProperty(r,"botBases",{get(){throw Error("hidden basis")}});
  assert.notEqual(A.outcome(r,"training")?.kind,"caught");
  r.shown=[{seat:1,hole:[40,46]},{seat:0,hole:[49,50]}];
  assert.equal(A.outcome(r,"training").kind,"caught");
  assert.equal(A.outcome(r,"challenge").kind,"lose");
  assert.equal(A.outcome({...r,pots:[{awards:[{seat:0},{seat:1}]}]},"training").kind,"split");
  const steal={showdown:false,history:["sb","bb","raise","fold","fold"].map((type,i)=>({type,street:"preflop",seat:[0,2,1,0,2][i]})),pots:[{awards:[{seat:1}]}]};
  assert.equal(A.outcome(steal,"training").kind,"steal");
  assert.equal(A.outcome({...steal,history:steal.history.slice(0,4)},"training").kind,"win");
  const {api,lines}=create();api.committed(context(1,[["award",0]],r,{...session,mode:"challenge"}))();
  assert.doesNotMatch(lines.join(""),/诈唬|松凶|pure-bluff|value/);
});
test("gesture resumes suspended audio, local zh only, hide cancels and invalidates pending steps",()=>{
  let resumed=0,closed=0,cancelled=0,voice=[],time=0;
  const host={document:{hidden:false},AudioContext:class {
    state="suspended";resume(){resumed++} close(){closed++}
  },SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
    speechSynthesis:{getVoices:()=>[{lang:"zh-CN",localService:false},{lang:"en-US",localService:true},
      {lang:"zh-CN",localService:true,voiceURI:"installed"}],speak:u=>voice.push(u),cancel:()=>cancelled++}};
  const lines=[],api=A.create({host,now:()=>time,caption:t=>lines.push(t)});
  assert.equal(resumed,0);api.unlock();assert.equal(resumed,1);
  const c=context(1,[["all-in"],["collect"]]);
  const before=JSON.stringify(c);
  const play=api.committed(c);play(0);play(0);assert.equal(voice.length,1);
  assert.equal(voice[0].voice.voiceURI,"installed");assert.equal(voice[0].pitch,A.roles.松凶型.pitch);
  assert.equal(JSON.stringify(c),before);
  host.document.hidden=true;api.stop();assert.equal(cancelled,1);assert.equal(closed,1);
  host.document.hidden=false;api.unlock();play(0);assert.equal(lines.length,1);
  time=3500;delete host.speechSynthesis;
  api.committed(context(2,[["award",1]],{pots:[{awards:[{seat:1}]}],history:[]}))();
  assert.equal(lines.length,2);assert.equal(voice.length,1);
});
test("challenge never reads role or diagnostics, repeated commands and RNG are independent",()=>{
  const profile={name:"甲",get role(){throw Error("private")}};
  const {api,lines}=create();
  const table={...session,mode:"challenge",roster:[null,profile],get botRng(){throw Error("bot RNG")},get dealRng(){throw Error("deal RNG")}};
  api.committed(context(1,[["all-in"]],null,table))();
  assert.deepEqual(lines,["甲 · 全下。"]);
});
