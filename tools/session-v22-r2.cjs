// Exercise the actual staged Node session, including its closure-bound selector.
const assert=require("node:assert/strict");
const select=require("../battle/route-r2"),E=require("../battle/engine");
const file=require.resolve("../.work/ai-v22-r2/battle/session");
const output=[];
for(const key of ["","stable","v21","v22","v22r2","unknown"]){
  process.env.POKER_AI_QUALITY=key;delete require.cache[file];
  const S=require(file),expected=select(key);
  for(const size of [6,9]){
    let bots=0,river=0,hands=0;
    for(let i=0;i<12;i++){
      const a=S.initial(),apply=(type,payload)=>S.apply(a,S.command(a,type,payload),{seeds:[111+i,1023+i,59+i],at:1000000+i});
      apply("enter",{roomId:1,size,mode:"training"});
      apply("start");
      const s=a.session;
      while(!s.hand.finished){
        const h=s.hand,j=h.actor,v=E.view(h,j);
        if(!j){apply("act",{action:{type:v.legal.check?"check":v.legal.call?"call":"fold"}});continue;}
        const pub=S.botView(s,v);
        assert.equal(!!pub.reads[j].riverR2,key==="v22r2");
        const d=expected.bots.decide(pub,s.roster[j],s.botRng),next=E.act(h,d.action);
        const {record}=apply("bot");bots++;if(v.street==="river")river++;
        assert.equal(s.botRng,d.rngState);assert.deepEqual(s.hand.history,next.history);
        if(!s.hand.finished)assert.deepEqual(s.botBases.at(-1).basis,d.basis);
        else if(record.shown.some(x=>x.seat===j))assert.deepEqual(record.botBases.at(-1).basis,d.basis);
        else assert(!record.botBases?.some(x=>x.index===h.history.length));
      }
      assert(E.validate(s.hand));assert.equal(!!s.opponents.seats[0].riverR2,key==="v22r2");
      hands++;
    }
    output.push({key,size,bots,river,hands,version:expected.version,reason:expected.reason});
  }
}
console.log(JSON.stringify(output));
