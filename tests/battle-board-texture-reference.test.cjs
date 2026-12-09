const assert=require("node:assert/strict"),test=require("node:test");
const T=require("../battle/board-texture");
const cards=s=>s.split(" ").map(x=>"23456789TJQKA".indexOf(x[0])*4+"cdhs".indexOf(x[1]));
// Independent five-card evaluator: sorting, multiplicities, and equality of suits.
// Keep the best straight and flush separately even if a better made hand exists.
function reference(xs) {
  let straight=-1,flush=-1,category=-1;
  for(let a=4;a<xs.length;a++)for(let b=3;b<a;b++)for(let c=2;c<b;c++)
    for(let d=1;d<c;d++)for(let e=0;e<d;e++){
      const h=[xs[a],xs[b],xs[c],xs[d],xs[e]];
      const r=h.map(x=>x>>2).sort((a,b)=>a-b);
      const f=h.every(x=>x%4===h[0]%4);
      const wheel=r.join(",")==="0,1,2,3,12";
      const run=wheel||r.every((x,i)=>x===r[0]+i);
      if(f)flush=Math.max(flush,r.reduce((s,x)=>s+2**x,0));
      if(run)straight=Math.max(straight,wheel?3:r[4]);
      const n=new Set(r).size;
      const cat=f&&run?8:r[0]===r[3]||r[1]===r[4]?7:n===2?6:f?5:run?4:
        r[0]===r[2]||r[1]===r[3]||r[2]===r[4]?3:n===3?2:n===4?1:0;
      category=Math.max(category,cat);
    }
  return {straight,flush,category};
}
test("20,000 legal boards vs independent best five, all next cards and suit permutations",()=>{
  let seed=471983,compared=0;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<20000;i++){
    const deck=Array.from({length:52},(_,n)=>n);
    for(let j=0;j<7;j++){const k=j+Math.floor(rand()*(52-j));[deck[j],deck[k]]=[deck[k],deck[j]];}
    const h=deck.slice(0,2),b=deck.slice(2,5+i%3),got=T.analyze(b,h);
    const now=reference(h.concat(b)),board=reference(b),outs=[];
    assert.equal(got.category,now.category);
    assert.equal(got.straightHigh,now.straight);
    assert.equal(got.flushMask,now.flush);
    assert.equal(got.boardStraightHigh,board.straight);
    assert.equal(got.boardFlushMask,board.flush);
    if(b.length<5)for(const x of deck.slice(b.length+2)){
      const next=reference(h.concat(b,x)),common=reference(b.concat(x));
      if((now.straight<0&&next.straight>common.straight)||(now.flush<0&&next.flush>common.flush))outs.push(x);
      compared++;
    }
    const sort=a=>a.slice().sort((x,y)=>x-y);
    assert.deepEqual(sort(got.draw.rawOuts),sort(outs));
    const perm=x=>(x&~3)+[2,0,3,1][x%4],t=T.analyze(b.map(perm),h.map(perm));
    assert.deepEqual(sort(t.draw.rawOuts),sort(outs.map(perm)));
    assert.deepEqual(t.blockers,got.blockers);
    assert.equal(t.draw.kind,got.draw.kind);
    assert.equal(t.category,got.category);
    assert.equal(t.flushTransition,got.flushTransition);
    if(b.length===5)assert.equal(got.draw.backdoorOuts.length,0);
  }
  console.log({boards:20000,compared});
});
test("flush transitions, board patterns and private straight high",()=>{
  const t=(b,h="Ah Ks")=>T.analyze(cards(b),cards(h));
  assert.equal(t("2h 5h 9h").completion,false);
  assert.equal(t("2h 5h 9d Th").flushTransition,"two-hole");
  assert.equal(t("2h 5h 9h Th").flushTransition,"one-hole");
  assert.equal(t("2h 5h 9h Th Qh").flushTransition,"board");
  assert.ok(t("2h 5h 9h Th Qh").flushMask>t("2h 5h 9h Th Qh").boardFlushMask);
  assert.ok(t("2h 5h 9h Th","Kh Js").higherFlushPossible);
  assert.equal(t("2h 5h 9h Th").higherFlushPossible,false);
  assert.equal(t("2s 3s 4d 5c 6c","7h 8h").straightHigh,6);
  assert.equal(t("2s 3s 4d 5c").straightHigh,3);
  assert.equal(t("Ts Js Qd","As Kh").straightHigh,12);
  assert.equal(t("3c 5d 6s","7h 9h").draw.kind,"double-gutshot");
  for(const [b,name] of [["2c 2d 3h","pair"],["2c 2d 2h","trips"],["2c 2d 3h 3s","two-pair"],["2c 2d 2h 2s","quads"]])
    assert.equal(t(b).pattern,name);
  assert.equal(t("Ts Js 2c","Qd Kh").draw.kind,"open-ended");
  assert.equal(t("Ah 5c 3d","8h 9h").blockers.nutFlush,0);
  const back=t("2h 6c 9d","Ah Kh").draw;
  assert.ok(back.backdoorFlush);
  assert.ok(back.backdoorOuts.some(([a,b])=>a%4===2&&b%4===2));
  assert.equal(new Set(back.backdoorOuts.map(x=>x.join())).size,back.backdoorOuts.length);
});
test("range-conditioned outs and actual blocked combinations",()=>{
  const b=cards("6h 7h Kc 2d"),h=cards("8h 9h");
  const vs=x=>T.analyze(b,h,x.length,{ranges:x.map(s=>[{hand:cards(s),weight:1}])}).draw;
  const top=vs(["Ks Kd"]),both=vs(["Ks Kd","Ah Qh"]);
  assert.ok(top.cleanOuts>both.cleanOuts);
  assert.ok(top.dirtyOuts.includes(cards("2h")[0]));
  assert.ok(both.dirtyOuts.includes(cards("3h")[0]));
  assert.equal(T.analyze(b,h).draw.cleanOutsSource,"heuristic");
  const blocked=cards("2h 5h 8h Jc Qs");
  const get=combo=>T.analyze(blocked,cards("Ah 3s"),1,{blockerRange:[{hand:cards(combo),weight:1}]}).blockers;
  assert.equal(get("Ah Kh").nutFlush,1);assert.equal(get("Ks Kd").nutFlush,0);
  assert.equal(T.analyze(cards("2h 5h 8d Jc Qs"),cards("Ah 3s")).blockers.nutFlush,0);
  assert.throws(()=>T.analyze(b,h,1,{ranges:[[{hand:h,weight:1}]]}));
});
test("physical blocker mass agrees with independently enumerated straight combos and busted draws",()=>{
  const b=cards("6c 7s 8d Ks 2d"),h=cards("9h 3h");
  const list=[];
  for(let a=0;a<52;a++)for(let c=0;c<a;c++)if(!b.includes(a)&&!b.includes(c))list.push({hand:[a,c],weight:1});
  const nut=list.filter(x=>reference(b.concat(x.hand)).straight===8);
  const blocked=nut.filter(x=>x.hand.some(y=>h.includes(y))).length;
  assert.equal(nut.length,16);
  assert.equal(T.analyze(b,h).blockers.straight,blocked/nut.length);
  assert.equal(T.analyze(b,h,1,{blockerRange:list}).blockers.straight,blocked/nut.length);
  const missed=T.analyze(cards("6c 7s Qd Ks 2d"),h,1,{blockerRange:[{hand:cards("9h 8h"),weight:1}]});
  assert.equal(missed.blockers.missedStraight,1);
});
test("uniform and explicit physical ranges agree on one-rank and suited blockers",()=>{
  for(const [board,hole] of [["Tc Jd Qh Ks 2c","Ac 3d"],["Tc Jd Qh Ks 2c","Ac Ad"],
      ["Tc Jd Qh Ks 2c","9d 6s"],["2h 5h 8h Jc Qs","Kh 3s"],["2h 5h 8h Jh Qs","Kh 3s"],
      ["2h 5h 8h Jh Qh","Ah 3s"],["Th Jh Qh Kh Ah","9h 3s"]]){
    const b=cards(board),h=cards(hole),list=[];
    for(let a=0;a<52;a++)for(let c=0;c<a;c++)if(!b.includes(a)&&!b.includes(c))list.push({hand:[a,c],weight:1});
    const x=T.analyze(b,h).blockers,y=T.analyze(b,h,1,{blockerRange:list}).blockers;
    for(const field of ["straight","nutFlush"])assert.ok(Math.abs(x[field]-y[field])<1e-12,board+" "+hole+" "+field);
    if(board.startsWith("Tc")){
      const nuts=list.filter(r=>reference(b.concat(r.hand)).straight===12);
      const blocked=nuts.filter(r=>r.hand.some(card=>h.includes(card))).length;
      assert.ok(Math.abs(x.straight-blocked/nuts.length)<1e-12);
    }
    if(board==="2h 5h 8h Jh Qh")assert.equal(x.nutFlush,1);
    if(board==="Th Jh Qh Kh Ah")assert.equal(x.nutFlush,0);
  }
});
