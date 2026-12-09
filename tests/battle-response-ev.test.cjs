const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../battle/response-model"),E=require("../battle/engine");
function spot(stacks){
  const players=stacks.map((stack,seat)=>({seat,stack,streetBet:0,contribution:10,folded:false}));
  return {players,seat:0,actor:0,bb:2,button:1,currentBet:0,street:"river",pot:10*stacks.length,history:[],
    legal:{canRaise:true,minRaiseTo:2,maxRaiseTo:stacks[0]}};
}
const run=(stacks,probability,share,target=20)=>R.evaluate(spot(stacks),target,{trace:true,
  probability,equity:pots=>({share:typeof share==="function"?share(pots):share,error:0})});
test("all folds win only existing pot, all-in customer gets a refund, prior payment is sunk",()=>{
  const fold=run([100,70,40],()=>[1,0,0],0);
  assert.equal(fold.raiseEV,30);assert.equal(fold.branches[0].refund,20);
  const short=run([100,5],()=>[0,1,0],.5);
  assert.equal(short.raiseEV,10);assert.equal(short.branches[0].refund,15);
  const v=spot([98,94]);Object.assign(v,{currentBet:6,pot:28,history:[{seat:1,type:"raise",street:"river",raiseTo:6}]});
  for(const [i,k] of [2,6].entries()){v.players[i].streetBet=k;v.players[i].contribution+=k;}
  const r=R.evaluate(v,20,{probability:()=>[0,1,0],equity:()=>({share:.5,error:0})});
  assert.equal(r.risk,18);assert.equal(r.raiseEV,12);
});
test("multiple unequal calls, three side layers, no extra decisions for locked seat",()=>{
  let count=0;
  const r=run([200,0,8,15,70],()=>{count++;return [0,1,0];},pots=>{
    assert.deepEqual(pots.map(p=>[p.amount,p.eligible]),[[50,[0,1,2,3,4]],[32,[0,2,3,4]],[21,[0,3,4]],[10,[0,4]]]);
    return 10/113;
  });
  assert.equal(count,3);assert.equal(r.fold,0);assert.equal(r.raiseEV,-10);
});
test("short shove does not reopen, full raise permits response; hero optimizes fold vs call",()=>{
  const short=run([200,25],()=>[0,0,1],1);
  assert.equal(short.branches[0].canRaise,false);assert.equal(short.raiseEV,45);
  const full=run([200,100],()=>[0,0,1],1);
  assert.equal(full.branches[0].canRaise,true);assert.equal(full.raiseEV,60);
  const weak=run([200,100],()=>[0,0,1],0);
  assert.equal(weak.raiseEV,-20);assert.equal(weak.branches[0].callEV,-40);
});
test("odd chips use clockwise split and shared boards preserve exact decision EV",()=>{
  const v=spot([100,100,0]);v.players[2].folded=true;v.players[2].contribution=1;v.pot=21;
  const ev=R.evaluate(v,5,{probability:()=>[0,1,0],equity:pots=>({share:E.splitAwards(pots[0].amount,[0,1],1,3)[0].amount/31,error:0})});
  assert.equal(ev.raiseEV,11);
});test("81 real river continuations agree with engine awards at the exact decision point",()=>{
  const score=require("../web/equity")().score;
  for(let seed=1;seed<=81;seed++){
    let h=E.startHand({button:seed%5,stacks:[100,38,13,55,24],sb:1,bb:2,seed,handId:"exact"});
    while(h.street!=="river")h=E.act(h,{type:E.legalActions(h).check?"check":"call"});
    const v=E.view(h,h.actor),hero=h.actor,start=h.players[hero].stack;
    const ranks=h.players.map(p=>score(p.hole,h.board));
    const choices=Array.from({length:4},(_,i)=>Math.floor((seed-1)/3**i)%3);
    let ix=0;
    const target=Math.min(12,v.legal.maxRaiseTo);
    const r=R.evaluate(v,target,{trace:true,probability:()=>{const n=choices[ix++];return [0,1,2].map(k=>Number(k===n));},
      equity:pots=>{
        let won=0,total=0;
        for(const p of pots){
          const best=Math.max(...p.eligible.map(s=>ranks[s]));
          const winners=p.eligible.filter(s=>ranks[s]===best);
          won+=E.splitAwards(p.amount,winners,h.button,5).find(a=>a.seat===hero)?.amount||0;total+=p.amount;
        }
        return {share:won/total,error:0};
      }});
    h=E.act(h,{type:"raise",raiseTo:target});
    for(let i=0;!h.finished;i++){
      const l=E.legalActions(h),k=choices[i];
      h=E.act(h,k===0?{type:"fold"}:k===2&&l.canRaise?{type:"raise",raiseTo:l.minRaiseTo}:
        h.actor===hero&&r.branches[0].callEV < -r.risk?{type:"fold"}:{type:l.call?"call":"check"});
    }
    assert.ok(Math.abs(h.players[hero].stack-start-r.raiseEV)<1e-8,"seed "+seed);
  }
});
