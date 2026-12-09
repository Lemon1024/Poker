// Read-only decomposition. Opportunities come from the baseline. The shadow
// keeps all actions before the Hero river decision and uses no private inputs.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const S=require("./simulate-ai-v22.cjs"),{interval}=require("./ai-simulation-metrics.cjs");
const {first}=require("./river-probe-v22.cjs");
function summarize(stage){
  assert.ok(S.revision);
  const list=S.tasks(stage),seed=S.seeds(list[0],0).sampling;
  if(list[0].seed===S.domains.confirmation||stage==="extension")S.freeze();
  const receipt=JSON.parse(fs.readFileSync(path.join(S.out,stage+"-receipt.json")));
  assert.equal(receipt.signature,S.signature);
  assert.equal(receipt.seed,list[0].seed);
  const hashes=[],groups={},payments={baseline:{},shadow:{}},firstChanges={};
  let index;
  function add(k,amount,estimate=null){
    const x=groups[k]??={n:0,sum:0,sq:0,blocks:[],est:0,count:0};
    const bb=amount/S.bb;
    x.n++;x.sum+=bb;x.sq+=bb*bb;
    if(estimate!=null){assert.ok(Number.isFinite(estimate));x.est+=estimate/S.bb;x.count++;}
    if(x.blocks.at(-1)?.index!==index)x.blocks.push({index,count:0,sum:0});
    const last=x.blocks.at(-1);last.count++;last.sum+=bb;
  }
  function bump(bucket,k){bucket[k]=(bucket[k]||0)+1;}
  for(const [j,c] of list.entries()){
    index=j;
    const data=S.load(c);hashes.push(data.sha256);
    for(const {a,b,river:r} of data.rows){
      const delta=a.net-b.net;
      const x=b.actions.find(first),y=a.actions.find(first);
      assert.equal(!!x,!!r);
      add("all",delta);
      if(y)add("candidateReached",delta);
      if(y&&!x)add("candidateOnly",delta);
      if(r){
        assert.equal(r.reached,!!y);
        add("opportunity",delta);add("shadow",r.net-b.net);add("route",a.net-r.net);
        add("reached/"+r.reached,delta);
        add("first/"+r.key,delta);
        if(!r.reached)add("missed/"+r.key,delta);
        const step=x.type==="raise"&&r.type==="raise"?
          (x.to===r.to?"same-size":x.to<r.to?"larger":"smaller"):x.type+"-"+r.type;
        add("shadow/"+step,r.net-b.net);
        add("strength/"+(x.relative<.65?"low":x.relative<.85?"mid":x.relative<.95?"high":"top")+"/"+step,r.net-b.net);
        add("players/"+x.players+"/"+step,r.net-b.net);
        add("price/"+(x.size==null?"check":x.size<=.5?"small":x.size<=.85?"mid":"large")+"/"+step,r.net-b.net);
        bump(payments.baseline,r.oldPaid);bump(payments.shadow,r.paid);
        bump(firstChanges,r.key);
      }
      let k=0;
      while(k<a.actions.length&&k<b.actions.length){
        const u=b.actions[k],v=a.actions[k];
        if(u.index!==v.index||u.street!==v.street)break;
        if(u.type!==v.type||u.to!==v.to){
          if(["turn","flop"].includes(v.street)){
            const transition=v.street+"/"+u.type+"-"+v.type;
            const tags=[transition,transition+"/"+u.kind];
            if(v.type==="fold"||u.type==="fold"){
              const detail=(u.made?"made":u.draw>=.1?"draw":"other")+"/"+(u.players===2?"hu":"multi");
              tags.push(transition+"/"+detail);
              tags.push(transition+"/"+detail+"/"+(u.price<.2?"cheap":u.price<.3?"mid":"large"));
            }
            for(const tag of tags){
              add("early/"+tag,delta);
              if(r)add("earlyOpportunity/"+tag,delta);
            }
          }
          break;
        }
        k++;
      }
      for(const v of a.actions){
        if(v.ifCall==null)continue;
        const choice=v.type,price=v.price<.2?"cheap":v.price<.3?"mid":"large",rank=v.relative<.6?"low":
          v.relative<.8?"mid":v.relative<.9?"high":"top";
        const tags=["any",choice,choice+"/category"+v.category,choice+"/price/"+price,
          choice+"/rank/"+rank,choice+"/turn/"+v.bettorOnTurn,choice+"/raises/"+v.raises,
          choice+"/pair"+v.category+"/"+rank,choice+"/pair"+v.category+"/"+price];
        for(const tag of tags)add("catch/"+tag,v.ifCall,v.callEV);
        if(v.referenceEV!=null){
          if(choice!=="raise"&&v.referenceType!=="raise"){
            const change=(+(choice==="call")-+(v.referenceType==="call"))*v.ifCall;
            add("matched/flatPolicy",change);
          }
          for(const key of ["all","original-"+v.referenceType,"revised-"+choice,"switch-"+v.referenceType+"-"+choice,
            "revised-"+choice+"/paired-"+v.paired]){
            add("matched/"+key+"/original",v.ifCall,v.referenceEV);
            add("matched/"+key+"/revised",v.ifCall,v.callEV);
            add("matched/"+key+"/originalBias",v.referenceEV-v.ifCall);
            add("matched/"+key+"/revisedBias",v.callEV-v.ifCall);
            add("matched/"+key+"/absoluteErrorChange",Math.abs(v.callEV-v.ifCall)-Math.abs(v.referenceEV-v.ifCall));
          }
        }
      }
    }
  }
  assert.equal(S.digest(JSON.stringify(hashes)),receipt.blocksHash);
  assert.equal(groups.all.n,receipt.pairs);
  const summarize=([k,g])=>{
    const {n,sum,sq,blocks,count,est}=g;
    const reps=stage==="extended"&&(["opportunity","shadow","route","catch/call","catch/fold","matched/flatPolicy"].includes(k)||
      /^matched\/(original|revised)-call\//.test(k))?10000:1000;
    const ci=interval(blocks,seed,reps);
    return [k,{n,blocks:blocks.length,meanBB:sum/n,sdBB:n>1?Math.sqrt(Math.max(0,(sq-sum*sum/n)/(n-1))):null,
      modelBB:count?est/count:null,ci95BB:ci?.map(v=>v/100)??null,replicates:reps,
      contributionBB100:/^(catch|matched)\//.test(k)?null:100*sum/(k==="all"||k.startsWith("candidate")||k.startsWith("early/")?groups.all.n:groups.opportunity.n)}];
  };
  const summary=Object.fromEntries(Object.entries(groups).map(summarize));
  const result={...receipt,unit:"BB per hand or hypothetical flat call",seedBootstrap:seed,payments,firstChanges,groups:summary};
  fs.writeFileSync(path.join(S.out,"river-"+stage+".json"),JSON.stringify(result,null,2));
  for(const k of ["all","opportunity","shadow","route","reached/false","catch/call","catch/fold"]){
    const g=summary[k];if(g)console.log(k,g.n,g.meanBB,g.ci95BB,g.modelBB);
  }
  console.log(payments);
}
if(require.main===module)summarize(process.argv[2]);
module.exports={summarize};
