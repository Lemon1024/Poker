// Paired decisions only. The original 10,368 rows and scripted rollout stay intact.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const {cases,rollout,summary}=require("./calibrate-humanization.cjs");
const E=require("../battle/engine");
const root=path.resolve(__dirname,"..");
const out=process.env.POKER_REPORT_DIR||path.join(root,"reports/ai-quality-v2");
const bots={A:require("../.work/humanization-base/battle/bots"),B:require("../.work/ai-quality-v2-baseline/battle/bots"),candidate:require("../battle/bots")};
const versions=Object.keys(bots);
function* extra(seed){
  for(const size of [6,9])for(const depth of [18,40,100,160])for(const role of ["standard","tag","lag","careful","caller","maniac"])
  for(const [i,ability] of [.1,.28,.46,.64,.82,1].entries())for(const hole of [[48,49],[0,1],[48,44],[27,31]]){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    let h=E.startHand({button:size-4,stacks:Array(size).fill(depth*2),sb:1,bb:2,seed,handId:"threeBet",heroHole:hole});
    h=E.act(h,{type:"raise",raiseTo:5});assert.equal(h.actor,0);
    yield {h,view:E.view(h,0),size,n:size,depth,role,profile:{role,ability,appetite:0,sizing:0},level:i+1,
      field:"balanced",street:"preflop",value:hole[0]>=44,seed};
  }
}
function paired(x){
  const {size,depth,n,street,field,level,role,profile,value,seed,h,view}=x;
  const row={};
  for(const [key,bot] of Object.entries(bots)){
    const start=performance.now(),{action,basis,diagnostic:d}=bot.decide(view,profile,seed);
    const ms=performance.now()-start,raise=action.type==="raise";
    const selected=d.candidates.find(a=>a.type===action.type&&a.raiseTo===action.raiseTo);
    if(raise)assert.ok(selected&&!selected.rejected);
    if(key==="candidate"&&["pure-bluff","semi-bluff"].includes(basis.strategyClass))assert.ok(selected.value>0&&selected.edge>0);
    row[key]={size,depth,n,street,level,role,field,seed,position:d.positionName??bots.candidate.context(view).positionName,
      strong:value,ms,raise,type:action.type,amount:action.raiseTo,kind:basis.strategyClass,line:basis.line,
      opportunity:d.stealOpportunity?"steal":d.plan?.strategyClass,lineOpportunity:({flop:"cbet",turn:"turn-barrel",river:"triple-barrel"})[street],
      fallback:d.fallback,...rollout(h,action,field,seed)};
  }
  return row;
}
function group(rows){
  const values=Object.fromEntries(versions.map(k=>[k,summary(rows.map(x=>x[k]))]));
  return {...values,deltaBB:values.candidate.meanBB-values.B.meanBB};
}
function run(){
  const seed=Number(process.env.POKER_SEED||260209);
  assert.ok(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff);
  const hash=crypto.createHash("sha256");
  for(const name of Object.keys(require.cache).sort())if(name.startsWith(root))hash.update(fs.readFileSync(name));
  const id=hash.update(String(seed)).digest("hex").slice(0,16);
  const dir=path.join(out,"fixed",id);fs.mkdirSync(dir,{recursive:true});
  function collect(source,label){
    const result=[];let page=[],i=0;
    function flush(){
      const f=path.join(dir,label+"-"+i+++".json");
      if(!fs.existsSync(f)){
        const chunk=page.map(paired);
        fs.writeFileSync(f+".tmp",JSON.stringify(chunk));fs.renameSync(f+".tmp",f);
      }
      const stored=JSON.parse(fs.readFileSync(f));
      assert.equal(stored.length,page.length);assert.ok(stored.every((r,j)=>r.B.seed===page[j].seed));
      result.push(...stored);page=[];
    }
    for(const x of source){page.push(x);if(page.length===288)flush();}
    if(page.length)flush();
    return result;
  }
  const rows=collect(cases(),"fixed"),supplement=collect(extra(seed),"threeBet");
  assert.equal(rows.length,10368);
  const report={id,seed,unit:"BB from decision, scripted rollout",overall:group(rows),threeBet:group(supplement),groups:{}};
  const add=(key,list)=>report.groups[key]=group(list);
  for(const dim of ["size","depth","n","street","field","role","level","position"]){
    for(const val of new Set(rows.map(r=>r.B[dim])))add(dim+"/"+val,rows.filter(r=>r.B[dim]===val));
  }
  for(const street of ["preflop","flop","turn","river"]){
    const list=rows.filter(r=>r.B.street===street);
    for(const flag of [true,false]){
      const part=list.filter(r=>r.B.strong===flag);
      add(street+"/"+(flag?"strong":"speculative"),part);
      for(const field of ["tight","balanced","station"])add(street+"/"+flag+"/"+field,part.filter(r=>r.B.field===field));
    }
  }
  assert.equal(report.overall.A.meanBB,7.300250771604938);
  assert.equal(report.overall.B.meanBB,7.067611882716049);
  const csv=["group,N,A,B,candidate,deltaBB,raisesB,raisesCandidate,fallback"];
  for(const [k,r] of Object.entries({overall:report.overall,threeBet:report.threeBet,...report.groups})){
    const line=[k,r.B.N,r.A.meanBB,r.B.meanBB,r.candidate.meanBB,r.deltaBB,r.B.raises,r.candidate.raises,r.candidate.fallback].join(",");
    csv.push(line);console.log(line);
  }
  fs.writeFileSync(path.join(out,"calibration.json"),JSON.stringify(report,null,2));
  fs.writeFileSync(path.join(out,"calibration.csv"),csv.join("\n")+"\n");
}
if(require.main===module)run();
