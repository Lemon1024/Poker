/* Rank windows include the wheel. Outs are possibilities, never equity estimates. */
function createBattleTexture() {
  "use strict";
  const rank=c=>c>>2;
  const windows=Array.from({length:10},(_,i)=>Array.from({length:5},(_,j)=>(12+i+j)%13));
  function analyze(board,hole,count=1) {
    if (board.length<3) return {source:"unknown"};
    const ranks=new Set(board.map(rank)),all=new Set([...board,...hole]);
    const known=new Set([...all].map(rank)),prior=board.slice(0,-1);
    const suits=[0,1,2,3].map(i=>board.filter(x=>x%4===i).length);
    const maxSuit=Math.max(...suits),high=Math.max(...ranks),paired=ranks.size<board.length;
    const river=board.length===5,flop=board.length===3;
    const outs=new Set(),straight=new Set();
    let connected=0,backdoorStraight=false,backdoorFlush=false,flush=false,strong=0,folds=0;
    for (const w of windows) {
      const hits=w.filter(r=>ranks.has(r)).length;
      connected=Math.max(connected,hits);
      const missing=w.filter(r=>!known.has(r));
      if (hits>=3 && missing.length<=1 && w.some(r=>!ranks.has(r)&&known.has(r))) strong=Math.max(strong,.45);
      if (hits+missing.length===5) continue;
      if (flop && missing.length===2) backdoorStraight=true;
      if (!river && missing.length===1) straight.add(missing[0]);
    }
    if (windows.some(w=>w.every(r=>known.has(r)))) straight.clear();
    for (const r of straight) for(let i=0;i<4;i++) outs.add(4*r+i);
    for (let i=0;i<4;i++) {
      const own=hole.filter(x=>x%4===i);
      if (!own.length) continue;
      const total=suits[i]+own.length;
      if (flop && total===3) backdoorFlush=true;
      if (suits[i]>=3) {
        let nut=48+i;
        while(board.includes(nut)) nut-=4;
        if (own.includes(nut)) strong=1;
      }
      if (river && suits[i]===2 && prior.filter(c=>c%4===i).length===2) folds+=own.length*.65;
      if (!river && total===4) {
        flush=true;
        for(let c=i;c<52;c+=4) if(!all.has(c)) outs.add(c);
      }
    }
    const danger=connected>=4 || maxSuit>=4;
    const last=rank(board.at(-1)),completion=!flop && maxSuit>=3 && suits[board.at(-1)%4]===3;
    const scare=!flop && !danger && (last>=10 && last>Math.max(...prior.map(rank)) || completion);
    const wetness=Math.min(1,(maxSuit-1)*.24+Math.max(0,connected-2)*.26);
    const dirty=[...outs].filter(c=>ranks.has(rank(c))||suits[c%4]>=2&&hole.every(x=>x%4!==c%4)).length;
    const cleanOuts=(outs.size-.5*dirty)*(paired?.75:1)/(1+.17*(count-1));
    const kind=flush?(straight.size?"combo":"flush"):straight.size>1?"open-ended":straight.size?"gutshot":"none";
    return {source:"heuristic",high,paired,maxSuit,connected,wetness,scare,completion,danger,
      draw:{kind,outs:outs.size,cleanOuts,backdoorFlush,backdoorStraight,overcards:hole.filter(c=>rank(c)>high).length},
      blockers:{strong,folds:Math.min(1,folds)}};
  }
  return {analyze};
}
const BattleTexture=createBattleTexture();
if(typeof module!=="undefined" && module.exports) module.exports=BattleTexture;
