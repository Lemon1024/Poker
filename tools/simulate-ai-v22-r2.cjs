// Usage: node tools/simulate-ai-v22-r2.cjs exploration|development|freeze|smoke|standard|extended|verify [workers]
const fs=require("node:fs"),z=require("node:zlib"),assert=require("node:assert/strict");
const {Worker,isMainThread,parentPort}=require("node:worker_threads");
const {E,O,V,R,verify,config,seeds,publicView,domains,root,roll,json,digest,checkSeeds}=require("./river-nodes-v22-r2.cjs");
const {point,divergence}=require("./river-first-divergence-v22-r2.cjs"),{settle}=require("./calibrate-river-response-v22-r2.cjs");
const A=require("../battle/river-r2")(R),observer=require("../battle/river-observer-r2")(O);
const stages={exploration:200,development:10000,smoke:200,standard:20000,extended:100000};
const fhash=p=>digest(fs.readFileSync(p));
function manifest(){
  const r1=require("../reports/ai-quality-v22-r1/hashes-after.json"),inputs={...r1.inputs};
  for(const [key,value] of Object.entries(inputs))assert.equal(fhash(key),value,key);
  for(const folder of ["tools","battle","tests"])for(const file of fs.readdirSync(folder).sort()){
    if(/r2\.|solver-telemetry|river-catch-calibration|made-hand-semantics/.test(file))inputs[folder+"/"+file]=fhash(folder+"/"+file);
  }
  for(const file of ["experiment-design.md","domains.json","hashes-before.json","seed-inventory.json","key-proof.json",
    "fixedDev-baseline.json","fixedDev-thin.json","fixedExplore-baseline.json","candidate-notes.md",
    "fixedDev-paired.json","development-receipt.json"])if(fs.existsSync(root+file))inputs[root+file]=fhash(root+file);
  const assets="reports/android-ai-v22-r2/asset-audit.json";
  inputs[assets]=fhash(assets);
  for(const [f,sha] of Object.entries(JSON.parse(fs.readFileSync(assets)).staged))assert.equal(fhash(".work/ai-v22-r2/"+f),sha,f);
  return {signature:digest(JSON.stringify(inputs)),inputs,domains,r1:r1.signature};
}
const frozen=isMainThread?manifest():null;
const signature=frozen?.signature??require("node:worker_threads").workerData;
function checkFreeze(){
  assert.deepEqual(JSON.parse(fs.readFileSync(root+"hashes-after.json")),frozen,"frozen inputs changed");
}
function freeze(){
  checkSeeds();
  for(const name of ["candidate-notes.md","fixedDev-paired.json","development-receipt.json"])assert(frozen.inputs[root+name]);
  if(!fs.existsSync(root+"hashes-after.json"))fs.writeFileSync(root+"hashes-after.json",JSON.stringify(frozen,null,2),{flag:"wx"});
  checkFreeze();console.log(signature);
}
function same(a,b){return a.type===b.type&&a.raiseTo===b.raiseTo;}
function play(start,c,random,reads,stats,shadow,blockId){
  let h=start,changed=false;
  const turns=Array(c.size).fill(0),trace=[],nodes=[],actions=[];
  while(!h.finished){
    if(h.version>=512)throw Error("unfinished");
    const j=h.actor,hero=j===c.hero,v=publicView(h,reads),p=c.roster[j];
    const seed=roll(random.decision,j,++turns[j]);
    const bot=hero?(shadow?R:A):c.mode==="A"?R:V;
    const d=bot.decide(v,p,seed,{cacheSize:64,stats:hero?stats:undefined});
    const g=d.diagnostic,a=d.action;
    if(g.fallback==="illegal"||!g)throw Error("unsafe decision");
    trace.push(point(v,d));
    if(hero){
      const river=v.street==="river",first=v.legal.check&&v.legal.canRaise&&!g.raises;
      const item={street:v.street,type:a.type,kind:d.basis.strategyClass,players:g.opponents+1,
        jam:a.type==="raise"&&a.raiseTo===v.legal.maxRaiseTo,allin:a.type==="call"&&v.legal.callAmount===v.players[j].stack,
        first,made:v.board.length>0&&V.made(v,g),barrel:g.aggressors.flop===j&&v.street==="turn"&&!g.raises&&v.legal.canRaise,
        catch:river&&v.legal.call&&g.opponents===1&&g.hand.category===1};
      if(river){
        const s=shadow?A.adjustRiver({...v,reads:shadow},p,d):d;
        if(shadow&&!same(s.action,a))changed=true;
        if(shadow&&v.legal.call&&g.opponents===1&&!g.fallback){
          nodes.push(settle(h,v,d,s,c.roster[g.aggressor].role,blockId));
        }
        Object.assign(item,{index:v.history.length,cat:g.hand.category,group:s.diagnostic.riverHand?.group,
          to:a.raiseTo,pot:v.pot,ev:g.selectedEV,price:g.price,call:v.legal.call});
      }
      actions.push(item);
    }
    h=E.act(h,a);
  }
  verify(h);
  for(const x of actions)if(x.street==="river"&&x.first&&x.type==="raise"){
    const score=rank,own=score(h.players[c.hero].hole,h.board);
    x.payment="fold";
    for(const a of h.history.slice(x.index+1)){
      if(a.type==="raise"){x.payment="raise";break;}
      if(a.type!=="call")continue;
      const other=score(h.players[a.seat].hole,h.board);
      if(other>own)x.payment="stronger";
      else if(x.payment!=="stronger")x.payment=other===own?"tie":"weaker";
    }
  }
  const data={net:h.result.net[c.hero],decisions:h.version,actions,side:h.result.pots.length>1,refund:h.result.refunds.length>0};
  return {data,h,trace,nodes,changed};
}
const rank=require("../web/equity")().score;
function block(c){
  const rows=[],stats={},r1Stats={},id=[c.seed,c.cell,c.index].join("-"),stacks=Array(c.size).fill(c.depth*2);
  let m1=null,m2=null,identical=true;
  for(let i=0;i<50;i++){
    const random=seeds(c,i),button=(i+c.index)%c.size,handId=id+"-"+i;
    const h=E.startHand({stacks,button,sb:1,bb:2,handId,seed:random.deal});
    const left=O.read(m1,id,c.roster),right=observer.read(m2,id,c.roster);
    const b=play(h,c,random,left,r1Stats,right,id);
    // The two decision functions are identical before the river. While
    // histories agree we have already evaluated R2 at every hero river node.
    // On any change execute the complete second path with separate reads.
    const reuse=identical&&!b.changed;
    const a=reuse?b:play(h,c,random,right,stats,null,id);
    if(reuse)for(const x of b.data.actions)if(x.street==="river")A.record(stats,false,false,x.kind==="fallback");
    const diff=reuse?null:divergence(b.trace,a.trace,c.hero);
    if(diff){
      diff.opportunity=handId+"/"+diff.baseline.index;
      diff.sideOrAllin=b.data.side||a.data.side||diff.baseline.allin||diff.candidate.allin;
      identical=false;
    }else assert.equal(b.data.net,a.data.net);
    rows.push({button,deal:random.deal,b:b.data,a:reuse?null:a.data,nodes:b.nodes,diff});
    const record=o=>({handId,startStacks:stacks,bb:2,history:o.h.history,button,board:o.h.board,shown:o.h.result.shown});
    m1=O.update(m1,id,c.roster,record(b));
    m2=observer.update(m2,id,c.roster,record(a));
  }
  return {c,signature,rows,stats,r1Stats};
}
function tasks(stage){
  assert(Object.hasOwn(stages,stage));
  const list=[],seed=domains[stage]??domains.confirmation;
  for(let i=0;i<stages[stage]/50;i++)for(const size of [6,9])for(const depth of [18,40,100,160])list.push(config(seed,size,depth,i));
  return list;
}
function file(c){return root+"blocks/"+signature+"/"+c.seed+"/"+c.cell+"/"+c.index+".json.gz";}
function read(c){
  const bytes=fs.readFileSync(file(c)),{sha256,data}=JSON.parse(z.gunzipSync(bytes));
  assert.equal(data.signature,signature);assert.deepEqual(data.c,c);assert.equal(data.rows.length,50);
  assert.equal(sha256,digest(JSON.stringify(data)),"block integrity");
  return {data,sha256,compressed:digest(bytes)};
}
function execute(c){
  const f=file(c);
  if(!fs.existsSync(f)){
    const data=block(c),sha256=digest(JSON.stringify(data)),tmp=f+"."+process.pid+".tmp";
    fs.mkdirSync(require("node:path").dirname(f),{recursive:true});
    fs.writeFileSync(tmp,z.gzipSync(JSON.stringify({sha256,data}),{level:1}));
    fs.renameSync(tmp,f);
  }
  const {data,sha256,compressed}=read(c);
  return {sha256,compressed,delta:data.rows.reduce((s,r)=>s+((r.a||r.b).net-r.b.net)/2,0)};
}
function receipt(name){return JSON.parse(fs.readFileSync(root+name+"-receipt.json"));}
async function run(stage,workers){
  const list=tasks(stage),seed=list[0].seed,prev={standard:"smoke",extended:"standard"}[stage];
  assert(Number.isInteger(workers)&&workers>=1&&workers<=16);
  if(seed===domains.confirmation)checkFreeze();
  else {
    assert(!fs.existsSync(root+"hashes-after.json"),"development closed after confirmation freeze");
    checkSeeds();
  }
  const prior=prev&&receipt(prev);
  if(prev){assert.equal(prior.signature,signature);assert.equal(prior.pairs,stages[prev]*8);}
  let done=0,next=0,delta=0;
  const started=Date.now(),pool=[],hashes=[],raw=[];
  console.log({stage,workers,signature,seed,blocks:list.length});
  try{
    await Promise.all(Array.from({length:workers},()=>new Promise((resolve,reject)=>{
      const w=new Worker(__filename,{workerData:signature});pool.push(w);
      let index;
      function send(){if(next===list.length)return resolve();index=next++;w.postMessage(list[index]);}
      w.on("error",reject);w.on("exit",code=>{if(code)reject(Error("worker "+code));});
      w.on("message",m=>{
        if(m.error)return reject(Error(m.error));
        hashes[index]=m.sha256;raw[index]=m.compressed;delta+=m.delta;done++;
        if(done%80===0||done===list.length)console.log(new Date().toISOString(),done+"/"+list.length,Math.round(done*50000/(Date.now()-started))+" pairs/s");
        send();
      });send();
    })));
  }finally{await Promise.all(pool.map(w=>w.terminate()));}
  const sum=a=>digest(JSON.stringify(a));
  if(prev)assert.equal(prior.blocksHash,sum(hashes.slice(0,prior.pairs/50)));
  const result={stage,signature,seed,pairs:done*50,seconds:(Date.now()-started)/1000,deltaBB100:delta*2/done,
    blocksHash:sum(hashes),filesHash:sum(raw)};
  json(stage+"-receipt.json",result);console.log(result);
}
function verifyReplay(){
  checkFreeze();
  const selection=tasks("extended").filter(c=>c.index===17+c.cell*173);
  for(const c of selection)assert.equal(read(c).sha256,digest(JSON.stringify(block(c))));
  json("replayed.json",{signature,replayed:selection.map(c=>[c.cell,c.index]),pairs:selection.length*50});
}
if(require.main===module){
  if(!isMainThread)parentPort.on("message",c=>{try{parentPort.postMessage(execute(c));}catch(e){parentPort.postMessage({error:JSON.stringify(c)+" "+e.stack});}});
  else if(process.argv[2]==="freeze")freeze();
  else if(process.argv[2]==="verify")verifyReplay();
  else run(process.argv[2],Number(process.argv[3]||12)).catch(e=>{console.error(e);process.exitCode=1;});
}
module.exports={manifest,signature,checkFreeze,tasks,read,block,receipt,stages};
