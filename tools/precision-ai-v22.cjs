// Re-read the signed paired blocks, retaining each 50-hand cluster intact.
// No resampling of individual decision records or selection of bootstrap seeds.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const S=require("./simulate-ai-v22.cjs"),U=require("./supplement-ai-v22.cjs");
const {groups,targets}=require("./report-ai-v22.cjs"),{protectedGroups}=require("./gate-ai-v22.cjs");
const {interval}=require("./ai-simulation-metrics.cjs");
const read=file=>JSON.parse(fs.readFileSync(path.join(S.out,file)));
const keys=["all",...targets,...protectedGroups],replicates=10000;
const clusters=Object.fromEntries(keys.map(k=>[k,[]]));
function append(stage,list){
  const receipt=read(stage+"-receipt.json"),hashes=[];
  assert.equal(receipt.seed,list[0].seed);
  assert.equal(receipt.signature,S.signature);
  assert.equal(receipt.pairs,50*list.length);
  for(const c of list){
    const data=S.load(c),bucket={};
    hashes.push(data.sha256);
    for(const r of data.rows){
      const b=r.b.net/S.bb,a=r.a.net/S.bb;
      for(const k of groups(c,r)){
        if(!Object.hasOwn(clusters,k))continue;
        const v=bucket[k]??={count:0,sum:0,b:0,a:0,sq:0};
        v.count++;v.sum+=a-b;v.b+=b;v.a+=a;v.sq+=(a-b)**2;
      }
    }
    for(const [k,x] of Object.entries(bucket))clusters[k].push(x);
  }
  assert.equal(S.digest(JSON.stringify(hashes)),receipt.blocksHash);
  return receipt.blocksHash;
}
function summarize(seed){
  const result={};
  for(const [k,blocks] of Object.entries(clusters)){
    const total=field=>blocks.reduce((sum,x)=>sum+x[field],0);
    const pairs=total("count"),a=total("a"),b=total("b");
    result[k]={pairs,blocks:blocks.length,baselineBB100:100*b/pairs,candidateBB100:100*a/pairs,
      deltaBB100:100*(a-b)/pairs,sdDeltaBB:Math.sqrt((total("sq")-(a-b)**2/pairs)/(pairs-1)),
      ci95:interval(blocks,seed,replicates)};
  }
  return result;
}
function run(){
  if(S.revision)S.freeze();else U.pin();
  const list=S.tasks("extended"),seed=S.seeds(list[0],0).sampling;
  const extendedHash=append("extended",list),primary=summarize(seed);
  const original=read("simulation-summary.json");
  for(const k of keys){
    assert.equal(primary[k].pairs,original.groups[k].pairs);
    assert.equal(primary[k].deltaBB100,original.groups[k].deltaBB100);
  }
  console.log("extended",primary.all,primary["target/riverValue"]);
  const supplementHash=S.revision?append("extension",S.tasks("extension")):append("supplement",U.tasks());
  const pooled=summarize(seed);
  assert.equal(pooled.all.pairs,960000);
  const result={signature:S.signature,extendedHash,supplementHash,seed,replicates,unit:"paired 50-hand block",primary,pooled};
  fs.writeFileSync(path.join(S.out,"precision.json"),JSON.stringify(result,null,2));
  console.log("pooled",pooled.all,pooled["target/riverValue"]);
}
if(require.main===module)run();
