// Descriptive audit only. No policy inputs or gate decisions are written.
const fs=require("node:fs"),z=require("node:zlib"),assert=require("node:assert/strict");
const {digest,root,json}=require("../../tools/river-nodes-v22-r2.cjs");
const {interval}=require("../../tools/calibrate-river-response-v22-r2.cjs");
const source=require("./fixedConfirm-thin.json");
const bytes=fs.readFileSync(root+"nodes/fixedConfirm-thin.json.gz");
assert.equal(digest(bytes),source.sha256);
const rows=JSON.parse(z.gunzipSync(bytes)),groups={},samples={};
function add(k,r,a,b){
  const x=r.options[a],y=r.options[b];
  const d={block:r.block,delta:x.actual-y.actual};
  (groups[k]??=[]).push(d);
  samples[k]??={index:r.i,group:r.group,role:r.role,ip:r.ip,pot:r.pot,base:b,alternative:a,
    modeled:[y.ev,x.ev],realized:[y.actual,x.actual]};
}
for(const r of rows){
  const keys=Object.keys(r.options).map(Number).filter(n=>n>0&&!r.options[n].external);
  const b=r.r1,check=r.options[0];
  if(!keys.length)continue;
  const best=keys.reduce((a,k)=>r.options[k].ev>r.options[a].ev?k:a);
  const ev=r.options[best].ev-check.ev;
  if(r.made&&r.old==="bet-check"){
    add("old-check/"+r.group,r,0,r.v21);add("old-bettor/"+r.role,r,0,r.v21);
  }
  if(!r.made)continue;
  if(!b&&ev>0)add("positive-EV-but-checked",r,best,0);
  if(r.v21&&r.options[r.v21].ev<check.ev)add("negative-EV-v21-bet",r,0,r.v21);
  if(b&&r.options[b].ev<check.ev)add("negative-EV-r1-bet",r,0,b);
  if(b&&best!==b&&r.options[best].ev>r.options[b].ev)
    add(best>b?"larger-modeled-best":"smaller-modeled-best",r,best,b);
  add("best-vs-check/"+r.role,r,best,0);
  add("best-vs-check/"+(r.ip?"IP":"OOP"),r,best,0);
}
const slices=Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,{...interval(a,r=>r.delta),
  uncertain:a.length<100||new Set(a.map(x=>x.block)).size<20,example:samples[k]}]));
for(const k of ["negative-EV-r1-bet","negative-EV-v21-bet","larger-modeled-best","smaller-modeled-best",
  "positive-EV-but-checked"])slices[k]??={n:0,mean:null,ci95:null,uncertain:true};
json("counterfactual-results.json",{...source,slices,units:"BB per fixed decision; alternative minus base",
  description:"Only candidate predictions determine model-disagreement groups. Realized payouts never choose the best size."});
console.log(source.all.n,source.valueBetToCheck.n,Object.keys(slices).length);
