// Re-evaluate fixed continuation values with exact integers, independently
// of DCFR, the BR walk and the question exporter. Only the hand scorer is shared.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {cards,score} = require('../web/equity.js')();
const ids = hand=>hand.map(c=>cards.indexOf(c));
const unit = 2n**256n;
const bits = x=>BigInt(x*Number(unit)); // throws on inexact scaling
const abs = n=>n<0n?-n:n;
const plus = ([a,b],[c,d])=>[a*d+b*c,b*d];
const times = ([a,b],[c,d])=>[a*c,b*d];
const zero = [0n,1n], one = [1n,1n];

function stats(questions,allowance=1e-9) {
  const result={questions:questions.length,actions:0,maxErrorAttoBB:0};
  function check(action,num,den,p) {
    assert.ok(den>0n);
    assert.equal(action.frequency,p);
    assert.equal(action.deltaBB,allowance);
    const diff=abs(bits(action.evBB)*den-num*unit);
    assert.ok(diff*BigInt(Math.round(1/allowance))<=den*unit,'EV exceeds numerical allowance');
    const ceiling=(diff*10n**18n+den*unit-1n)/(den*unit);
    result.maxErrorAttoBB=Math.max(result.maxErrorAttoBB,Number(ceiling));
    result.actions++;
  }
  function reach(q,num,den) {
    assert.ok(num>0n && den>0n);
    assert.ok(abs(bits(q.actualInfosetReach)*den-num*unit)*10n**12n<=unit*den,'reach mismatch');
  }
  return {result,check,reach};
}
function pairs(game) {
  const rows=[];
  game.oop_range.forEach((a,o)=>game.ip_range.forEach((b,i)=>{
    assert.equal(a.weight,1);
    assert.equal(b.weight,1);
    if (!a.cards.some(c=>b.cards.includes(c))) rows.push({hands:[a.cards,b.cards],o,i});
  }));
  return rows;
}

function auditRiver({model,questions,policy}) {
  const {game,bigBlindInModelUnits:bb}=model;
  const {result,check,reach}=stats(questions), deals=pairs(game), board=ids(model.board);
  const key=path=>path.join('/')||'root';
  for (const q of questions) {
    const hero=q.heroView==='OOP'?0:1, hand=q.heroCards.join(' ');
    const path=q.nodeId==='root'?[]:q.nodeId.split('/');
    assert.equal(path.length%2,hero);
    let mass=zero;
    const totals=q.actions.map(()=>zero);
    for (const {hands} of deals) {
      if (hands[hero].join(' ')!==hand) continue;
      const share=1+Math.sign(score(ids(hands[hero]),board)-score(ids(hands[1-hero]),board));
      function row(line) {
        const raw=policy[key(line)][hands[line.length%2].join(' ')];
        const den=Object.values(raw).reduce((sum,x)=>sum+bits(x),0n);
        return Object.fromEntries(Object.entries(raw).map(([id,p])=>[id,[bits(p),den]]));
      }
      const paid=[0,0];
      let weight=one;
      for (const [idx,action] of path.entries()) {
        weight=times(weight,row(path.slice(0,idx))[action]);
        if (action.includes(':')) paid[idx%2]=Number(action.split(':')[1]);
      }
      function value(line,action,contributions) {
        const player=line.length%2;
        const stakes=[...contributions];
        if (action==='call') stakes[player]=stakes[1-player];
        if (action==='fold' || action==='call' || (action==='check' && line.length)) {
          const fraction=action==='fold' ? 2*Number(player!==hero) : share;
          const payout=(game.root_pot+stakes[0]+stakes[1])*fraction;
          return [BigInt(payout-2*(stakes[hero]-paid[hero])),BigInt(2*bb)];
        }
        if (action.includes(':')) stakes[player]=Number(action.split(':')[1]);
        const next=[...line,action];
        return Object.entries(row(next)).reduce((sum,[id,p])=>plus(sum,times(p,value(next,id,stakes))),zero);
      }
      mass=plus(mass,weight);
      q.actions.forEach((a,j)=>{
        totals[j]=plus(totals[j],times(weight,value(path,a.rawActionIds[0],paid)));
      });
    }
    reach(q,mass[0],mass[1]*BigInt(deals.length));
    q.actions.forEach((a,j)=>check(a,totals[j][0]*mass[1],totals[j][1]*mass[0],policy[q.nodeId][hand][a.rawActionIds[0]]));
  }
  return result;
}
function readPolicy(policy,dir='.work/scenario-streets-cache/') {
  assert.match(policy.sha256,/^[a-f0-9]{64}$/);
  const bytes=fs.readFileSync(dir+policy.sha256+'.f64');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),policy.sha256);
  assert.equal(bytes.length,8*policy.length);
  return Float64Array.from({length:policy.length},(_,i)=>bytes.readDoubleLE(8*i));
}

