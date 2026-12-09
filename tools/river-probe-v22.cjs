// Offline diagnostics. Never add showdown information to a bot view or the next hand.
const E=require("../battle/engine"),assert=require("node:assert/strict");
const score=require("../web/equity")().score;
const first=x=>x.street==="river"&&x.first&&x.made;
let reference;
function observe(x,v,d,h,pending,profile,seed){
  const g=d.diagnostic;
  x.category=g.hand.category;x.relative=g.hand.relative;x.draw=g.hand.draw;
  if(v.legal.call){
    x.price=g.price;x.raises=g.raises;
    const call=g.candidates.find(a=>a.type==="call");
    x.callEV=call?.value;
    if(v.street==="river"&&g.opponents===1&&call?.strategyClass==="bluff-catch"){
      x.bettorOnTurn=g.aggressors.turn===g.aggressor;
      x.missed=g.plan?.missed;x.share=g.share;
      x.paired=g.texture.paired;
      pending.push({h,x,v,profile,seed});
    }
  }
}
function settled(pending,h,hero){
  assert.ok(h.finished);
  for(const {h:node,x,v,profile,seed} of pending){
    if(v){
      reference??=require("./prepare-river-reference.cjs").prepare();
      const old=reference.decide(v,profile,seed);
      const call=old.diagnostic.candidates.find(r=>r.type==="call");
      assert.equal(call.strategyClass,"bluff-catch");
      x.referenceEV=call.value;
      x.referenceType=old.action.type;
    }
    const flat=E.act(node,{type:"call"});
    assert.ok(flat.finished&&E.validate(flat));
    x.ifCall=flat.players[hero].stack-x.stack;
    if(x.type==="call")assert.equal(x.ifCall,h.players[hero].stack-x.stack);
  }
}
const same=(x,y)=>x&&y&&x.type===y.type&&x.seat===y.seat&&x.amount===y.amount&&x.street===y.street;
function paid(h,x,hero){
  if(x.type!=="raise")return "-";
  const own=score(h.players[hero].hole,h.board);
  let result="fold";
  for(const a of h.history.slice(x.index+1)){
    if(a.type==="raise")return "raised";
    if(a.type!=="call")continue;
    const val=score(h.players[a.seat].hole,h.board);
    if(val>own)return "stronger";
    if(val===own)result="split";
    else if(result==="fold")result="weaker";
  }
  return result;
}
function compare(b,a,shadow,hero){
  const x=b.data.actions.find(first),y=shadow.data.actions.find(first);
  assert.ok(x&&y&&x.index===y.index&&x.stack===y.stack);
  for(let i=0;i<x.index;i++)assert.ok(same(b.h.history[i],shadow.h.history[i]));
  let i=0;
  while(i<x.index&&same(b.h.history[i],a.h.history[i]))i++;
  const u=b.h.history[i],w=a.h.history[i];
  const diverged=i<x.index;
  const key=!diverged?"same":u.seat!==hero?"opponent":u.street+"/"+u.type+"-"+w.type;
  const prev=diverged&&u.seat===hero?b.data.actions.find(z=>z.index===i):null;
  const prevNew=prev&&a.data.actions.find(z=>z.index===i);
  return {net:shadow.data.net,type:y.type,kind:y.kind,to:y.to,model:y.ev,paid:paid(shadow.h,y,hero),
    oldPaid:paid(b.h,x,hero),reached:a.data.actions.some(first),key,
    ...(prev?{previous:{category:prev.category,draw:prev.draw,made:prev.made,price:prev.price,
      relative:prev.relative,callEV:prevNew.callEV,players:prev.players,raises:prev.raises}}:{})};
}
module.exports={first,observe,settled,compare,paid};
