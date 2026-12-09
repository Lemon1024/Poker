// Read-only reduction of signed blocks. All grouping is at the paired hand
// level except explicitly labelled descriptive decision metrics.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const S=require("./simulate-ai-v22.cjs"),{interval,ratio}=require("./ai-simulation-metrics.cjs");
const {out,bb}=S,read=f=>JSON.parse(fs.readFileSync(path.join(out,f)));
const write=(f,x)=>fs.writeFileSync(path.join(out,f),typeof x==="string"?x:JSON.stringify(x,null,2));
const targets=["turnValue","turnBarrel","riverValue","riverCatch"].map(x=>"target/"+x);
const protectedGroups=["target/flopValue","table/6","table/9",...[18,40,100,160].map(n=>"stack/"+n),
  ...["standard","tag","lag","careful","caller","maniac"].map(x=>"role/"+x),...[1,2,3,4,5,6].map(n=>"level/"+n)];
const sd=(n,sum,sq)=>n<2?null:Math.sqrt(Math.max(0,(sq-sum*sum/n)/(n-1)));
function add(t,k,n=1){t[k]=(t[k]||0)+n;}
function merge(a,b){
  for(const [k,v] of Object.entries(b))if(typeof v==="number")add(a,k,v);else merge(a[k]??={},v);
}
function groups(c,r){
  const pos=(c.hero-r.button+c.size)%c.size;
  const name=(c.size===6?["BTN","SB","BB","UTG","HJ","CO"]:["BTN","SB","BB","UTG","UTG+1","UTG+2","LJ","HJ","CO"])[pos];
  const keys=new Set(["all","cell/"+c.size+"-"+c.depth,"stack/"+c.depth,"table/"+c.size,
    "mode/"+c.mode,"role/"+c.role,"level/"+c.level,"seat/"+c.hero,"position/"+name,"field/"+c.field]);
  if(c.mode==="C")keys.add("fixed/"+c.field);
  for(const x of r.b.actions){
    keys.add("street/"+x.street);
    if(x.street!=="preflop")keys.add("pot/"+(x.players>=4?"4+":x.players));
    if(x.first&&x.made&&x.street!=="preflop")keys.add("target/"+x.street+"Value");
    if(x.barrel)keys.add("target/turnBarrel");
    if(x.catch)keys.add("target/riverCatch");
  }
  return keys;
}
function behavior(t,c,row,r){
  const pre=r.actions.filter(x=>x.street==="preflop");
  const vpip=pre.some(x=>x.type==="raise"||x.type==="call"),pfr=pre.some(x=>x.type==="raise");
  const saw=r.show||r.actions.some(x=>x.street!=="preflop");
  add(t,"hands");add(t,"vpip",+vpip);add(t,"pfr",+pfr);add(t,"sawFlop",+saw);
  add(t,"wtsd",+r.show);add(t,"wwsf",+(saw&&r.net>0));
  const jam=r.actions.some(x=>x.jam),allin=jam||r.actions.some(x=>x.allin);
  add(t,"jam",+jam);add(t,"allin",+allin);
  const byStreet=t.streets??={};
  for(const x of r.actions){
    const st=byStreet[x.street]??={sizes:{}};
    add(st,"decisions");add(st,"raises",+(x.type==="raise"));
    add(st,"bluffs",+x.kind.endsWith("bluff"));
    if(x.type==="raise"){
      const bucket=x.jam?"jam":x.size<=.41?"<=0.41":x.size<=.58?"0.41-0.58":x.size<=.71?"0.58-0.71":
        x.size<=.87?"0.71-0.87":x.size<=1.01?"0.87-1.01":"overbet";
      add(st.sizes,bucket);
    }
    if(!["preflop","flop"].includes(x.street))continue;
    const prior=r.history.slice(0,x.index),raises=prior.filter(a=>a[0]===x.street&&a[2]==="raise");
    if(raises.length!==1||raises[0][1]===c.hero)continue;
    if(x.street==="preflop"){
      if(x.canRaise){add(t,"threeOpp");add(t,"three",+(x.type==="raise"));}
      const pos=s=>(s-row.button+c.size)%c.size;
      if([1,2].includes(pos(c.hero))&&[0,1,c.size-1].includes(pos(raises[0][1]))&&
        !prior.slice(0,prior.indexOf(raises[0])).some(a=>a[2]==="call")){
        add(t,"stealOpp");add(t,"foldSteal",+(x.type==="fold"));
      }
    }else if(prior.findLast(a=>a[0]==="preflop"&&a[2]==="raise")?.[1]===raises[0][1]){
      add(t,"cbetOpp");add(t,"foldCbet",+(x.type==="fold"));
    }
  }
  return allin;
}
function rates(t){
  for(const s of Object.values(t.streets)){
    s.betRate=ratio(s.raises,s.decisions);s.bluffRate=ratio(s.bluffs,s.decisions);
    s.sizeRate=Object.fromEntries(Object.entries(s.sizes).map(([k,n])=>[k,n/s.decisions]));
  }
  return {...t,VPIP:t.vpip/t.hands,PFR:t.pfr/t.hands,threeBet:ratio(t.three,t.threeOpp),
    foldToSteal:ratio(t.foldSteal,t.stealOpp),foldToCbet:ratio(t.foldCbet,t.cbetOpp),
    WTSD:ratio(t.wtsd,t.sawFlop),WWSF:ratio(t.wwsf,t.sawFlop),allinRate:t.allin/t.hands,jamRate:t.jam/t.hands};
}
function record(map,key,cluster,b,a,model=null){
  const g=map[key]??={n:0,b:0,a:0,bb:0,aa:0,dd:0,blocks:[],est:0,known:0};
  g.n++;g.b+=b;g.a+=a;g.bb+=b*b;g.aa+=a*a;g.dd+=(a-b)**2;
  if(model!=null){g.est+=model;g.known++;}
  let last=g.blocks.at(-1);
  if(!last||last.cluster!==cluster){
    last={cluster,count:0,sum:0,b:0,a:0};g.blocks.push(last);
  }
  last.count++;last.sum+=a-b;last.b+=b;last.a+=a;
}
function reduce(stage){
  const supplement=stage==="supplement"?require("./supplement-ai-v22.cjs"):null;
  if(supplement)supplement.pin();
  const receipt=read(stage+"-receipt.json"),list=supplement?supplement.tasks():S.tasks(stage);
  assert.equal(receipt.signature,S.signature);
  assert.equal(receipt.seed,list[0].seed);
  if(receipt.seed===S.domains.confirmation||stage==="extension")S.freeze();
  const seed=S.seeds(list[0],0).sampling,hashes=[],deals=new Set();
  const pairs={},changes={},actions={},stats={solverHits:0,budget:0,fallback:0},behaviorCounts={baseline:{},candidate:{}};
  const guard={validatedHands:0,accepted:0,illegal:0,chipErrors:0,refundErrors:0,sidePotErrors:0,
    unfinished:0,projectionErrors:0,duplicateDeals:0},replayed=[];
  for(const [j,c] of list.entries()){
    const b=S.load(c);
    hashes.push(b.sha256);merge(stats,b.stats);
    if(c.index===Math.floor(list.length/8*.73)){
      const replay=S.block(c);
      assert.equal(replay.sha256,b.sha256);
      replayed.push({cell:c.cell,index:c.index,sha256:b.sha256});
    }
    for(const [i,r] of b.rows.entries()){
      const {deal}=S.seeds(c,i);
      assert.ok(!deals.has(deal));deals.add(deal);
      const netB=r.b.net/bb,netA=r.a.net/bb;
      const keys=groups(c,r),risk=[];
      for(const [arm,x] of [["baseline",r.b],["candidate",r.a]]){
        assert.ok(x.checked&&x.history.length===x.decisions+2&&Number.isSafeInteger(x.net));
        assert.ok(x.net>=-c.depth*bb&&x.net<=(c.size-1)*c.depth*bb);
        guard.validatedHands++;guard.accepted+=x.decisions;
        risk.push(+behavior(behaviorCounts[arm],c,r,x));
        for(const act of x.actions){
          const profit=(c.depth*bb+x.net-act.stack)/bb;
          const kind=act.street==="preflop"?"pre-"+act.type:act.type==="check"?"check":act.kind;
          const tags=[kind,kind+"/"+act.street];
          if(act.line&&act.type==="raise")tags.push("line/"+act.line);
          if(act.street==="river"&&act.line?.includes("barrel"))tags.push("river-barrels");
          if(act.catch&&act.type==="call")tags.push("pair-facing-bet-call");
          for(const tag of tags)record(actions,arm+"/"+tag,j,0,profit,act.ev==null?null:act.ev/bb);
        }
      }
      keys.add("risk/"+risk.join(""));
      for(const key of keys)record(pairs,key,j,netB,netA);
      // Descriptive first change in Hero's action sequence. Prior bets and
      // reads can still differ between arms after public learning diverges.
      const a=r.a.actions,b=r.b.actions;
      let k=0;
      while(k<Math.min(a.length,b.length)&&a[k].index===b[k].index&&a[k].type===b[k].type&&a[k].to===b[k].to)k++;
      const tag=k===a.length&&k===b.length?"same-hero-actions":
        !a[k]||!b[k]||a[k].index!==b[k].index||a[k].street!==b[k].street?"different-opportunity":
        a[k].street+"/"+b[k].type+"→"+a[k].type+"/"+a[k].kind;
      record(changes,tag,j,netB,netA);
    }
  }
  assert.equal(S.digest(JSON.stringify(hashes)),receipt.blocksHash);
  assert.equal(deals.size,receipt.pairs);assert.equal(guard.validatedHands,receipt.pairs*2);
  assert.equal(replayed.length,8);
  const precise=S.revision&&stage==="extended"?new Set(["all",...targets,...protectedGroups]):new Set();
  function summarize(g,replicates=1000){
    const {n,a,b,blocks}=g,ci95=interval(blocks,seed,replicates);
    const arm=(key,sum,sq)=>({netChips:sum*bb,bb100:sum*100/n,sdBB:sd(n,sum,sq),
      ci95:interval(blocks.map(x=>({sum:x[key],count:x.count})),seed)});
    return {pairs:n,blocks:blocks.length,baseline:arm("b",b,g.bb),candidate:arm("a",a,g.aa),
      deltaBB100:100*(a-b)/n,sdDeltaBB:sd(n,a-b,g.dd),ci95,
      evidence:!ci95?"insufficient":ci95[0]>0?"positive":ci95[1]<0?"negative":"uncertain"};
  }
  for(const [k,g] of Object.entries(pairs))pairs[k]=summarize(g,precise.has(k)?10000:1000);
  for(const [k,g] of Object.entries(changes))changes[k]={...summarize(g),contributionBB100:100*(g.a-g.b)/receipt.pairs};
  for(const [k,g] of Object.entries(actions)){
    actions[k]={decisions:g.n,blocks:g.blocks.length,realizedBB:g.a/g.n,sdBB:sd(g.n,g.a,g.aa),
      ci95BB:interval(g.blocks,seed)?.map(x=>x/100)??null,modelN:g.known,modelEVBB:ratio(g.est,g.known)};
  }
  assert.equal(pairs.all.deltaBB100,receipt.deltaBB100);
  const result={...receipt,bb,bootstrap:{seed,replicates:1000,unit:"paired 50-hand block"},targets,
    guards:guard,replayed,groups:pairs,baseline:rates(behaviorCounts.baseline),candidate:rates(behaviorCounts.candidate),
    actions,stats,changes};
  if(precise.size)result.bootstrap.pairedPrecision={replicates:10000,groups:[...precise]};
  const csv=["group,pairs,blocks,v21Chips,v22Chips,v21BB100,v22BB100,deltaBB100,sdDeltaBB,lower95,upper95,evidence"];
  for(const [k,g] of Object.entries(pairs))csv.push([k,g.pairs,g.blocks,g.baseline.netChips,g.candidate.netChips,
    g.baseline.bb100,g.candidate.bb100,g.deltaBB100,g.sdDeltaBB,...(g.ci95||[null,null]),g.evidence].join(","));
  const name="simulation-"+(stage==="extended"?"summary":stage);
  write(name+".json",result);write(name+".csv",csv.join("\n")+"\n");
  if(stage==="extended"){
    write("decision-attribution.json",{signature:S.signature,changes,actions});
    write("response-integration.json",{signature:S.signature,simulation:stats,
      fixed:{solverHits:0,budget:0,fallback:0,...read("fixed-calibration.json").stats}});
  }
  console.log({stage,groups:Object.keys(pairs).length,all:pairs.all,guards:guard});
}
if(require.main===module)reduce(process.argv[2]||"extended");
module.exports={groups,behavior,rates,reduce,targets,protectedGroups};
