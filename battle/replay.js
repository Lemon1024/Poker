/* Read-only projection of the public settled record. */
const BattleReplay=(()=>{
  "use strict";
  const streets=["preflop","flop","turn","river"],boardCount=[0,3,4,5];
  const chips=n=>Number.isSafeInteger(n)&&n>=0;
  const pocket=cards=>Array.isArray(cards)&&cards.length===2&&new Set(cards).size===2&&
    cards.every(card=>Number.isInteger(card)&&card>=0&&card<52)?cards.slice():null;
  const amountFormat=new Intl.NumberFormat("zh-CN");
  const blindFormat=new Intl.NumberFormat("zh-CN",{maximumFractionDigits:4});
  function format(amount,bb,useBB) {
    if(!Number.isSafeInteger(amount)) return "—";
    const sign=amount<0?"−":"",magnitude=Math.abs(amount);
    if(useBB&&chips(bb)&&bb>0) return sign+blindFormat.format(magnitude/bb)+" BB";
    return sign+amountFormat.format(magnitude)+" 筹码";
  }

  function project(record) {
    const history=record.history||[], board=record.board||[];
    const bb=chips(record.bb)&&record.bb>0?record.bb:null;
    const size=record.size??record.startStacks?.length??0;
    const small=history.find(a=>a.type==="sb")?.seat;
    const big=history.find(a=>a.type==="bb")?.seat;
    const starts=record.startStacks?.length===size&&record.startStacks.every(chips)?record.startStacks:null;
    const complete=history[0]?.type==="sb"&&history[1]?.type==="bb"&&
      history[0].street==="preflop"&&history[1].street==="preflop";
    const remaining=complete&&starts?starts.slice():null;
    const live=new Set(remaining?.flatMap((n,i)=>n>0?[i]:[])||[]);
    const shown=new Map((record.shown||[]).map(row=>[row.seat,pocket(row.hole)]));
    const seats=Array.from({length:size},(_,seat)=>({
      seat,
      positions:[seat===record.button?"BTN":null,seat===small?"SB":null,seat===big?"BB":null].filter(Boolean),
      hole:seat===0?pocket(record.hole):shown.get(seat)??null
    }));
    const groups=streets.map((street,i)=>({street,board:board.slice(0,boardCount[i]),actions:[]}));
    let pot=complete?0:null, currentStreet=null, currentBet=null,streetBet=[];
    for(const [index,action] of history.entries()) {
      const {seat,type,street,amount}=action, group=groups[streets.indexOf(street)];
      if(!group||!seats[seat]||!chips(amount))continue;
      if(street!==currentStreet){
        currentStreet=street;
        currentBet=street==="preflop"?bb:0;
        streetBet=Array(size).fill(0);
      }
      let callCost=null;
      if(type==="call")callCost=amount;
      else if(type==="check")callCost=0;
      else if(type!=="sb"&&type!=="bb"&&remaining&&currentBet!==null){
        const opponents=[...live].filter(id=>id!==seat);
        const target=opponents.some(id=>remaining[id]>0)?currentBet:
          Math.max(0,...opponents.map(id=>streetBet[id]));
        callCost=Math.min(remaining[seat],Math.max(0,target-streetBet[seat]));
      }
      if(remaining)remaining[seat]-=amount;
      if(pot!==null)pot+=amount;
      streetBet[seat]+=amount;
      if(type==="raise")currentBet=action.raiseTo??action.streetBet??null;
      if(type==="fold")live.delete(seat);
      group.actions.push({index,street,seat,type,invested:amount,raiseTo:type==="raise"?currentBet:null,
        callCost,pot,remaining:remaining?.[seat]??null});
    }
    const pots=(record.pots||[]).map(({amount,eligible,winners,awards})=>({
      amount,eligible:eligible?.slice(),winners:winners?.slice(),awards:(awards||[]).map(({seat,amount})=>({seat,amount}))
    }));
    const refunds=(record.refunds||[]).map(({seat,amount})=>({seat,amount}));
    const stacks=remaining?.slice()??null;
    if(stacks)for(const {seat,amount} of [...refunds,...pots.flatMap(p=>p.awards)])
      if(seats[seat]&&chips(amount))stacks[seat]+=amount;
    return {bb,seats,streets:groups.filter((group,i)=>i===0||group.actions.length||group.board.length===boardCount[i]),
      settlement:{pots,refunds,stacks,net:record.net??null,showdown:record.showdown??null}};
  }

  return {project,format};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=BattleReplay;
