/* Independent exact policy evaluator for the check / shove model.
 * Only check-check reaches another street. Carry each player's own check
 * likelihood separately so a best responder never conditions on its policy. */
'use strict';
const {cards,score} = require('../web/equity.js')();

module.exports = function evaluate(model,policy) {
  const {game,potBB:pot,stackBB:stack} = model;
  if ((model.playersEligibleForPot??2)!==2 || model.rake || model.sidePots?.length ||
      ![pot,stack].every(n=>Number.isFinite(n) && n>0)) throw Error('Expected two players, no rake, positive pot and stacks');
  function parse(list,n) {
    const ids=list.map(c=>cards.indexOf(c));
    if (ids.length!==n || new Set(ids).size!==n || ids.includes(-1)) throw Error('Invalid cards');
    return ids;
  }
  const flop=parse(model.board,3);
  const ranges=[game.oop_range,game.ip_range].map(rows=>{
    const used=new Set();
    return rows.map(({cards,weight})=>{
      const hand=parse(cards,2).sort((a,b)=>a-b), key=hand.join(' ');
      if (hand.some(c=>flop.includes(c)) || used.has(key) || !(weight>0 && weight<=1 && Number.isFinite(weight))) {
        throw Error('Invalid starting ranges');
      }
      used.add(key);
      return {hand,weight};
    });
  });
  const [oop,ip]=ranges, n=oop.length, m=ip.length, width=2*(n+m);
  if (policy.length < (53+52*52)*width) throw Error('Incomplete strategy');
  for (const p of policy) if (!Number.isFinite(p) || p<0 || p>1) throw Error('Invalid strategy');
  const deals=[];
  let total=0;
  for (let o=0;o<n;o++) for (let i=0;i<m;i++) {
    const privateCards=[...oop[o].hand,...ip[i].hand];
    if (new Set(privateCards).size<4) continue;
    const weight=oop[o].weight*ip[i].weight;
    total+=weight;
    deals.push({o,i,privateCards,weight,k:deals.length});
  }
  if (!total) throw Error('Empty joint support');
  for (const d of deals) d.weight/=total;
  const infos={};
  function add(index,reach,first,second) {
    const row=infos[index]??={reach:0,ev:[0,0]};
    row.reach+=reach;
    row.ev[0]+=first*reach;
    row.ev[1]+=second*reach;
  }

  // At each public board, compute four per-deal quantities:
  // all-in showdown share, fixed OOP payoff, OOP BR payoff, IP BR payoff.
  function node(board,slot,live,priorO,priorI,chance) {
    const b=width*slot, callI=b+n, betI=callI+m, callO=betI+m;
    const data=new Float64Array(deals.length*4);
    if (board.length===5) {
      const left=oop.map(h=>score(h.hand,board)), right=ip.map(h=>score(h.hand,board));
      for (const {o,i,k} of live) {
        const share=(1+Math.sign(left[o]-right[i]))/2;
        data[4*k]=share;
        data[4*k+1]=data[4*k+2]=share*pot;
        data[4*k+3]=(1-share)*pot;
      }
    } else {
      const nextO=priorO.map((p,o)=>p*(1-policy[b+o]));
      const nextI=priorI.map((p,i)=>p*(1-policy[betI+i]));
      const choices=52-4-board.length; // two private cards per player
      for (let c=0;c<52;c++) {
        if (board.includes(c)) continue;
        const eligible=live.filter(d=>!d.privateCards.includes(c));
        if (!eligible.length) continue;
        const childSlot=board.length===3 ? 1+c : 53+board[3]*52+c;
        const next=node([...board,c],childSlot,eligible,nextO,nextI,chance/choices);
        for (let j=0;j<data.length;j++) data[j]+=next[j]/choices;
      }
    }

    // First pick the best response when facing a shove. Weight by opponent
    // reach and chance only. The common public chance factor cancels.
    const callGainO=new Float64Array(n), callGainI=new Float64Array(m);
    for (const {o,i,k,weight} of live) {
      const win=data[4*k]*(pot+2*stack)-stack;
      callGainO[o]+=weight*priorI[i]*policy[betI+i]*win;
      callGainI[i]+=weight*priorO[o]*policy[b+o]*(pot-win);
    }
    // Then compare opening actions against the fixed opponent. A single
    // action must win the comparison across ALL hidden deals in the infoset.
    const betGainO=new Float64Array(n), betGainI=new Float64Array(m);
    for (const {o,i,k,weight} of live) {
      const j=4*k, win=data[j]*(pot+2*stack)-stack;
      const bo=policy[b+o], bi=policy[betI+i], co=policy[callO+o], ci=policy[callI+i];
      const bet0=(1-ci)*pot+ci*win, bet1=(1-co)*pot+co*(pot-win);
      const check0=(1-bi)*data[j+1]+bi*co*win;
      if (board.length<5) {
        const mass=weight*priorO[o]*priorI[i]*chance;
        add(b+o,mass,check0,bet0);
        add(callI+i,mass*bo,0,pot-win);
        add(betI+i,mass*(1-bo),pot-data[j+1],bet1);
        add(callO+o,mass*(1-bo)*bi,0,win);
      }
      const checkBest0=(1-bi)*data[j+2]+bi*(callGainO[o]>0?win:0);
      betGainO[o]+=weight*priorI[i]*(bet0-checkBest0);
      betGainI[i]+=weight*priorO[o]*(1-bo)*(bet1-data[j+3]);
      data[j+1]=(1-bo)*check0+bo*bet0;
      data[j+2]=checkBest0;
    }
    for (const {o,i,k} of live) {
      const j=4*k, win=data[j]*(pot+2*stack)-stack;
      const bo=policy[b+o], co=policy[callO+o], ci=policy[callI+i];
      if (betGainO[o]>0) data[j+2]=(1-ci)*pot+ci*win;
      const againstCheck=betGainI[i]>0?(1-co)*pot+co*(pot-win):data[j+3];
      data[j+3]=(1-bo)*againstCheck+bo*(callGainI[i]>0?pot-win:0);
    }
    return data;
  }
  const root=node(flop,0,deals,Array(n).fill(1),Array(m).fill(1),1);
  for (const row of Object.values(infos)) row.ev=row.ev.map(x=>row.reach ? x/row.reach : null);
  const expected=field=>deals.reduce((sum,d)=>sum+d.weight*root[d.k*4+field],0);
  const oopValue=expected(1);
  const rootEvBB=[oopValue,pot-oopValue], bestResponseBB=[expected(2),expected(3)];
  const gainsBB=bestResponseBB.map((v,i)=>Math.max(0,v-rootEvBB[i]));
  const nashConvBB=gainsBB[0]+gainsBB[1];
  return {exploitabilityBB:nashConvBB/2,nashConvBB,rootEvBB,bestResponseBB,gainsBB,infos,compatiblePairs:deals.length};
};
