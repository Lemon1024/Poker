const test=require("node:test"),assert=require("node:assert/strict");
const hand=require("../battle/river-hand-r2")();
const {reference}=require("../reports/ai-quality-v22-r2/domains.json");
const ids=s=>s.split(" ").map(x=>"23456789TJQKA".indexOf(x[0])*4+"cdhs".indexOf(x[1]));
const base=8192**2;
// Independent five-card rank from multiplicities and sorted ranks. Encode only
// at the boundary, to compare the full kicker order to the public score API.
function five(cards){
  const counts=Array(13).fill(0);
  for(const c of cards)counts[c>>2]++;
  const r=counts.map((n,i)=>i).filter(i=>counts[i]).sort((a,b)=>counts[b]-counts[a]||b-a);
  const flush=cards.every(x=>x%4===cards[0]%4);
  const straight=r.length===5?(r[0]-r[4]===4?r[0]+1:r.join()==="12,3,2,1,0"?4:0):0;
  const n=counts[r[0]],m=counts[r[1]];
  const category=flush&&straight?8:n===4?7:n===3&&m===2?6:flush?5:straight?4:n===3?3:n===2?m===2?2:1:0;
  const mask=a=>a.reduce((s,i)=>s+2**i,0);
  const k=category===2?2:n>1?1:0;
  return category*base+(straight||mask(r.slice(0,k))*8192+mask(r.slice(k)));
}
function check(h,b){
  const a=b.concat(h),row=hand(h,b),board=five(b);
  let best=0;
  for(let i=0;i<6;i++)for(let j=i+1;j<7;j++)best=Math.max(best,five(a.filter((_,k)=>k!==i&&k!==j)));
  assert.equal(row.heroBestRank,best);
  assert.equal(row.boardBestRank,board);
  assert.equal(row.improvesBoardHand,best>board);
  assert.equal(row.sharedBoard,best===board);
  assert.equal(row.handCategory,Math.floor(best/base));
  assert.deepEqual(row,hand(h.slice().reverse(),b.slice().reverse()));
  const perm=a.map(c=>c^3),other=hand(perm.slice(5),perm.slice(0,5));
  assert.equal(other.handRank,best);
  assert.equal(other.privateMadeHand,row.privateMadeHand);
  assert.equal(other.privateContribution.kickerImproved,row.privateContribution.kickerImproved);
  return row;
}
const cases=[
 ["Qs Qh Qd 7c 2d","As Kc",3,"k"],["Qs Qh Qd 7c 2d","9s 8c",3,"k"],["Qs Qh Qd Ac Kd","9s 8c",3,"s"],
 ["Qs Qh Qd 7c 2d","Qc 8d",7,"p"],["Qs Qh 7c 4h 2d","As Kc",1,"k"],["Qs Qh 7c 4h 2d","As 7s",2,"p"],
 ["Qs Qh 7c 4h 2d","2c 2s",6,"p"],["Qs Qh 7c 4h 2d","Qc Jc",3,"p"],
 ...["Ac Ks","As 2c","Qc 5s","7d 5s"].map((h,i)=>["Qs Qh 7c 7h 2d",h,i<2?2:6,i<2?"k":"p"]),
 ["2c 3d 4h 5s 6d","As Kd",4,"s"],["2c 3d 4h 5s 6d","7c Ad",4,"p"],
 ["2h 5h 7h 9h Jh","Ah 6c",5,"p"],["2h 5h 7h 9h Jh","As 6c",5,"s"],
 ["Th Jh Qh Kh Ah","As 6c",8,"s"],["Th Jh Qh Kh Ah","2s 3d",8,"s"],
 ["2c 3d 5h 7h 9c","3s 3h",3,"p"],["2c 3d 5h 7h 9c","2s 4d",1,"p"],
 ["2c 3d 5h 7h 9c","As 4d",4,"p"],["2c 3d 5h 7h 9c","As Qd",0,"h"],
 ["2c 3d 5h 7h 9c","5s 7s",2,"p"],["2c 3c 4c 5c 9h","As 6c",8,"p"],
 ["Qs Qh Qd Qc 3d","Ac As",7,"k"],["Qs Qh 7c 7h 2d","Tc Ts",2,"p"]
];
test("board strength, private formation, shared hands and kicker-only upgrades",()=>{
  for(const [b,h,c,kind] of cases){
    const r=check(ids(h),ids(b));
    assert.equal(r.handCategory,c,h);
    assert.equal(r.privateMadeHand,kind==="p",b+h);
    assert.equal(r.sharedBoard,kind==="s");
    assert.equal(r.privateContribution.kickerImproved,kind==="k");
    assert.equal(r.showdownValue.equity,null);
  }
  assert.throws(()=>hand([1,2],[2,3,4,5,6]));
  assert.throws(()=>hand([1,52],[2,3,4,5,6]));
});
test("20,000 full river comparisons against all 21 five-card subsets",()=>{
  let state=reference;
  const categories=Array(9).fill(0);
  for(let i=0;i<20000;i++){
    const deck=Array.from({length:52},(_,j)=>j);
    for(let j=0;j<7;j++){
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      const k=j+Math.floor((52-j)*state/2**32);
      [deck[j],deck[k]]=[deck[k],deck[j]];
    }
    categories[check(deck.slice(0,2),deck.slice(2,7)).handCategory]++;
  }
  if(process.env.R2_REFERENCE)require("node:fs").writeFileSync(process.env.R2_REFERENCE,JSON.stringify({
    reference,fixtures:cases.length,random:20000,subsets:420000,categories,permutations:20000+cases.length,mismatches:0},null,2));
});
