// Post-hoc diagnostic of the fixed V2.1 river opportunity group.
// Stored histories include action types and seats but omit opponents' bet sizes.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const S=require("./simulate-ai-v22.cjs"),{interval}=require("./ai-simulation-metrics.cjs");
const first=x=>x.street==="river"&&x.first&&x.made;
function classify({a,b},x){
  const y=a.actions.find(first);
  if(!y)return "no-corresponding-opportunity";
  const before=(arm,i)=>JSON.stringify([arm.history.slice(0,i),
    arm.actions.filter(z=>z.index<i).map(z=>[z.index,z.type,z.to,z.stack])]);
  if(x.index!==y.index||x.stack!==y.stack||x.players!==y.players||before(b,x.index)!==before(a,y.index))
    return "earlier-divergence";
  if(x.type==="raise"&&y.type==="raise")return "bet/"+(x.to===y.to?"same":x.to>y.to?"smaller":"larger");
  return x.type+"-to-"+y.type;
}
function run(){
  S.freeze();
  const s=JSON.parse(fs.readFileSync(path.join(S.out,"simulation-summary.json")));
  const base=s.groups["target/riverValue"],hashes=[],map={};
  for(const [index,c] of S.tasks("extended").entries()){
    const data=S.load(c);hashes.push(data.sha256);
    for(const r of data.rows){
      const x=r.b.actions.find(first);
      if(!x)continue;
      const key=classify(r,x),g=map[key]??={pairs:0,sum:0,sq:0,blocks:[]};
      const delta=(r.a.net-r.b.net)/S.bb;
      g.pairs++;g.sum+=delta;g.sq+=delta*delta;
      if(g.blocks.at(-1)?.index!==index)g.blocks.push({index,count:0,sum:0});
      const t=g.blocks.at(-1);t.count++;t.sum+=delta;
    }
  }
  assert.equal(s.signature,S.signature);
  assert.equal(S.digest(JSON.stringify(hashes)),s.blocksHash);
  assert.equal(Object.values(map).reduce((n,v)=>n+v.pairs,0),base.pairs);
  assert.equal(Object.values(map).reduce((n,v)=>n+v.sum,0)*100/base.pairs,base.deltaBB100);
  const rows={};
  for(const [key,{pairs,sum,sq,blocks}] of Object.entries(map)){
    rows[key]={pairs,blocks:blocks.length,deltaBB100:sum*100/pairs,contributionBB100:sum*100/base.pairs,
      sdDeltaBB:pairs>1?Math.sqrt((sq-sum*sum/pairs)/(pairs-1)):null,ci95:interval(blocks,s.bootstrap.seed)};
  }
  const report={signature:s.signature,blocksHash:s.blocksHash,bootstrap:s.bootstrap,
    exploratory:true,group:"target/riverValue",pairs:base.pairs,deltaBB100:base.deltaBB100,rows};
  fs.writeFileSync(path.join(S.out,"river-attribution.json"),JSON.stringify(report,null,2));
  console.table(rows);
}
if(require.main===module)run();
