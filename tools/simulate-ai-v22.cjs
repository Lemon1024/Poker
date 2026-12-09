// Independent, paired full hands. Reuse the frozen matrix, key derivation,
// engine verification and bootstrap implementation without modifying V2.1.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),z=require("node:zlib");
const {Worker,isMainThread,parentPort}=require("node:worker_threads");
const assert=require("node:assert/strict");
const before=process.env.POKER_VALUE_VARIANT;
process.env.POKER_VALUE_VARIANT="combined";
const {mix,config,seeds,verify}=require("./simulate-ai-population.cjs");
if(before===undefined)delete process.env.POKER_VALUE_VARIANT;else process.env.POKER_VALUE_VARIANT=before;
const E=require("../battle/engine"),O=require("../battle/opponent-model"),B=require("../battle/value-release");
const C=require("../battle/strategy-evaluator")(B),{sb,bb}=require("../battle/config").rooms[0];
const revision=process.env.POKER_V22_RUN==="r1";
const probe=revision?require("./river-probe-v22.cjs"):null;
const root=path.resolve(__dirname,".."),folder=revision?"ai-quality-v22-r1":"ai-quality-v22",out=path.join(root,"reports",folder);
const old=require("../reports/ai-quality-v21/frozen.json");
const domains=revision?{exploration:0x1c73a109,development:0x28b4f33d,confirmation:0x39d583e7,extension:0x0de6ba77}:
  {exploration:0x4400c0de,development:0x5500beef,confirmation:0x7700cdf1};
const stages={exploration:revision?10000:200,development:revision?10000:2000,smoke:200,standard:20000,extended:100000};
if(revision)stages.extension=20000;
const digest=data=>crypto.createHash("sha256").update(data).digest("hex");
const files=[...new Set([...Object.keys(old.inputs),"battle/response-model.js","battle/bots.js","battle/bluff-policy.js",
  "battle/strategy-evaluator.js","battle/postflop-policy.js","battle/river-policy.js","battle/value-release.js",
  "strategy/local-model.js","strategy/local-results.js","battle/store.js","battle/session.js","tools/simulate-ai-v22.cjs",
  "reports/"+folder+"/experiment-design.md",...(revision?["tools/river-probe-v22.cjs","tools/prepare-river-reference.cjs",
    "tools/river-review-v22.cjs","tools/report-ai-v22.cjs","tools/gate-ai-v22.cjs","tools/precision-ai-v22.cjs",
    "reports/ai-quality-v22/hashes-after.json","reports/ai-quality-v22/supplement-freeze.json",
    "reports/ai-quality-v22-r1/reference/postflop-policy.js.txt","reports/ai-quality-v22-r1/reference/strategy-evaluator.js.txt"]:[]),
  "index.html","battle/index.html","web/home.js",
  "android/src/org/rivernotes/poker/MainActivity.java","tools/android_release.py"])];
