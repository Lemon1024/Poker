/* Research only. No default router imports this module. */
function createRangeLab(){
  "use strict";
  const node=typeof module==="object";
  const base=node?require("../../battle/value-release"):BattleBots;
  const prior=node?require("../../battle/bots"):createBattleBots();
  const engine=node?require("../../battle/engine"):BattleEngine;
  const responses=node?require("../../battle/response-model"):BattleResponse;
  const texture=node?require("../../battle/board-texture"):BattleTexture;
  const bluff=node?require("../../battle/bluff-policy"):BattleBluff;
  const opponent=node?require("../../battle/opponent-model"):BattleOpponents;
  const score=(node?require("../../web/equity"):createPokerEngine)().score;
  const analysis=(node?require("../../battle/review").createBattleAnalysis:createBattleAnalysis)(score);
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const sum=rows=>rows.reduce((s,x)=>s+x,0);
  // Each row is an explicit, hypothetical behavioral prior, never a solver label.
  function profile(vpip,pfr,threeBet,position,defend,fold,cbet,barrel,checkRaise,value,catchRate,sizes,speed,min){
    return Object.freeze({vpip,pfr,threeBet,position:Object.freeze(position),defend:Object.freeze(defend),
      fold:Object.freeze(fold),cbet,barrel,checkRaise,value,catchRate,sizes:Object.freeze(sizes),speed,min});
  }
  const profiles=Object.freeze({
    standard:profile(.27,.19,.08,[.13,.15,.17,.19,.22,.28,.42,.36,.32],[.36,.41,.29],[.42,.43,.46],.56,.46,.09,.64,.38,[.36,.44,.20],1,32),
    tag:profile(.21,.17,.09,[.10,.11,.13,.15,.17,.23,.35,.28,.26],[.29,.35,.25],[.43,.46,.48],.62,.52,.11,.71,.32,[.33,.47,.20],.85,40),
    lag:profile(.35,.27,.13,[.19,.21,.23,.26,.31,.39,.54,.48,.43],[.45,.51,.33],[.35,.38,.37],.69,.59,.15,.74,.48,[.32,.39,.29],1.1,28),
    careful:profile(.17,.11,.04,[.08,.09,.10,.11,.13,.17,.26,.20,.19],[.21,.28,.17],[.53,.57,.61],.41,.28,.04,.48,.19,[.52,.39,.09],.7,48),
    caller:profile(.42,.10,.03,[.25,.27,.29,.32,.36,.45,.55,.52,.58],[.57,.63,.42],[.25,.28,.31],.32,.24,.04,.44,.67,[.56,.33,.11],.8,40),
    maniac:profile(.51,.39,.21,[.28,.30,.34,.37,.43,.57,.71,.65,.63],[.56,.64,.47],[.29,.31,.32],.79,.72,.21,.84,.55,[.22,.34,.44],1.2,24)
  });
  const pool=[];
  for(let a=1;a<52;a++)for(let b=0;b<a;b++)pool.push(Object.freeze([a,b]));
  const streets=["preflop","flop","turn","river"],lengths=[0,3,4,5];
  function only(x,list,containers=[]){
    const keys=list.split(" ");
    if(!x||Object.keys(x).some(k=>!keys.includes(k)||x[k]!=null&&typeof x[k]==="object"&&!containers.includes(k)))
      throw Error("non-public input");
  }
  function boundary(v){
    only(v,"id version finished seat hole button actor smallBlindSeat bigBlindSeat sb bb currentBet street board players pot history legal reads roles",
      ["hole","board","players","history","legal","reads","roles"]);
    only(v.legal,"fold check call callAmount minRaiseTo maxRaiseTo canRaise");
    v.players.forEach((p,i)=>only(p,"seat stack startStack streetBet contribution folded hole",i===v.seat?["hole"]:[]));
    v.history.forEach(a=>only(a,"seat street type amount streetBet raiseTo"));
    for(const r of v.reads||[]){
      only(r,Object.keys(opponent.prior).join(" "),Object.keys(opponent.prior));
      for(const s of Object.values(r))only(s,"mean samples prior confidence");
    }
    if(v.roles&&(!Array.isArray(v.roles)||v.roles.some(r=>r!==null&&!Object.hasOwn(profiles,r))))throw Error("invalid public roles");
    if(!v||v.actor!==v.seat||![6,9].includes(v.players.length)||v.board.length!==lengths[streets.indexOf(v.street)]||
      v.hole.length!==2||new Set([...v.hole,...v.board]).size!==2+v.board.length||
      ![...v.hole,...v.board].every(n=>Number.isInteger(n)&&n>=0&&n<52))throw Error("invalid acting view");
    if(v.finished||v.players[v.seat].hole?.join()!==v.hole.join())throw Error("wrong actor");
    let s=0;
    for(const a of v.history){
      if(streets.indexOf(a.street)<s||streets.indexOf(a.street)>streets.indexOf(v.street))throw Error("future action");
      s=streets.indexOf(a.street);
    }
  }
  function normalize(rows){
    const mass=rows.reduce((s,x)=>s+x.weight,0);
    if(!Number.isFinite(mass)||mass<=0)throw Error("empty range");
    let square=0,max=0;
    for(const r of rows){
      r.weight/=mass;square+=r.weight*r.weight;max=Math.max(max,r.weight);
    }
    return {combos:rows.length,ess:1/square,max};
  }
  function ranges(v,role="standard"){
    boundary(v);
    const config=profiles[role],field=prior.context(v);
    const strengths=new Map();
    function percentile(board){
      const key=board.length;
      if(strengths.has(key))return strengths.get(key);
      const items=pool.filter(pair=>pair.every(x=>!board.includes(x)&&!v.hole.includes(x)))
        .map(hand=>({hand,value:score(hand,board)})).sort((a,b)=>a.value-b.value);
      const out=new Map();
      for(let i=0,j;i<items.length;i=j){
        for(j=i+1;j<items.length&&items[j].value===items[i].value;j++);
        for(let k=i;k<j;k++)out.set(items[k].hand,(i+j)/(2*items.length));
      }
      strengths.set(key,out);return out;
    }
    return field.pressure.map(p=>{
      const read=v.reads?.[p.seat]?.vpip;
      const n=Number.isSafeInteger(read?.samples)&&read.samples>0?read.samples:0;
      const blend=clamp(n/(n+config.min)*config.speed,0,.75);
      const style=profiles[v.roles?.[p.seat]]||profiles.standard;
      const vpip=clamp(style.vpip+blend*((read?.mean??style.vpip)-style.vpip),.08,.8);
      const depth=Math.min(v.players[v.seat].startStack,v.players[p.seat].startStack)/v.bb;
      const position=style.position[p.position+(v.players.length===6?3:0)];
      const first=v.history.findIndex(a=>a.seat===p.seat&&!["sb","bb"].includes(a.type));
      const raises=v.history.slice(0,first<0?undefined:first).filter(a=>a.street==="preflop"&&a.type==="raise").length;
      const defend=raises?1-style.defend[Math.min(2,raises-1)]:0;
      const intensity=clamp((.42-position)*2+raises*.28*defend+Math.log(Math.max(10,depth)/100)*.09+(.27-vpip),0,2);
      const support=prior.distribution({...v,board:[],street:"preflop"},{...p,intensity},0);
      const band=new Set(support.map(x=>x.hand.join()));
      let rows=pool.filter(pair=>!pair.some(x=>v.hole.includes(x))).map(hand=>{
        const top=band.has(hand.join());
        return {hand,weight:top?2.5+intensity:1,rank:top?.78:.38};
      });
      const initial=normalize(rows),audit=[];
      let last=initial,pot=0;
      for(let street=0;street<=streets.indexOf(v.street);street++){
        const board=v.board.slice(0,lengths[street]);
        if(street){
          rows=rows.filter(r=>!r.hand.some(c=>board.includes(c)));
          const next=normalize(rows);
          audit.push({type:streets[street],prior:last,likelihood:{removed:last.combos-next.combos},posterior:next});
          last=next;
        }
        let order=0,priorRaises=0;
        for(const a of v.history.filter(x=>x.street===streets[street])){
          if(a.seat===p.seat&&["raise","call","check","fold"].includes(a.type)){
            const size=clamp(a.amount/Math.max(v.bb,pot),0,2),pos=order/v.players.length;
            const aggression=street?(priorRaises?style.checkRaise:street===1?style.cbet:street===3?style.value:style.barrel):
              (priorRaises?style.threeBet:style.pfr);
            const weight=a.type==="raise"?1.5+size+priorRaises*.25-pos*.12-aggression:
              a.type==="call"?.45+size*.38-(street===3?.3*style.catchRate:0):a.type==="fold"?-1.8:-.32;
            const ranks=street?percentile(board):null;
            let min=1,max=0;
            for(const r of rows){
              const likelihood=clamp(.5+(ranks?ranks.get(r.hand)-.5:r.rank-.5)*weight*.55,.06,.94);
              min=Math.min(min,likelihood);max=Math.max(max,likelihood);r.weight*=likelihood;
            }
            const next=normalize(rows);
            audit.push({type:"action",street:a.street,action:a.type,order,size,prior:last,likelihood:{min,max},posterior:next});
            last=next;
          }
          pot+=a.amount;order++;priorRaises+=Number(a.type==="raise");
        }
      }
      return {seat:p.seat,rows,initial,posterior:last,audit,samples:n,confidence:n>=config.min?"model":"low"};
    });
  }
  // Only normal public showdown seats are supplied to the frozen opportunity counters.
  function observe(saved,id,roster,record){
    if(!record?.id||record.sessionId!==id||record.finished!==true)throw Error("unsettled or wrong session");
    const folds=new Set(record.history.filter(a=>a.type==="fold").map(a=>a.seat));
    const shown=record.showdown?record.shown.map(({seat})=>{
      if(folds.has(seat))throw Error("folded seat");return {seat};
    }):[];
    return opponent.update(saved,id,roster,{handId:record.id,bb:record.bb,button:record.button,
      startStacks:record.startStacks,board:record.board,history:record.history,shown});
  }
  function diagnose(v,p,seed,{decision,version="v21",samples=48}={}){
    boundary(v);
    only(p,"role name roleName tendency ability appetite sizing");
    const start=performance.now(),cfg=profiles[p.role];
    const d=decision||base.decide(v,p,seed);
    const result={strategyVersion:version,modelSource:"heuristic",datasetId:"camp-battle",datasetVersion:version,
      selectedAction:{type:d.action.type,...(d.action.raiseTo!=null&&{raiseTo:d.action.raiseTo})},
      rangePriorSummary:[],rangePosteriorSummary:[],actionCandidates:[],reasonCodes:[],fallbackReason:null,
      sampleCount:0,effectiveSampleSize:0,computeTime:0};
    const finish=why=>({...result,fallbackReason:why,computeTime:performance.now()-start});
    if(!Number.isInteger(samples)||samples<16||samples>128)return finish("budget");
    if(!cfg||v.street==="preflop")return finish("heuristic-only");
    const c=prior.context(v),rs=ranges(v,p.role);
    if(!rs.length)return finish("empty-field");
    result.rangePriorSummary=rs.map(r=>({seat:r.seat,...r.initial}));
    result.rangePosteriorSummary=rs.map(r=>({seat:r.seat,...r.posterior,samples:r.samples,confidence:r.confidence}));
    result.effectiveSampleSize=Math.min(...rs.map(r=>r.posterior.ess));
    const rangesBySeat=Object.fromEntries(rs.map(r=>[r.seat,r.rows]));
    const branch=prior.layers(v,v.legal.callAmount);
    if(!branch.total)return finish("empty-pot");
    const draws=[];
    analysis.estimate(v,samples,seed,rangesBySeat,{pots:branch.pots,splitAwards:engine.splitAwards,onSample:s=>draws.push(s)});
    result.sampleCount=draws.length;
    const deals=new Map();
    function equity(pots){
      const key=pots.map(x=>x.amount+"/"+x.eligible.join()).join("|");
      if(deals.has(key))return deals.get(key);
      const total=sum(pots.map(x=>x.amount));
      let first=0,second=0;
      for(const strength of draws){
        let won=0;
        for(const pot of pots){
          const best=Math.max(...pot.eligible.map(i=>strength[i]));
          if(strength[v.seat]===best){
            const eligible=pot.eligible.filter(i=>strength[i]===best);
            won+=engine.splitAwards(pot.amount,eligible,v.button,v.players.length).find(x=>x.seat===v.seat).amount;
          }
        }
        const x=total?won/total:0;first+=x;second+=x*x;
      }
      const share=first/samples,out={share,error:Math.sqrt(Math.max(0,second/samples-share**2)/(samples-1))};
      deals.set(key,out);return out;
    }
    const showdown=equity(branch.pots),line=bluff.line(c),river=v.street==="river";
    const previous=river?texture.analyze(v.board.slice(0,4),v.hole,c.opponents):null;
    const missedDraw=!!previous&&previous.draw.effectiveOutsEstimate>0&&c.texture.category===0;
    const qualification=bluff.plan(c,{category:c.texture.category,strength:showdown.share},showdown.share);
    result.reasonCodes=[line,qualification?.strategyClass||"no-bluff-qualification",missedDraw?"missed-draw":"no-missed-draw"];
    result.features={showdownValue:showdown.share,missedDraw,blockValue:c.texture.blockers.strong,
      blockFolds:c.texture.blockers.folds,position:c.positionName,line,category:c.texture.category};
    const rows=result.actionCandidates;
    if(v.legal.fold)rows.push({action:"fold",ev:0,uncertainty:0,branches:null});
    rows.push({action:v.legal.check?"check":"call",ev:showdown.share*branch.total+branch.refund-v.legal.callAmount,
      uncertainty:showdown.error*branch.total,branches:null});
    const seat=v.players[v.seat],legal=v.legal;
    if(legal.canRaise){
      const targets=new Set([.33,.67,1].map(f=>clamp(v.currentBet+Math.round(f*(v.pot+legal.callAmount)),
        legal.minRaiseTo,legal.maxRaiseTo)));
      if(d.action.type==="raise")targets.add(d.action.raiseTo);
      const index=streets.indexOf(v.street)-1;
      for(const pressure of c.pressure){
        const r=v.reads?.[pressure.seat]?.[["foldFlop","foldTurn","foldRiver"][index]];
        const n=r?.samples||0;
        const priorFold=(profiles[v.roles?.[pressure.seat]]||profiles.standard).fold[index];
        pressure.foldShift=clamp(priorFold-profiles.standard.fold[index]+((r?.mean??priorFold)-priorFold)*n/(n+cfg.min),-.16,.16);
      }
      for(const target of targets){
        const fraction=(target-seat.streetBet)/Math.max(1,v.pot);
        const x=responses.evaluate(v,target,{probability:responses.probabilities(c,fraction,p.ability),
          equity,samples:Math.min(32,samples),seed,sampled:c.active>2});
        const mix=cfg.sizes[fraction<.5?0:fraction<.85?1:2];
        const credibility=line.includes("barrel")?cfg.barrel:line==="cbet"?cfg.cbet:cfg.checkRaise;
        const edge=(x.raiseEV-x.uncertainty)/Math.max(v.pot,1);
        rows.push({action:"raise",raiseTo:target,ev:x.raiseEV,uncertainty:x.uncertainty,
          branches:{fold:clamp(x.fold,0,1),call:clamp(x.call,0,1),raise:clamp(x.reraise,0,1)},foldEquity:clamp(x.fold,0,1),calledEquity:x.call?clamp(x.equity,0,1):null,
          raiseRisk:x.reraise,bluffEligible:!!qualification&&edge>0,
          rank:edge+.04*(c.texture.blockers.strong-c.texture.blockers.folds+credibility+mix+c.postPosition)-.1*showdown.share});
      }
    }
    rows.sort((a,b)=>(b.rank??b.ev/v.pot)-(a.rank??a.ev/v.pot));
    return finish(rs.every(r=>r.confidence==="low")?"low-sample-heuristic":null);
  }
  return Object.freeze({ranges,observe,diagnose,profiles});
}
const RangeLab=createRangeLab();
if(typeof module==="object")module.exports=RangeLab;
