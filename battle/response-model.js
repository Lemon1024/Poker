/* One clockwise response per live seat. No deal state or private cards enter this tree. */
function createBattleResponse() {
  "use strict";
  const engine=typeof module!=="undefined"&&module.exports?require("./engine.js"):BattleEngine;
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));

  function probabilities(c,fraction,ability) {
    const t=c.texture,pre=c.street==="preflop";
    const base=pre?.32:{flop:.34,turn:.37,river:.4}[c.street];
    const board=pre?0:ability*(.08*c.rangeAdvantage+.06*c.nutAdvantage+(t.scare?.13:0)-
      .1*t.blockers.folds+.02*Math.min(1,t.draw.effectiveOutsEstimate/9));
    const bySeat=new Map(c.pressure.map(p=>[p.seat,p]));
    return ({seat,price,spr,raises,callers,remaining,canRaise=true})=>{
      const p=bySeat.get(seat);
      const position=p.position/(c.size-1)-.5;
      const f=clamp(base+board+.17*Math.min(1.3,fraction)+.05*c.postPosition-
        .055*p.intensity-.09*c.raises+(p.foldShift||0)-.055*position+
        .24*(price-.25)+.025*Math.min(3,raises)-.012*callers-.035/(1+spr),.03,pre?.9:.84);
      const r=remaining&&canRaise?clamp(.045+.024*p.intensity+(p.raiseShift||0)-.018*fraction+
        .012*position-.012*raises+.015/(1+spr),.01,(1-f)*.65):0;
      return [f,1-f-r,r];
    };
  }

  // One accounting boundary for passive actions, bets and all continuations.
  function settle(v,players,cost,equity,raisers,realization) {
    const hero=v.seat,split=engine.potLayers(players);
    const pots=split.pots.filter(p=>p.eligible.includes(hero));
    const refund=split.refunds.find(p=>p.seat===hero)?.amount||0;
    const total=pots.reduce((s,p)=>s+p.amount,0);
    const contested=players.some(p=>p.seat!==hero&&!p.folded);
    const result=contested?equity(pots,raisers):{share:1,error:0};
    if(!Number.isFinite(result.share)||result.share<0||result.share>1||
      !Number.isFinite(result.error)||result.error<0)throw Error("invalid branch equity");
    const realize=v.street!=="river"&&players[hero].stack&&players.some(p=>p.seat!==hero&&!p.folded&&p.stack)?realization:1;
    return {pots,refund,total,result,contested,ev:result.share*total*realize+refund-cost,
      uncertainty:result.error*total*realize};
  }

  function evaluate(v,target,{probability,equity,trace=false,samples=48,seed=0x137d3815,realization=1,
    extended=false,sampled:forceSample}) {
    if(!Number.isInteger(samples)||samples<2||samples>128||!Number.isSafeInteger(target)||
       !v.legal.canRaise||target<v.legal.minRaiseTo||target>v.legal.maxRaiseTo||
       !Number.isFinite(realization)||realization<0||realization>1)throw Error("invalid response budget or size");
    const hero=v.seat,players=v.players.map(({seat,stack,folded,streetBet,contribution})=>
      ({seat,stack,folded,streetBet,contribution,actedAt:null}));
    let bet=v.street==="preflop"?v.bb:0,increment=v.bb;
    for(const a of v.history)if(a.street===v.street && !["sb","bb"].includes(a.type)){
      if(a.type==="raise"){
        const to=a.raiseTo??a.streetBet??v.currentBet;
        increment=Math.max(increment,to-bet);bet=to;
      }
      players[a.seat].actedAt=bet;
    }
    const risk=target-players[hero].streetBet;
    const order=[];
    for(let i=1;i<players.length;i++){
      const p=players[(hero+i)%players.length];
      if(!p.folded&&p.stack)order.push(p.seat);
    }
    const sampled=forceSample??(order.length>4),branches=[],raisers=[];
    const responses=order.map(seat=>({seat,fold:0,call:0,raise:0}));
    const mass=[0,0,0],profit=[0,0,0];
    let squared=0,leaves=0,share=0,paid=0,netRisk=0,err=0,weaker=0,equityError=0;
    const commit=(p,amount)=>({...p,stack:p.stack-amount,contribution:p.contribution+amount,
      streetBet:p.streetBet+amount,actedAt:p.streetBet+amount});
    players[hero]=commit(players[hero],risk);
    function chancesFor(seat,L,pot,callers,revisit) {
      const remaining=players[seat].stack-L.callAmount;
      const [f,c,r]=probability({seat,price:L.callAmount/(pot+L.callAmount),pot,remaining,
        spr:Math.min(remaining,players[hero].stack)/(pot+L.callAmount),raises:raisers.length,callers,
        revisit,canRaise:L.canRaise});
      if(![f,c,r].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||Math.abs(f+c+r-1)>1e-9)
        throw Error("invalid response probabilities");
      return L.canRaise&&!revisit?[f,c,r]:[f,c+r,0];
    }
    // Integrate the closing orbit BEFORE choosing Hero's response. After one
    // optional Hero re-raise the tree is capped at fold/call, in engine order.
    let work=0;
    function resolve(weight,currentBet,lastFullRaise,pot) {
      const me=players[hero],L=engine.legalActions({players,currentBet,lastFullRaise,actor:hero});
      function continuation(heroAction,extra,to) {
        const out={ev:0,error:0,leaves:0,rows:trace?[]:null};
        players[hero]=commit(me,extra);
        function close(i,w,pool,callers) {
          if(++work>32768)throw Error("response budget");
          while(i<order.length){
            const seat=order[i++],p=players[seat];
            if(p.folded||!p.stack||p.streetBet>=to)continue;
            const legal=engine.legalActions({players,actor:seat,currentBet:to,lastFullRaise:Math.max(lastFullRaise,to-currentBet)});
            if(!legal.call)continue;
            const [fold,call]=chancesFor(seat,legal,pool,callers,true);
            if(fold){players[seat]={...p,folded:true};close(i,w*fold,pool,callers);}
            if(call){players[seat]=commit(p,legal.callAmount);close(i,w*call,pool+legal.callAmount,callers+1);}
            players[seat]=p;
            return;
          }
          const s=settle(v,players,risk+extra,equity,raisers,realization);
          out.ev+=w*s.ev;out.error+=w*s.uncertainty;out.leaves++;
          if(trace)out.rows.push({probability:weight*w,raisers:raisers.slice(),heroAction,extra,
            pots:s.pots,refund:s.refund,ev:s.ev,canRaise:L.canRaise,currentBet});
        }
        close(0,1,pot+extra,0);
        players[hero]=me;
        return out;
      }
      let best=continuation(L.call?"call":null,L.callAmount,currentBet);
      if(L.canRaise&&L.call){
        const raised=continuation("raise",L.minRaiseTo-me.streetBet,L.minRaiseTo);
        if(raised.ev>best.ev+raised.error)best=raised;
      }
      if(L.call&&best.ev< -risk)best={ev:-risk,error:0,leaves:1,rows:trace?
        [{probability:weight,raisers:raisers.slice(),heroAction:"fold",ev:-risk,canRaise:L.canRaise,currentBet}]:null};
      mass[2]+=weight;profit[2]+=weight*best.ev;squared+=weight*best.ev**2;
      equityError+=weight*best.error;leaves+=best.leaves;
      if(trace)branches.push(...best.rows);
    }
    function leaf(weight,currentBet,lastFullRaise,pot) {
      if(extended&&raisers.length)return resolve(weight,currentBet,lastFullRaise,pot);
      // Close earlier calls at the final price, capped by stack. Hero may decline the extra call.
      const final=players.map(p=>p.folded||!p.stack||p.streetBet>=currentBet?p:
        commit(p,Math.min(p.stack,currentBet-p.streetBet)));
      const extra=players[hero].stack-final[hero].stack;
      const {pots,refund,total,contested,result,ev:callEV,uncertainty}=settle(v,final,risk+extra,equity,raisers,realization);
      const kind=raisers.length?2:contested?1:0;
      const ev=extra?Math.max(-risk,callEV):callEV;
      if(kind===1){
        share+=weight*result.share;paid+=weight*total;
        netRisk+=weight*(risk-refund);err+=weight*result.error;
        weaker+=weight*(result.weaker??result.share);
      }
      mass[kind]+=weight;profit[kind]+=weight*ev;
      squared+=weight*ev*ev;equityError+=weight*(extended?uncertainty:result.error*total);leaves++;
      if(trace)branches.push({probability:weight,raisers:raisers.slice(),pots,refund,extra,callEV,ev,
        price:extra/Math.max(1,total),canRaise:!!extra&&engine.legalActions({players,currentBet,lastFullRaise,actor:hero}).canRaise});
    }
    function visit(i,weight,currentBet,lastFullRaise,pot,callers) {
      if(i===order.length)return leaf(weight,currentBet,lastFullRaise,pot);
      const seat=order[i],p=players[seat];
      const L=engine.legalActions({players,actor:seat,currentBet,lastFullRaise});
      const chances=chancesFor(seat,L,pot,callers,false),f=chances[0];
      const row=responses[i];
      row.fold+=weight*f;row.call+=weight*chances[1];row.raise+=weight*chances[2];
      let choice=-1;
      if(sampled){
        seed=(Math.imul(1664525,seed)+1013904223)>>>0;
        const u=seed/4294967296;
        choice=u<f?0:u<f+chances[1]||!chances[2]?1:2;
      }
      for(let k=0;k<3;k++){
        if(!chances[k]||(sampled&&k!==choice))continue;
        const large=k===2&&extended?clamp(currentBet+Math.round(.75*(pot+L.callAmount)),L.minRaiseTo,L.maxRaiseTo):L.minRaiseTo;
        const sizes=k===2&&large>L.minRaiseTo?2:1;
        if(sampled&&sizes===2)seed=(Math.imul(1664525,seed)+1013904223)>>>0;
        const sizeChoice=seed>>>31;
        for(let j=0;j<sizes;j++){
          if(sampled&&sizes===2&&j!==sizeChoice)continue;
          const to=k===2?(j?large:L.minRaiseTo):currentBet;
          const amount=k===2?to-p.streetBet:k===1?L.callAmount:0;
          players[seat]=k?commit(p,amount):{...p,folded:true};
          if(k===2)raisers.push(seat);
          visit(i+1,sampled?weight:weight*chances[k]/sizes,to,Math.max(lastFullRaise,to-currentBet),pot+amount,callers+Number(k===1));
          if(k===2)raisers.pop();
          players[seat]=p;
        }
      }
    }
    const count=sampled?samples:1;
    for(let i=0;i<count;i++)visit(0,1/count,target,Math.max(increment,target-v.currentBet),v.pot+risk,0);
    const [fold,call,reraise]=mass;
    if(Math.abs(fold+call+reraise-1)>1e-8)throw Error("response mass");
    const raiseEV=profit[0]+profit[1]+profit[2];
    const standardError=sampled?Math.sqrt(Math.max(0,squared-raiseEV**2)/(count-1)):0;
    const uncertainty=standardError+equityError;
    return {fold,call,reraise,responses,risk,raiseEV,foldEV:0,equityError,allFoldEV:fold?profit[0]/fold:null,
      callEV:call?profit[1]/call:null,reraiseEV:reraise?profit[2]/reraise:null,
      equity:share/(call||1),calledTotal:paid/(call||1),netRisk:netRisk/(call||1),
      weaker:weaker/(call||1),error:err/(call||1),realization,uncertainty,
      confidence:uncertainty>.08*v.pot||!call?"low":"model",samples:sampled?samples:0,leaves,standardError,
      ...(trace?{branches}:{})};
  }
  return {evaluate,probabilities,settle};
}
const BattleResponse=createBattleResponse();
if(typeof module!=="undefined"&&module.exports)module.exports=BattleResponse;
