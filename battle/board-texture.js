/* Rank windows include the wheel. Outs are possibilities, never equity estimates. */
function createBattleTexture() {
  "use strict";
  const rank=c=>c>>2;
  const windows=Array.from({length:10},(_,i)=>Array.from({length:5},(_,j)=>(12+i+j)%13));
  const score=(typeof module!=="undefined"&&module.exports?require("../web/equity.js"):createPokerEngine)().score;
  const deck=Array.from({length:52},(_,i)=>i);
  const category=8192*8192;
  function flushMask(cards,s) {
    let mask=0,n=0;
    for(const c of cards) if(c%4===s){mask|=1<<rank(c);n++;}
    if(n<5)return -1;
    while(n-->5)mask&=mask-1;
    return mask;
  }
  function highStraight(rs) {
    for(let i=9;i>=0;i--)if(windows[i].every(r=>rs.has(r)))return i+3;
    return -1;
  }
  function valid(row) {
    return Array.isArray(row?.hand)&&row.hand.length===2&&row.hand[0]!==row.hand[1]&&
      row.hand.every(c=>Number.isInteger(c)&&c>=0&&c<52)&&Number.isFinite(row.weight)&&row.weight>0;
  }
  // Exact reference path for small, explicit, weighted ranges only. Condition on
  // mutually compatible tuples and each physical next card; ties split equity.
  function conditioned(board,hole,ranges,raw) {
    if(!ranges.length||ranges.length>8 || ranges.some(r=>!Array.isArray(r)||!r.length||!r.every(valid)) ||
       ranges.reduce((n,r)=>n*r.length,1)>256)throw Error("Invalid or excessive range");
    const used=new Set([...board,...hole]),hands=[],weights=new Float64Array(52),wins=new Float64Array(52);
    let total=0,sum=0;
    function deal(i,weight) {
      if(i<ranges.length){
        for(const row of ranges[i]){
          const [a,b]=row.hand;
          if(used.has(a)||used.has(b))continue;
          used.add(a);used.add(b);hands.push(row.hand);
          deal(i+1,weight*row.weight);
          used.delete(a);used.delete(b);hands.pop();
        }
        return;
      }
      function tally(next,run) {
        const mine=score(hole,run);
        let split=1;
        for(const other of hands) {
          const value=score(other,run);
          if(value>mine){split=Infinity;break;}
          if(value===mine)split++;
        }
        const earned=weight/split;
        weights[next]+=weight;wins[next]+=earned;total+=weight;sum+=earned;
      }
      for(const c of deck)if(!used.has(c)){
        if(board.length===4)tally(c,[...board,c]);
        else for(const d of deck)if(d!==c&&!used.has(d))tally(c,[...board,c,d]);
      }
    }
    deal(0,1);
    if(!Number.isFinite(total)||!total)throw Error("No compatible range");
    const equity=sum/total,cleanIds=[],dirtyOuts=[],unavailable=[],conditional={};
    for(const x of raw){
      if(!weights[x]){unavailable.push(x);continue;}
      const q=conditional[x]=wins[x]/weights[x];
      (q>equity+1e-12&&q>=1-1e-12?cleanIds:dirtyOuts).push(x);
    }
    return {equity,conditional,cleanIds,cleanOuts:cleanIds.length,dirtyOuts,unavailable,cleanOutsSource:"exact-conservative"};
  }

  // Count blockers in the counterfactual range *before* removing our two cards.
  function blockers(board,hole,suits,ranks,range) {
    const river=board.length===5;
    let nutFlush=0,straight=0,missed=0;
    const missing=windows.map(w=>w.filter(r=>!ranks.has(r)));
    const best=highStraight(ranks);
    const runs=missing.filter((m,i)=>i+3>best&&m.length<=2&&m.length);
    const nutRun=runs.at(-1);
    if(range&&(!Array.isArray(range)||range.length>1326||!range.every(valid)))throw Error("Bad blocker range");
    for(let s=0;s<4;s++) {
      const need=5-suits[s],miss=river&&suits[s]===2&&board[4]%4!==s;
      if(!miss && need>2)continue;
      const free=deck.filter(x=>x%4===s&&!board.includes(x));
      const nut=free.at(-1),held=hole.filter(x=>x%4===s).length;
      // The top unseen suited card must improve the board. A five-flush can
      // still be beaten, except when the board already locks the flush.
      if(!need&&(flushMask(board.concat(nut),s)<=flushMask(board,s)||Math.floor(score([],board)/category)===8))continue;
      if(!range){
        if(miss)missed+=1-(free.length-held)*(free.length-held-1)/(free.length*(free.length-1));
        else if(hole.includes(nut))nutFlush=1;
        else nutFlush=need===2?held/(free.length-1):hole.length/(51-board.length);
      } else {
        let mass=0,taken=0;
        for(const {hand,weight} of range){
          if(hand.some(c=>board.includes(c)))continue;
          const suited=hand.filter(c=>c%4===s).length;
          if(miss?suited!==2:suited<need||!hand.includes(nut))continue;
          mass+=weight;if(hand.some(c=>hole.includes(c)))taken+=weight;
        }
        if(miss)missed+=taken/(mass||1);else nutFlush=taken/(mass||1);
      }
    }
    if(nutRun) {
      if(range) {
        let mass=0,taken=0;
        for(const {hand,weight} of range)if(!hand.some(c=>board.includes(c))&&nutRun.every(r=>hand.some(c=>rank(c)===r))){
          mass+=weight;if(hand.some(c=>hole.includes(c)))taken+=weight;
        }
        straight=taken/(mass||1);
      } else {
        // Two missing ranks give 4 x 4 combos. For a single rank count
        // all hands containing at least one such card without double-counting pairs.
        if(nutRun.length===2)straight=1-nutRun.reduce((p,r)=>p*(4-hole.filter(c=>rank(c)===r).length)/4,1);
        else {
          const n=52-board.length,k=hole.filter(c=>rank(c)===nutRun[0]).length;
          // Removing Hero also removes off-rank kickers from eligible hands.
          const combos=(m,cards)=>m*(cards-m)+m*(m-1)/2;
          const total=combos(4,n);
          straight=(total-combos(4-k,n-hole.length))/total;
        }
      }
    }
    // Count busted two-card straight draws with no made pair on the river.
    let missedStraight=0;
    if(river) {
      const prior=new Set(board.slice(0,4).map(rank));
      const targets=new Set();
      for(const w of windows) {
        const m=w.filter(r=>!prior.has(r));
        if(m.length!==3)continue;
        for(const a of m)for(const b of m)if(a<b&&!ranks.has(a)&&!ranks.has(b)&&
            highStraight(new Set([...ranks,a,b]))<0)targets.add(a*13+b);
      }
      let mass=0,removed=0;
      if(range) {
        for(const {hand,weight} of range) {
          const [a,b]=hand.map(rank).sort((a,b)=>a-b);
          if(!targets.has(a*13+b))continue;
          mass+=weight;if(hand.some(x=>hole.includes(x)))removed+=weight;
        }
      } else for(const key of targets) {
        mass+=16;
        removed+=16-(4-hole.filter(x=>rank(x)===Math.floor(key/13)).length)*(4-hole.filter(x=>rank(x)===key%13).length);
      }
      missedStraight=removed/(mass||1);
      missed=Math.max(missed,missedStraight);
    }
    // A random kicker can remove a few combinations without blocking a key rank.
    const relevantRun=nutRun&&hole.some(x=>nutRun.includes(rank(x)));
    const relevantSuit=hole.some(x=>suits[x%4]>=3);
    return {nutFlush,straight,missedStraight,missed:Math.min(1,missed),
      strong:Math.max(relevantSuit?nutFlush:0,relevantRun?straight:0),
      folds:Math.min(1,missed*3)};
  }

  function analyze(board,hole,count=1,{ranges,blockerRange}={}) {
    if (board.length<3) return {source:"unknown"};
    const ranks=new Set(board.map(rank)),all=new Set([...board,...hole]);
    const known=new Set([...all].map(rank)),prior=board.slice(0,-1);
    const suits=[0,1,2,3].map(i=>board.filter(x=>x%4===i).length);
    const maxSuit=Math.max(...suits),high=Math.max(...ranks),paired=ranks.size<board.length;
    const river=board.length===5,flop=board.length===3;
    const outs=new Set(),straight=new Set();
    let connected=0,backdoorStraight=false,backdoorFlush=false,flush=false;
    const pairs=new Set();
    function backdoor(a,b) {pairs.add(Math.min(a,b)*52+Math.max(a,b));}
    const straightHigh=highStraight(known),boardStraightHigh=highStraight(ranks);
    for (const w of windows) {
      const hits=w.filter(r=>ranks.has(r)).length;
      connected=Math.max(connected,hits);
      const missing=w.filter(r=>!known.has(r));
      if (hits+missing.length===5) continue;
      if (flop && missing.length===2 && straightHigh<0) {
        backdoorStraight=true;
        for(let a=0;a<4;a++)for(let b=0;b<4;b++)backdoor(4*missing[0]+a,4*missing[1]+b);
      }
      if (!river && missing.length===1) straight.add(missing[0]);
    }
    if(straightHigh>=0)straight.clear();
    if(board.length===4)for(const r of straight) {
      if(highStraight(new Set([...known,r]))<=highStraight(new Set([...ranks,r])))straight.delete(r);
    }
    const open=straight.size>=2&&Array.from({length:9},(_,i)=>i).some(lo=>
      straight.has((lo+12)%13)&&straight.has(lo+4)&&[0,1,2,3].every(d=>known.has(lo+d)));
    for(const pair of pairs)if(straight.has(rank(Math.floor(pair/52)))||straight.has(rank(pair%52)))pairs.delete(pair);
    backdoorStraight=pairs.size>0;
    for (const r of straight) for(let i=0;i<4;i++) outs.add(4*r+i);
    for (let i=0;i<4;i++) {
      const own=hole.filter(x=>x%4===i);
      if (!own.length) continue;
      const total=suits[i]+own.length;
      if (flop && total===3) {
        backdoorFlush=true;
        for(let a=i;a<52;a+=4)if(!all.has(a))for(let b=i;b<a;b+=4)if(!all.has(b))backdoor(a,b);
      }
      if (!river && total===4) {
        flush=true;
        for(let c=i;c<52;c+=4) if(!all.has(c)) outs.add(c);
      }
    }
    const last=rank(board.at(-1)),lastSuit=suits[board.at(-1)%4];
    const flushTransition=flop?"none":({3:"two-hole",4:"one-hole",5:"board"})[lastSuit]??"none";
    const completion=flushTransition!=="none";
    const counts=[...ranks].map(r=>board.filter(c=>rank(c)===r).length).sort((a,b)=>b-a);
    const pattern=counts[0]===4?"quads":counts[0]===3?(counts[1]===2?"full-house":"trips"):
      counts[0]===2?(counts[1]===2?"two-pair":"pair"):"unpaired";
    const danger=connected>=4 || maxSuit>=4 || counts[0]>=3 || counts[1]===2;
    const suit=suits.indexOf(maxSuit);
    const made=flushMask([...all],suit),boardMade=flushMask(board,suit);
    const possible=deck.filter(c=>c%4===suit&&!all.has(c)).slice(-2);
    const higherFlushPossible=made>=0&&flushMask(board.concat(possible),suit)>made;
    const scare=!flop && !danger && (last>=10 && last>Math.max(...prior.map(rank)) || completion);
    const wetness=Math.min(1,(maxSuit-1)*.24+Math.max(0,connected-2)*.26);
    const dirty=[...outs].filter(c=>ranks.has(rank(c))||suits[c%4]>=2&&hole.every(x=>x%4!==c%4)).length;
    const effectiveOutsEstimate=(outs.size-.5*dirty)*(paired?.75:1)/(1+.17*(count-1));
    const rawOuts=[...outs].sort((a,b)=>a-b);
    const exact=ranges&&!river?conditioned(board,hole,ranges,rawOuts):null;
    const kind=flush?(straight.size?"combo":"flush"):straight.size>1?(open?"open-ended":"double-gutshot"):straight.size?"gutshot":"none";
    return {source:"heuristic",high,paired,maxSuit,connected,wetness,scare,completion,danger,
      pattern,flushTransition,straightHigh,boardStraightHigh,flushMask:made,boardFlushMask:boardMade,higherFlushPossible,
      category:Math.floor(score(hole,board)/category),
      // Legacy numeric alias is explicitly tagged. Strategy uses effectiveOutsEstimate.
      draw:{kind,outs:outs.size,rawOuts,effectiveOutsEstimate,cleanOuts:effectiveOutsEstimate,
        cleanOutsSource:river?"no-future":"heuristic",dirtyOuts:river?[]:null,...exact,
        backdoorOuts:Array.from(pairs,k=>[Math.floor(k/52),k%52]),backdoorFlush,backdoorStraight,
        overcards:hole.filter(c=>rank(c)>high).length},
      blockers:blockers(board,hole,suits,ranks,blockerRange)};
  }
  return {analyze};
}
const BattleTexture=createBattleTexture();
if(typeof module!=="undefined" && module.exports) module.exports=BattleTexture;
