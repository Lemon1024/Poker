// Kept apart from the legacy counters so a V2.1 save remains readable.
function createRiverObserverR2(base){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const hand=(node?require("./river-hand-r2"):createRiverHandR2)();
  const texture=node?require("./board-texture"):BattleTexture;
  const engine=node?require("./engine"):BattleEngine;
  const priors={bet:.38,raise:.1,shownBluff:.12,missedDraw:.1,shownValue:.88,foldToBet:.46,
    small:.25,medium:.5,large:.25};
  function counters(saved,id,roster){
    return roster.map((p,i)=>{
      const key=p?i+"/"+p.name:"hero";
      const old=saved?.schema===1&&saved.id===id&&saved.seats?.[i]?.key===key?saved.seats[i].riverR2:null;
      return Object.fromEntries(Object.keys(priors).map(k=>{
        const {numerator:n,denominator:d}=old?.[k]||{};
        const ok=Number.isSafeInteger(n)&&Number.isSafeInteger(d)&&n>=0&&n<=d&&d<=2048;
        return [k,{numerator:ok?n:0,denominator:ok?d:0}];
      }));
    });
  }
  function read(saved,id,roster,publicRoles){
    const result=base.read(saved,id,roster,publicRoles);
    counters(saved,id,roster).forEach((stats,i)=>{
      for(const [k,x] of Object.entries(stats)){
        const n=x.denominator;
        Object.assign(x,{samples:n,confidence:n>=32?"high":n>=8?"medium":"low",mean:(x.numerator+12*priors[k])/(n+12)});
      }
      const a=result[i].aggression;
      Object.assign(a,{denominator:a.samples,numerator:Math.round(a.mean*(a.samples+12)-12*a.prior)});
      result[i].riverR2=stats;
    });
    return result;
  }
  function update(saved,id,roster,record){
    const out=base.update(saved,id,roster,record),stats=counters(saved,id,roster);
    out.seats.forEach((s,i)=>s.riverR2=stats[i]);
    if(record.board.length!==5||!record.startStacks||out.hands===saved?.hands&&saved.id===id&&record.handId===saved.lastHandId)return out;
    function add(seat,k,yes){
      const x=stats[seat][k];
      if(x.denominator>=2048){x.numerator=Math.round(x.numerator/2);x.denominator=1024;}
      x.numerator+=+yes;x.denominator++;
    }
    const players=record.startStacks.map((stack,seat)=>({stack,seat,folded:!stack,streetBet:0,actedAt:null}));
    const bettors=new Set();
    let pot=0,currentBet=0,lastFullRaise=record.bb;
    for(const a of record.history){
      const p=players[a.seat];
      if(a.street==="river"){
        const raise=a.type==="raise";
        if(engine.legalActions({players,currentBet,lastFullRaise,actor:a.seat}).canRaise)add(a.seat,currentBet?"raise":"bet",raise);
        if(currentBet)add(a.seat,"foldToBet",a.type==="fold");
        if(raise){
          bettors.add(a.seat);
          const increment=a.streetBet-currentBet,frac=increment/Math.max(1,pot+currentBet-p.streetBet);
          add(a.seat,"small",frac<=.4);add(a.seat,"medium",frac>.4&&frac<=.8);add(a.seat,"large",frac>.8);
          lastFullRaise=Math.max(lastFullRaise,increment);currentBet=a.streetBet;
        }
        p.actedAt=currentBet;p.streetBet=a.streetBet;
      }
      p.stack-=a.amount;pot+=a.amount;if(a.type==="fold")p.folded=true;
    }
    for(const {seat,hole} of record.shown){
      if(!bettors.has(seat)||players[seat].folded||!hole)continue;
      bettors.delete(seat);
      const x=hand(hole,record.board);
      add(seat,"shownBluff",!x.privateMadeHand);
      add(seat,"shownValue",x.privateMadeHand);
      add(seat,"missedDraw",!x.privateMadeHand&&texture.analyze(record.board.slice(0,4),hole).draw.outs>0);
    }
    return out;
  }
  return {...base,read,update};
}
if(typeof module!=="undefined"&&module.exports)module.exports=createRiverObserverR2;
