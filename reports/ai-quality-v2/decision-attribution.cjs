// Replay a systematic, outcome-blind sample of complete control tables.
// The alternative decision is diagnostic only and can never change the B rollout.
const S=require("../../tools/simulate-ai-population.cjs"),B=require("../../.work/ai-quality-v2-baseline/battle/bots");
const O=require("../../battle/opponent-model"),old=require("../../.work/ai-quality-v2-baseline/battle/opponent-model");
const E=require("../../battle/engine"),C=require("../../battle/bots"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const manifest=require("./simulation-standard.json");
const dir=path.join(__dirname,"blocks",manifest.signature.slice(0,16),String(manifest.seeds[0]));
function mix(x){
  x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);
  return (x^(x>>>16))>>>0;
}
const stats={hands:0,heroDecisions:0,changed:0,priorRaise:0,lost:0,added:0,byStreet:{},byDepth:{},byKind:{},reason:{},evidence:{}};
function count(map,key){map[key]=(map[key]||0)+1;}
for(const size of [6,9])for(const depth of [18,40,100,160]){
  for(const cycle of [3,22])for(let offset=1;offset<10;offset++){
    const j=cycle*10+offset,name=path.join(dir,size+"-"+depth,j+".json.gz");
    const block=JSON.parse(zlib.gunzipSync(fs.readFileSync(name)));
    const {config:c,rows}=block,{hero,roster}=c,id=[c.seed,c.cell,j].join("-");
    assert.notEqual(c.mode,"A");assert.equal(block.signature,manifest.signature);
    const stacks=Array(size).fill(depth*2);let prev=null,updated=null;
    for(const [i,r] of rows.entries()){
      const random=S.seeds(c,i),button=(i+j)%size,turns=new Uint8Array(size);
      let h=E.startHand({stacks,button,sb:1,bb:2,seed:random.deal,handId:id+"-"+i});
      const reads=old.read(prev,id,roster),publicReads=O.read(updated,id,roster);
      while(!h.finished){
        const seat=h.actor,profile=roster[seat];
        const seed=mix(random.decision^Math.imul(1+seat,0x9e3779b1)^Math.imul(++turns[seat],0x85ebca6b));
        const v=E.view(h,seat);
        const d=B.decide({...v,reads},profile,seed,{cacheSize:0});
        if(seat===hero){
          const x=C.decide({...v,reads:publicReads},profile,seed,{cacheSize:0});
          const g=x.diagnostic;
          stats.heroDecisions++;
          if(d.action.type!==x.action.type||d.action.raiseTo!==x.action.raiseTo)stats.changed++;
          if(d.action.type!=="raise"&&x.action.type==="raise")stats.added++;
          if(d.action.type==="raise")stats.priorRaise++;
          if(d.action.type==="raise"&&x.action.type!=="raise"){
            stats.lost++;
            count(stats.byStreet,h.street);count(stats.byDepth,depth);
            const kind=h.street==="preflop"?"preflop":d.basis.strategyClass;
            count(stats.byKind,kind);
            const choices=g.candidates.filter(a=>a.type==="raise");
            const best=choices.filter(a=>Number.isFinite(a.raiseEV)).sort((a,b)=>b.raiseEV-a.raiseEV)[0];
            count(stats.reason,best?.rejected||(!best?choices[0]?.rejected||"no candidate":"mixed out"));
            if(best&&v.legal.check){
              const q=stats.evidence[kind]??={n:0,positive:0,belowCheck:0,advantageBB:0,uncertaintyBB:0};
              const edge=best.raiseEV-g.share*g.projectedPot*g.realized;
              q.n++;q.positive+=+(best.raiseEV>0);q.belowCheck+=+(edge<0);
              q.advantageBB+=edge/2;q.uncertaintyBB+=best.uncertainty/2;
            }
          }
        }
        h=E.act(h,d.action);
      }
      S.verify(h);assert.equal(h.result.net[hero],r.b.net);stats.hands++;
      const record={handId:h.id,startStacks:stacks,bb:2,history:h.history,button,board:h.board,
        shown:h.result.shown.map(({seat})=>({seat}))};
      prev=old.update(prev,id,roster,record);updated=O.update(updated,id,roster,record);
    }
  }
  console.log(size,depth,stats.hands);
}
console.log(JSON.stringify(stats,null,2));
fs.writeFileSync(path.join(__dirname,"decision-attribution.json"),JSON.stringify(stats,null,2));