function auditStreets({model,questions,policy},raw=readPolicy(policy)) {
  const {result,check,reach}=stats(questions), deals=pairs(model.game);
  const {oop_range:oop,ip_range:ip}=model.game,n=oop.length,m=ip.length,width=2*(n+m);
  // Scale only if every stored Float64 probability is exactly representable.
  const D=2n**96n, p=Array.from(raw,x=>BigInt(x*Number(D)));
  const pot=BigInt(model.potBB*4),stack=BigInt(model.stackBB*4);
  const flop=ids(model.board), turn=cards.indexOf(model.turn);
  const rows=new Map();
  for (const {hands,o,i} of deals) {
    const [a,b]=hands.map(ids), deck=cards.map((_,j)=>j).filter(c=>![...flop,...a,...b].includes(c));
    assert.equal(deck.length,45);
    const prior=(D-p[o])*(D-p[n+m+i]);
    // Fixed-value rollback, all amounts in quarter BB. Denominator scale
    // applies equally to showdown return and the result after both checks.
    function stage(slot,called,next,scale,exported) {
      const start=slot*width, x=start+o, y=start+n+i, z=start+n+m+i, w=start+n+2*m+o;
      const A=p[x],B=p[y],C=p[z],E=p[w], total=pot*scale;
      const oq0=(D-C)*next*D+C*E*called, oq1=((D-B)*total+B*called)*D;
      if (exported) {
        const base=slot?prior:1n;
        function add(idx,mass,first,second) {
          const r=rows.get(idx) || {mass:0n,v:[0n,0n],scale:scale*D*D};
          r.mass+=mass;
          r.v[0]+=first*mass;
          r.v[1]+=second*mass;
          rows.set(idx,r);
        }
        add(x,base*D*D,oq0,oq1);
        add(y,base*A*D,0n,(total-called)*D*D);
        add(z,base*(D-A)*D,(total-next)*D*D,((D-E)*total+E*(total-called))*D);
        add(w,base*(D-A)*C,0n,called*D*D);
      }
      return (D-A)*oq0+A*oq1;
    }
    let flopCall=0n,flopNext=0n;
    const turnScale=44n*D**3n;
    for (const t of deck) {
      let turnCall=0n,turnNext=0n;
      for (const r of deck) if (r!==t) {
        const board=[...flop,t,r];
        const sign=Math.sign(score(a,board)-score(b,board));
        const share=BigInt(1+sign), win=(pot+2n*stack)*share/2n-stack;
        turnCall+=win;
        turnNext+=stage(53+52*t+r,win,pot*share/2n,1n,false);
      }
      flopCall+=turnCall;
      flopNext+=stage(1+t,turnCall*D**3n,turnNext,turnScale,t===turn);
    }
    stage(0,flopCall*D**6n,flopNext,45n*turnScale*D**3n,true);
  }
  for (const q of questions) {
    const later=q.street==='turn',base=later?(turn+1)*width:0;
    const side=q.heroView==='OOP'?oop:ip;
    const index=side.findIndex(h=>h.cards.join(' ')===q.heroCards.join(' '));
    assert.ok(index>=0);
    const offset={root:0,bet:n,check:n+m,'check/bet':n+2*m}[q.nodeId.replace(/^xx\/[2-9TJQKA][cdhs]\//,'')];
    const idx=base+offset+index,r=rows.get(idx);
    reach(q,r.mass,BigInt(deals.length)*D*D*(later?45n*D*D:1n));
    q.actions.forEach((action,j)=>check(action,r.v[j],r.mass*r.scale*4n,j?raw[idx]:1-raw[idx]));
  }
  return result;
}

// Reconstruct the linear policy independently from the three classes of
// flop continuation and two classes of turn continuation. No solver nodes.
function auditLines({model,questions,policy},raw=readPolicy(policy,'.work/scenario-lines/')) {
  const {result,check,reach}=stats(questions,1e-8);
  const deals=pairs(model.game), flop=ids(model.board);
  const n=model.game.oop_range.length,m=model.game.ip_range.length;
  const deck=cards.map((_,j)=>j).filter(c=>!flop.includes(c));
  const plays=new Map();
  let pos=0;
  function register(key,count,width=2) {
    const rows=[];
    for (let j=0;j<count;j++) {
      const row=Array.from(raw.subarray(pos,pos+width));
      assert.ok(row.every(x=>x>=0 && x<=1) && Math.abs(row.reduce((a,b)=>a+b,0)-1)<1e-12);
      rows.push(row);
      pos+=width;
    }
    plays.set(key,rows);
  }
  function street(key) {
    register(key+'/defence',n);
    register(key+'/open',m);
  }
  const alive=deals.map(({hands})=>deck.filter(c=>!hands.flat().includes(cards[c])));
  for (const line of ['b','r','x']) {
    for (const t of deck) if (alive.some(cs=>cs.includes(t))) {
      for(const action of ['b','x']) for (const r of deck) {
        if(t!==r && alive.some(cs=>cs.includes(t)&&cs.includes(r))) street([line+action,cards[t],cards[r]].join('/'));
      }
      street(line+'/'+cards[t]);
    }
    if (line==='r') register('raise',m);
  }
  register('defence',n,3);
  register('open',m);
  assert.equal(pos,raw.length);

  const D=2n**128n;
  const row=(key,index)=>plays.get(key)[index].map(x=>BigInt(x*Number(D)));
  // Both exported histories have already paid 5 BB on each side:
  // 5 on the flop (T08), or 2 on the flop plus 3 on the turn (R07).
  const P=BigInt((model.potBB+10)*4), S=BigInt((model.stackBB-5)*4), B=12n;
  for (const q of questions) {
    const turn=q.street==='turn', oop=q.heroView==='OOP';
    const [t,r]=q.board.slice(3);
    const key=turn?'r/'+t:'bb/'+t+'/'+r;
    assert.deepEqual(q.topics,[turn?'T08':'R07']);
    assert.deepEqual(q.board.slice(0,3),model.board);
    assert.equal(q.nodeId,key+(oop?'/defence':'/open'));
    assert.equal(q.callBB,oop?(turn?3:Number(S)/4):0);
    assert.equal(q.potBB,Number(P)/4+q.callBB);
    assert.equal(q.ownBB,Number(S)/4);
    assert.equal(q.otherBB,q.ownBB-q.callBB);
    const values=[0n,0n], scale=turn?44n*D**3n:1n;
    let mass=0n,probs;
    for (const [j,{hands,o,i}] of deals.entries()) {
      if (hands[oop?0:1].join(' ')!==q.heroCards.join(' ') ||
          !q.board.slice(3).every(c=>alive[j].includes(cards.indexOf(c)))) continue;
      probs=plays.get(q.nodeId)[oop?o:i];
      const a=ids(hands[0]),b=ids(hands[1]);
      function share(river) {
        const board=[...flop,cards.indexOf(t),cards.indexOf(river)];
        return BigInt(1+Math.sign(score(a,board)-score(b,board)));
      }
      let w=row('open',i)[1];
      if (!turn) {
        w*=row('defence',o)[1]*row('b/'+t+'/open',i)[1]*row('b/'+t+'/defence',o)[1]*row(key+'/open',i)[1];
        values[1]+=w*(share(r)*(P+2n*S)/2n-S);
      } else {
        w*=row('defence',o)[2]*row('raise',i)[1];
        if (oop) w*=row(key+'/open',i)[1];
        // Rebuild both possible future pots and enumerate all 44 rivers.
        for (const card of alive[j]) if (cards[card]!==t) {
          const f=share(cards[card]);
          function future(called) {
            const prefix=(called?'rb/':'rx/')+t+'/'+cards[card];
            const pot=P+(called?2n*B:0n), left=S-(called?B:0n);
            const [check,bet]=row(prefix+'/open',i), [fold,call]=row(prefix+'/defence',o);
            const payout=(oop?f:2n-f)*(pot+2n*left)/2n-left;
            return check*D*(oop?f:2n-f)*pot/2n+bet*(call*payout+(oop?0n:fold*pot));
          }
          const afterCall=future(true)-B*D*D;
          if (oop) values[1]+=w*D*afterCall;
          else {
            const [fold,call]=row(key+'/defence',o);
            values[0]+=w*D*future(false);
            values[1]+=w*(fold*P*D*D+call*afterCall);
          }
        }
      }
      mass+=w;
    }
    const chance=BigInt(deals.length)*45n*(turn?1n:44n);
    reach(q,mass,chance*D**(turn?(oop?4n:3n):5n));
    q.actions.forEach((a,j)=>check(a,values[j],4n*mass*scale,probs[j]));
  }
  return result;
}

module.exports={auditRiver,auditStreets,auditLines};
if (require.main===module) {
  const report={};
  for (const [name,audit] of [['river',auditRiver],['streets',auditStreets],['lines',auditLines]]) {
    const data=JSON.parse(fs.readFileSync('.work/scenario-'+name+'.json','utf8'));
    const results=data.map(record=>audit(record));
    report[name]={models:data.length,questions:results.reduce((s,r)=>s+r.questions,0),
      actions:results.reduce((s,r)=>s+r.actions,0),maxErrorAttoBB:Math.max(...results.map(r=>r.maxErrorAttoBB))};
    console.log(name,report[name]);
  }
  fs.mkdirSync('reports/scenario-training',{recursive:true});
  fs.writeFileSync('reports/scenario-training/fixed-policy-audit.json',JSON.stringify(report,null,2)+'\n');
}
