const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
process.env.POKER_VALUE_VARIANT="combined";
const S=require("../../tools/simulate-ai-population.cjs"),M=require("../../tools/ai-simulation-metrics.cjs");
const s=require("./simulation-extended.json"),g=s.groups.all;
assert.equal(s.signature,S.signature);
const risks={jam:"jams",allin:"allin"},blocks={jam:[],allin:[]};
const buckets={};
for(const seed of s.seeds)for(const size of [6,9])for(const depth of [18,40,100,160])for(let i=0;i<2000;i++){
  const {rows}=S.load(S.config(seed,size,depth,i));
  for(const [key,field] of Object.entries(risks)){
    const sum=rows.reduce((n,{b,c})=>n+c[field]-b[field],0);
    blocks[key].push({count:rows.length,sum});
  }
  for(const {b,c} of rows){
    const k=b.allin?(c.allin?"both":"B-only"):(c.allin?"candidate-only":"neither");
    const x=buckets[k]??={pairs:0,deltaBB:0};
    x.pairs++;x.deltaBB+=(c.net-b.net)/s.bb;
  }
}
const out={signature:S.signature,buckets};
for(const [k,field] of Object.entries(risks)){
  const delta=blocks[k].reduce((n,x)=>n+x.sum,0);
  assert.equal(delta,g.candidate[field]-g.baseline[field]);
  out[k]={deltaPP:delta*100/g.pairs,ci95pp:M.interval(blocks[k],s.bootstrap.seed)};
}
assert.equal(Object.values(buckets).reduce((n,x)=>n+x.pairs,0),g.pairs);
assert.equal(Object.values(buckets).reduce((n,x)=>n+x.deltaBB,0),(g.candidate.net-g.baseline.net)/s.bb);
console.log(out);
fs.writeFileSync(path.join(__dirname,"risk.json"),JSON.stringify(out,null,2));
