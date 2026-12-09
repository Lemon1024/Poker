const test=require("node:test"),assert=require("node:assert/strict");
const {quality,precisionQuality,needsExtension}=require("../tools/gate-ai-v22.cjs");
function result(){
  const groups={};
  for(const k of ["all","target/flopValue","target/turnValue","target/turnBarrel","target/riverValue","target/riverCatch",
    "table/6","table/9","stack/18","stack/40","stack/100","stack/160","risk/00",
    ...["standard","tag","lag","maniac","careful","caller"].map(x=>"role/"+x),
    ...[1,2,3,4,5,6].map(x=>"level/"+x)])
    groups[k]={pairs:10000,deltaBB100:1,ci95:[.1,2]};
  return {groups,baseline:{jamRate:.01,allinRate:.02},candidate:{jamRate:.01,allinRate:.02}};
}
test("independent gate requires two positive targets and rejects role, depth and high-level regressions",()=>{
  const s=result();
  assert.ok(Object.values(quality(s)).every(Boolean));
  for(const k of ["role/caller","stack/18","level/6","target/riverCatch"]){
    const t=result();t.groups[k].ci95=[-4,-1];
    assert.ok(!Object.values(quality(t)).every(Boolean),k);
  }
  for(const k of ["turnValue","turnBarrel","riverValue"])s.groups["target/"+k].ci95=[-1,1];
  assert.equal(quality(s).targets,false);
});
test("missing evidence, negative point estimate, lower bound and jam inflation cannot pass",()=>{
  for(const fn of [s=>delete s.groups["level/5"],s=>s.groups.all.deltaBB100=-.01,s=>s.groups.all.ci95=[-.251,2],
    s=>s.candidate.jamRate=.012,s=>s.candidate.allinRate=.022,s=>s.groups["risk/00"].deltaBB100=-1]){
    const s=result();fn(s);assert.ok(!Object.values(quality(s)).every(Boolean));
  }
});
test("a negative target in either precision check blocks a borderline release",()=>{
  const a=result(),b=result();
  a.groups["target/riverValue"].ci95=[-27,.09];
  assert.ok(quality(a).targets);
  assert.ok(precisionQuality(a.groups,b.groups));
  for(const g of [a.groups,b.groups]){
    g["target/riverValue"].ci95=[-27,-.01];
    assert.equal(precisionQuality(a.groups,b.groups),false);
    g["target/riverValue"].ci95=[-27,.09];
  }
  delete b.groups["role/caller"];
  assert.equal(precisionQuality(a.groups,b.groups),false);
});
test("river extension is reserved for an inconclusive first-bet interval",()=>{
  const s=result(),review={groups:{shadow:{ci95BB:[0,1]}}};
  assert.equal(needsExtension(s,review),false);
  s.groups["target/riverValue"].ci95=[-1,2];
  assert.equal(needsExtension(s,review),true);
  review.groups.shadow.ci95BB=[-2,-1];
  assert.equal(needsExtension(s,review),false);
  review.groups.shadow.ci95BB=[0,1];
  s.groups["target/riverValue"].ci95=[-2,-1];
  assert.equal(needsExtension(s,review),false);
});
