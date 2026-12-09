// Run from project root. Fixed probes change only the acting player's visible cards.
const fs=require("node:fs"),assert=require("node:assert/strict");
const {dealAt,reference,legalDecision}=require("./calibrate_battle.cjs");
const [edition,mode]=process.argv.slice(2);
assert(["base","new"].includes(edition)&&["fixed","free"].includes(mode));
const root=edition==="base"?"../.work/v111/base":"..";
const bots=require(root+"/battle/bots.js"), E=require(root+"/battle/engine.js"),{rooms}=require(root+"/battle/config.js");
const seed=12112026, rows={},times=[],hands=[],out="reports/v11.1/"+edition+"-"+mode+(process.env.BATTLE_SUFFIX||"");
const counters={illegal:0,fallback:0,timeout:0,eliminated:0};
function measure(view,p,random,room,bucket){
  const t=performance.now(),result=bots.decide(view,p,random),action=result.action;
  times.push(performance.now()-t);
  if(!legalDecision(view.legal,action)){counters.illegal++;throw Error("illegal");}
  const d=result.diagnostic;
  if(d?.fallback){counters.fallback++;if(d.fallback==="budget")counters.timeout++;}
  if(d?.candidates?.some(c=>c.rejected && c.type===action.type && c.raiseTo===action.raiseTo))counters.eliminated++;
  const {players,seat,bb,legal:L,street}=view, n=players.length,me=players[seat];
  const others=players.filter((x,i)=>i!==seat&&!x.folded);
  const depth=Math.min(me.stack,Math.max(...others.map(x=>x.stack+x.streetBet-me.streetBet)))/bb;
  const raises=view.history.filter(a=>a.street===street&&a.type==="raise").length;
  const pos=(seat-view.bigBlindSeat-1+n)%n, cost=L.callAmount;
  const price=cost/Math.max(1,cost+players.reduce((v,x)=>v+Math.min(x.contribution,me.contribution+cost),0));
  const ratio=cost/Math.max(1,view.pot-cost), scale=ratio>=1?"pot+":ratio>=.66?"large":ratio>0?"small":"free";
  const dimensions=[n+"/all",n+"/room/"+room,n+"/role/"+p.role,n+"/street/"+street,n+"/position/"+pos,n+"/depth/"+(depth<=25?"short":depth<=65?"medium":"deep"),n+"/field/"+(others.length===1?"HU":"multi"),n+"/size/"+scale,n+"/line/"+street+"/"+raises,n+"/price/"+Math.floor(10*price),n+"/bucket/"+bucket];
  if(mode==="fixed") dimensions.push(n+"/probe-role/"+bucket+"/"+p.role,n+"/probe-room/"+bucket+"/"+room);
  for(const k of dimensions){
    const r=rows[k]??={n:0,raise:0,fold:0,check:0,call:0,three:[0,0],four:[0,0],jam:[0,0],large:[0,0],callOff:[0,0]};
    r.n++;r[action.type]++;
    function add(key,ok,yes){if(ok){r[key][1]++;r[key][0]+=Number(yes);}}
    const raise=action.type==="raise";
    add("three",street==="preflop"&&raises===1&&L.canRaise,raise);
    add("four",street==="preflop"&&raises===2&&L.canRaise,raise);
    add("jam",L.canRaise,raise&&action.raiseTo===L.maxRaiseTo);
    add("large",L.call&&ratio>=.66,action.type==="call");
    add("callOff",L.call&&me.stack===cost,action.type==="call");
  }
  return result;
}
function probe(n,kind){
  const depth=kind.includes("short")?18:100;
  let h=E.startHand({stacks:Array(n).fill(depth*2),sb:1,bb:2,button:0,seed,handId:"probe"});
  const act=a=>h=E.act(h,a);
  act({type:"raise",raiseTo:kind==="jam"?200:6});
  if(/three|four|aces/.test(kind)){
    act({type:"raise",raiseTo:kind==="short-three"?16:22});
    if(kind==="four")act({type:"raise",raiseTo:56});
    while(h.actor!==3)act({type:"fold"});
  }
  return E.view(h,h.actor);
}
for(const n of [6,9]){
  if(mode==="fixed")for(const kind of ["open","three","four","short-open","short-three","jam","aces"]){
    const v=probe(n,kind);
    for(let i=0;i<1080;i++){
      const j=Math.floor(i/6),room=i%6+1,trial=dealAt(seed,n,j);
      const hole=kind==="aces"?[48,49]:[[44,41],[36,37],[48,38],[32,28],[40,35],[48,12],[48,41],[32,33],[44,40],[48,45]][j%10];
      measure({...v,hole},bots.roster(room,n,trial.roster)[1+j%(n-1)],trial.policy,room,kind);
    }
  }
  if(mode==="free")for(let index=0;index<10080;index++){
    const t=performance.now(),i=Math.floor(index/6),room=rooms[index%6],q=dealAt(seed,n,i);
    const kind=["value","passive","pressure"][Math.floor(i/36)%3];
    const profiles=bots.roster(room.id,n,q.roster);
    let h=E.startHand({stacks:q.depths.map(x=>x*room.bb),button:q.button,seed:q.deal,bb:room.bb,sb:room.sb,handId:"free"+index}),rng=q.policy;
    while(!h.finished){
      const v=E.view(h,h.actor);
      const r=h.actor===0?{action:reference(v,kind),rngState:rng}:measure(v,profiles[h.actor],rng,room.id,kind);
      rng=r.rngState;h=E.act(h,r.action);
    }
    assert.equal(h.players.reduce((s,p)=>s+p.stack,0),q.depths.reduce((s,x)=>s+x*room.bb,0));
    hands.push(performance.now()-t);
    if(index%1000===0)console.log(n,index);
  }
}
function stats(a){
 if(!a.length)return null;
 a.sort((x,y)=>x-y);const q=p=>a[Math.floor(a.length*p)];
 return {n:a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:a.at(-1),mean:a.reduce((s,x)=>s+x,0)/a.length};
}
const summary={edition,mode,seed,counters,decisionMs:stats(times),handMs:stats(hands)};
if(edition==="new"&&mode==="fixed"){
  summary.controls=[];
  for(const amount of [25,50,100,200])for(const knownEquity of [.2,.5]){
    const v={seat:0,button:1,bb:2,street:"river",board:[0,5,16,27,36],hole:[10,13],currentBet:amount,pot:100+amount,
      players:[{seat:0,stack:200,streetBet:0,contribution:50},{seat:1,stack:0,streetBet:amount,contribution:50+amount}],
      history:[{seat:1,street:"river",type:"raise",amount}],legal:{fold:true,check:false,call:true,callAmount:amount,canRaise:false}};
    const ev=knownEquity*(v.pot+amount)-amount;
    let calls=0;
    for(let i=0;i<1080;i++){
      const q=dealAt(seed,6,i),p=bots.roster(i%6+1,9,q.roster)[1+i%8];
      const result=bots.decide(v,p,q.policy,{knownEquity});
      calls+=Number(result.action.type==="call");
      assert.equal(result.diagnostic.candidates.find(c=>c.type==="call").value,ev);
    }
    summary.controls.push({amount,price:amount/(100+2*amount),knownEquity,ev,calls,n:1080,loss:Math.max(0,-ev*calls)});
  }
}
console.log(summary);
fs.writeFileSync(out+".json",JSON.stringify({...summary,rows},null,2)+"\n");
