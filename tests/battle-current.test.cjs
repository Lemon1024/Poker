const test=require("node:test"),assert=require("node:assert/strict");
const {canReviewCurrentHand}=require("../battle/session.js");
test("review requires an idle, settled current training hand and matching record",()=>{
 const s={mode:"training",id:"s",number:2,hand:{finished:true,id:"s:h:2"}};
 const r={mode:"training",id:"s:h:2",sessionId:"s",number:2};
 const a={session:s,lastHandId:r.id};
 assert.equal(canReviewCurrentHand(a,r,false),true);
 for(const other of [null,{...s,mode:"challenge"},{...s,id:"x"},{...s,hand:null},{...s,hand:{...s.hand,finished:false}},{...s,number:3}])
   assert.equal(canReviewCurrentHand({...a,session:other},r,false),false);
 for(const row of [null,{...r,id:"other"},{...r,mode:"challenge"},{...r,number:1},{...r,sessionId:null}])
   assert.equal(canReviewCurrentHand(a,row,false),false);
 for(const locked of [true,undefined])assert.equal(canReviewCurrentHand(a,r,locked),false);
});
