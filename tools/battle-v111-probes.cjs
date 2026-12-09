// Complement the mixed-hand buckets with per-class, same-state probes.
const fs=require("node:fs"),assert=require("node:assert/strict");
const {dealAt,legalDecision}=require("./calibrate_battle.cjs");
const E=require("../battle/engine.js"),before=require("../.work/v111/base/battle/bots.js"),after=require("../battle/bots.js");
const {score}=require("../web/equity.js")();
const {estimate}=require("../battle/review.js").createBattleAnalysis(score);
const result={seed:12112026,comparison:[],sampling:[]};
for(const n of [6,9])for(const depth of [18,100])for(const level of [1,2]){
 let h=E.startHand({stacks:Array(n).fill(depth*2),button:0,bb:2,sb:1,seed:result.seed,handId:"paired"});
 h=E.act(h,{type:"raise",raiseTo:6});
 if(level===2){
  h=E.act(h,{type:"raise",raiseTo:depth===18?16:22});
  while(h.actor!==3)h=E.act(h,{type:"fold"});
 }
 const view=E.view(h,h.actor);
 assert.ok(view.legal.canRaise);
 for(const [name,hole] of Object.entries({AA:[48,49],KK:[44,45],QQ:[40,41],AKs:[48,44],A5s:[48,12],KQo:[44,41],QTo:[40,35],"72o":[0,21]})){
  const v={...view,hole};
  const row={n,depth,level,name,trials:216,old:0,new:0,oldOnly:0,newOnly:0,jamOld:0,jamNew:0,callOld:0,callNew:0};
  for(let i=0;i<row.trials;i++){
   const trial=dealAt(result.seed,n,i),p=before.roster(i%6+1,n,trial.roster)[1+(i%(n-1))];
   const decisions=[before,after].map(policy=>policy.decide(v,p,trial.policy).action);
   assert.ok(decisions.every(a=>legalDecision(v.legal,a)));
   const [x,y]=decisions.map(a=>Number(a.type==="raise"));
   row.old+=x;row.new+=y;row.oldOnly+=x&&!y;row.newOnly+=y&&!x;
   row.jamOld+=Number(x&&decisions[0].raiseTo===v.legal.maxRaiseTo);
   row.jamNew+=Number(y&&decisions[1].raiseTo===v.legal.maxRaiseTo);
   row.callOld+=Number(decisions[0].type==="call");row.callNew+=Number(decisions[1].type==="call");
  }
  if(name==="72o")assert.equal(row.new,0);
  if(name==="AA"||name==="KK")assert.ok(row.new>0);
  result.comparison.push(row);
 }
}
// Synthetic posterior only: enumerate every legal weighted river combination,
// then check finite-sample error of the same sampler the risk model uses.
const v={board:[0,5,16,27,36],hole:[48,13],button:1,seat:0,players:[{contribution:50},{contribution:150}],legal:{callAmount:100}};
const unseen=Array.from({length:52},(_,i)=>i).filter(i=>!v.board.includes(i)&&!v.hole.includes(i));
const range=[];let sum=0,total=0;
for(const a of unseen)for(const b of unseen)if(b<a){
 const hand=[a,b],weight=a>>2===b>>2?4:1;
 range.push({hand,weight});
 sum+=weight*(1+Math.sign(score(v.hole,v.board)-score(hand,v.board)))/2;total+=weight;
}
for(const count of [64,96,144,512]){
 const deviations=[];
 for(let i=0;i<200;i++)deviations.push(estimate(v,count,dealAt(result.seed,6,i).policy,{1:range}).share-sum/total);
 const mean=a=>a.reduce((s,x)=>x+s,0)/a.length;
 result.sampling.push({count,combinations:range.length,seeds:200,exact:sum/total,bias:mean(deviations),
   rmse:Math.sqrt(mean(deviations.map(x=>x*x))),maxAbsError:Math.max(...deviations.map(Math.abs))});
}
fs.writeFileSync("reports/v11.1/probes.json",JSON.stringify(result,null,2));
console.log(result.sampling);