const inputs=Object.fromEntries(files.map(f=>[f,digest(fs.readFileSync(path.join(root,f)))]));
for(const [file,hash] of Object.entries(old.inputs))assert.equal(inputs[file],hash,file);
const signature=digest(JSON.stringify(inputs));
function proof(set=domains){
  // The WebView route fix superseded an earlier freeze. Its entire seed
  // domain stays reserved, including deals never completed under that build.
  const historical=new Set([...old.seeds,0x6600a17d]);
  if(revision){
    const previous=require("../reports/ai-quality-v22/supplement-freeze.json").proof;
    for(const seed of [...previous.historical,...Object.values(previous.domains)])historical.add(seed);
  }
  for(const d of ["ai-quality-v2","ai-quality-v21"]){
    const dir=path.join(out,"..",d);
    for(const f of fs.readdirSync(dir,{recursive:true}))if(/(^|[\\/])simulation-.*\.json$/.test(f)){
      for(const n of JSON.parse(fs.readFileSync(path.join(dir,f))).seeds)historical.add(n);
    }
  }
  const prefixes=[...historical,...Object.values(set)].flatMap(seed=>
    [0,0x40000000,0x80000000].map(bit=>((seed^bit)&0xfff00000)>>>0));
  assert.equal(new Set(prefixes).size,prefixes.length,"seed-key collision");
  assert.ok(8*100000<2**20);
  return {historical:[...historical],domains:set,prefixes,maxKey:799999,
    proof:"keys < 2^20 leave prefixes unchanged. XOR shifts and odd multiplication in mix are bijections."};
}
function freeze(){
  const record={signature,inputs,...proof()},name=path.join(out,"hashes-after.json");
  if(fs.existsSync(name))assert.deepEqual(JSON.parse(fs.readFileSync(name)),record);
  else fs.writeFileSync(name,JSON.stringify(record,null,2),{flag:"wx"});
}
function play(start,c,random,reads,prior,stats,riverOnly=false){
  const hero=c.hero,turns=new Uint16Array(c.size),trace=[],actions=[];
  const pending=[];
  let h=start,shared=!!prior;
  while(!h.finished){
    if(h.version>=512)throw Error("unfinished");
    const seat=h.actor,v=E.view(h,seat),isHero=seat===hero;
    if(v.players.some(p=>p.seat!==seat&&p.hole)||v.deck||v.burns||v.rngState)throw Error("projection");
    v.reads=reads;
    const use=isHero?!!prior:c.mode==="A";
    const seed=mix(random.decision^Math.imul(1+seat,0x9e3779b1)^Math.imul(++turns[seat],0x85ebca6b));
    const last=shared&&prior[h.version];
    let d;
    if(last&&reads===last.reads)d=isHero&&(!riverOnly||v.street==="river")?C.adjust(v,c.roster[seat],last.d,{stats}):last.d;
    else d=(use?C:B).decide(v,c.roster[seat],seed,{cacheSize:64,stats});
    const {action:a,diagnostic:g,basis}=d;
    if(g.fallback==="illegal")throw Error("illegal decision");
    if(!prior)trace.push({d,reads});
    if(isHero){
      const size=a.type==="raise"?(a.raiseTo-v.currentBet)/Math.max(bb,g.eligiblePot):null;
      const passive=a.type==="check"&&Number.isFinite(g.share)?g.share*g.realized*g.projectedPot:null;
      const ev=g.selectedEV??g.candidates.find(x=>x.type===a.type&&x.raiseTo===a.raiseTo)?.value??passive;
      actions.push({street:v.street,type:a.type,to:a.raiseTo,kind:basis.strategyClass,line:basis.line,
        size,ev,stack:h.players[seat].stack,players:g.opponents+1,
        jam:a.type==="raise"&&a.raiseTo===v.legal.maxRaiseTo,
        allin:a.type==="call"&&v.legal.callAmount===h.players[seat].stack,
        first:v.legal.check&&v.legal.canRaise&&!g.raises,made:v.board.length>0&&B.made(v,g),
        barrel:g.aggressors.flop===hero&&v.street==="turn"&&!g.raises&&v.legal.canRaise,
        catch:v.street==="river"&&v.legal.call&&g.opponents===1&&g.hand.category===1,
        index:h.history.length,canRaise:v.legal.canRaise,fallback:g.fallback||undefined});
      if(probe&&v.street!=="preflop")probe.observe(actions.at(-1),v,d,h,pending,c.roster[seat],seed);
      if(use&&["pure-bluff","semi-bluff"].includes(basis.strategyClass)){
        const row=g.candidates.find(x=>x.raiseTo===a.raiseTo);
        if(!(row?.value>0&&row.edge>0&&!row.rejected))throw Error("unpriced bluff");
      }
    }
    if(last&&(last.d.action.type!==a.type||last.d.action.raiseTo!==a.raiseTo))shared=false;
    h=E.act(h,a);
  }
  verify(h);
  if(probe)probe.settled(pending,h,hero);
  const net=h.result.net[hero],show=h.result.shown.some(x=>x.seat===hero);
  const history=h.history.map(a=>[a.street,a.seat,a.type]);
  return {h,trace,data:{net,actions,show,history,decisions:h.version,checked:true}};
}
function block(c,n=50){
  const stacks=Array(c.size).fill(c.depth*bb),id=[c.seed,c.cell,c.index].join("-");
  const models=[null,null],rows=[],stats={};
  let same=true;
  for(let i=0;i<n;i++){
    const random=seeds(c,i),button=(i+c.index)%c.size;
    const h=E.startHand({stacks,button,sb,bb,handId:id+"-"+i,seed:random.deal});
    const reads=O.read(models[0],id,c.roster);
    const b=play(h,c,random,reads,null,stats);
    const a=play(h,c,random,same?reads:O.read(models[1],id,c.roster),b.trace,stats);
    const row={button,b:b.data,a:a.data};
    if(probe&&b.data.actions.some(probe.first)){
      // Freeze the entire baseline trajectory up to the first Hero river
      // choice. Replay the remainder without feeding it into either arm.
      const shadow=play(h,c,random,reads,b.trace,undefined,true);
      row.river=probe.compare(b,a,shadow,c.hero);
    }
    rows.push(row);
    same=same&&JSON.stringify(b.h.history)===JSON.stringify(a.h.history);
    for(const [j,hand] of [b.h,a.h].entries()){
      models[j]=j&&same?models[0]:O.update(models[j],id,c.roster,{handId:hand.id,startStacks:stacks,bb,
        history:hand.history,button,board:hand.board,shown:hand.result.shown.map(({seat})=>({seat}))});
    }
  }
  const data={signature,c,rows,stats};
  return {...data,sha256:digest(JSON.stringify(data))};
}
function verifyBlock({sha256,...data},c,n=50){
  assert.equal(data.signature,signature);
  assert.deepEqual(data.c,c);assert.equal(data.rows.length,n);
  assert.equal(sha256,digest(JSON.stringify(data)),"block integrity");
  return true;
}
const file=c=>path.join(out,"blocks",signature,String(c.seed),c.size+"-"+c.depth,c.index+".json.gz");
function load(c){
  const data=JSON.parse(z.gunzipSync(fs.readFileSync(file(c))));
  verifyBlock(data,c);
  return data;
}
function execute(c){
  const f=file(c);
  if(!fs.existsSync(f)){
    const data=block(c);
    fs.mkdirSync(path.dirname(f),{recursive:true});
    const tmp=f+"."+process.pid+".tmp";
    fs.writeFileSync(tmp,z.gzipSync(JSON.stringify(data),{level:1}));
    fs.renameSync(tmp,f);
  }
  const {rows,sha256}=load(c);
  return {sha256,delta:rows.reduce((s,r)=>s+r.a.net-r.b.net,0)/bb};
}
function tasks(stage){
  assert.ok(Object.hasOwn(stages,stage));
  const list=[],seed=domains[stage]??domains.confirmation;
  for(let i=0;i<stages[stage]/50;i++)for(const size of [6,9])for(const depth of [18,40,100,160])
    list.push(config(seed,size,depth,i));
  return list;
}
async function run(stage,workers){
  const list=tasks(stage),seed=list[0].seed;
  assert.ok(Number.isInteger(workers)&&workers>0&&workers<=16);
  if(!revision)freeze(); // never overwrite a prior run with changed sources
  if(seed===domains.confirmation||stage==="extension"){
    freeze();
    const previous={standard:"smoke",extended:"standard",extension:"extended"}[stage];
    if(previous){
      const receipt=JSON.parse(fs.readFileSync(path.join(out,previous+"-receipt.json")));
      assert.equal(receipt.signature,signature);assert.equal(receipt.seed,domains.confirmation);
      assert.equal(receipt.pairs,stages[previous]*8);
    }
  }else proof();
  const start=Date.now(),pool=[],hashes=[];
  let next=0,done=0,delta=0;
  console.log({stage,signature,seed,workers,blocks:list.length,start:new Date()});
  try{
    await Promise.all(Array.from({length:workers},()=>new Promise((resolve,reject)=>{
      const w=new Worker(__filename);pool.push(w);
      let index;
      function send(){
        if(next===list.length)return resolve();
        index=next++;w.postMessage(list[index]);
      }
      w.on("error",reject);
      w.on("exit",code=>{if(code)reject(Error("worker exit "+code));});
      w.on("message",msg=>{
        delta+=msg.delta;hashes[index]=msg.sha256;done++;
        if(done%80===0||done===list.length)console.log(new Date().toISOString(),done+"/"+list.length,
          Math.round(done*50000/(Date.now()-start))+" pairs/s");
        send();
      });
      send();
    })));
  }finally{await Promise.all(pool.map(w=>w.terminate()));}
  const receipt={stage,signature,seed,pairs:done*50,deltaBB100:delta*2/done,seconds:(Date.now()-start)/1000,
    blocksHash:digest(JSON.stringify(hashes))};
  console.log(receipt);
  fs.writeFileSync(path.join(out,stage+"-receipt.json"),JSON.stringify(receipt,null,2));
}
if(require.main===module){
  if(isMainThread)run(process.argv[2],Number(process.argv[3]||12)).catch(e=>{console.error(e);process.exitCode=1;});
  else parentPort.on("message",c=>parentPort.postMessage(execute(c)));
}
module.exports={proof,signature,config,domains,inputs,tasks,block,verifyBlock,load,digest,bb,out,freeze,seeds,revision};
