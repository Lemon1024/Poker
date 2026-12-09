// Independent cash deals. A pair changes only the designated strategy and its public learning.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),zlib=require("node:zlib");
const {Worker,isMainThread,parentPort}=require("node:worker_threads");
const E=require("../battle/engine"),O=require("../battle/opponent-model");
const variant=process.env.POKER_VALUE_VARIANT;
const B=variant?require("../battle/stable-bots"):require("../.work/ai-quality-v2-baseline/battle/bots");
const C=variant?require("../battle/value-bots")(B,variant):require("../battle/bots");
const old=variant?O:require("../.work/ai-quality-v2-baseline/battle/opponent-model");
const {sb,bb}=require("../battle/config").rooms[0],score=require("../web/equity")().score;
const M=require("./ai-simulation-metrics.cjs");
const out=process.env.POKER_REPORT_DIR||path.resolve(__dirname,variant?"../reports/ai-quality-v21":"../reports/ai-quality-v2");
const roles=["standard","tag","lag","careful","caller","maniac"];
const levels=[.1,.28,.46,.64,.82,1],depths=[18,40,100,160];
const sizes=[6,9],length=50;
const fields={tight:["careful","tag"],balanced:["standard","tag","standard"],station:["caller","caller","standard"],
  lag:["lag","lag","standard"],maniac:["maniac","maniac","lag"],mixed:roles};
const hash=crypto.createHash("sha256");
if(variant)hash.update(variant);
for(const file of Object.keys(require.cache).sort()){
  const relative=path.relative(path.resolve(__dirname,".."),file).split(path.sep).join("/");
  if(relative.startsWith("..")||variant&&!/^(battle|strategy|web|preflop)\//.test(relative)&&file!==__filename&&file!==require.resolve("./ai-simulation-metrics.cjs"))continue;
  hash.update(fs.readFileSync(file));
}
const signature=hash.digest("hex");
function mix(x){
  x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return (x^(x>>>16))>>>0;
}
function config(seed,size,depth,index){
  const cell=sizes.indexOf(size)*4+depths.indexOf(depth);
  if(!sizes.includes(size)||!depths.includes(depth)||!Number.isInteger(index)||index<0||index>=2000||
    !Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error("invalid matrix cell");
  const offset=index%10,cycle=Math.floor(index/10),mode=offset===0?"A":[1,4,7].includes(offset)?"B":"C";
  const field=mode==="C"?Object.keys(fields)[([2,3,5,6,8,9].indexOf(offset)+cell)%6]:"mixed";
  const shift=mix((seed+cell*323+offset)^0x80000000),group=(cycle*13+shift)%36;
  const role=roles[group%6],level=Math.floor(group/6)+1;
  const hero=(cycle+offset+cell)%size;
  const roster=Array.from({length:size},(_,i)=>{
    const list=fields[field],j=(i-hero+size)%size;
    return {name:"seat"+i,role:i===hero?role:list[(cycle+j+cell)%list.length],
      ability:i===hero?levels[level-1]:levels[(cycle+j+offset)%6],
      appetite:(mix(shift+index*31+i)/2**32-.5)*.05,sizing:(mix(shift+index*89+i)/2**32-.5)*.16};
  });
  return {seed,size,depth,cell,index,mode,field,role,level,hero,roster};
}
function seeds(c,i){
  const key=(c.cell*100000+c.index*length+i)>>>0;
  return {deal:mix(c.seed^key),decision:mix(c.seed^key^0x40000000),sampling:mix(c.seed^key^0x80000000)};
}
function ensure(ok,reason){if(!ok)throw Error(reason);}
function verify(h){
  ensure(h.finished&&E.validate(h),"incomplete or invalid deck");
  const paid=h.players.map(p=>({seat:p.seat,contribution:0,folded:p.folded}));
  for(const a of h.history)paid[a.seat].contribution+=a.amount;
  const {pots,refunds}=E.potLayers(paid),r=h.result;
  ensure(JSON.stringify(refunds)===JSON.stringify(r.refunds),"refund mismatch");
  ensure(pots.length===r.pots.length,"layer count");
  const scores=h.players.map(p=>p.folded||!r.showdown?0:score(p.hole,h.board));
  const net=paid.map(p=>-p.contribution);
  for(const x of refunds)net[x.seat]+=x.amount;
  for(const [i,p] of pots.entries()){
    const best=Math.max(...p.eligible.map(s=>scores[s]));
    const winners=p.eligible.filter(s=>scores[s]===best);
    const awards=E.splitAwards(p.amount,winners,h.button,h.players.length);
    ensure(p.amount===r.pots[i].amount&&String(p.eligible)===String(r.pots[i].eligible)&&
      JSON.stringify(awards)===JSON.stringify(r.pots[i].awards),"side-pot award mismatch");
    for(const x of awards)net[x.seat]+=x.amount;
  }
  ensure(net.every((v,i)=>v===r.net[i])&&net.reduce((a,b)=>a+b)===0,"chip balance");
}
function finish(h,hero,stats,lines){
  verify(h);
  stats.checked=1;
  const net=h.result.net[hero];stats.net=net;
  stats.wtsd=Number(h.result.shown.some(x=>x.seat===hero));
  stats.sawFlop=Number(h.board.length>=3&&!h.history.some(x=>x.street==="preflop"&&x.seat===hero&&x.type==="fold"));
  stats.wwsf=Number(stats.sawFlop&&net>0);
  // Only after settlement: classify actual customers using the board at the action.
  for(const line of lines){
    const answers=[];
    for(let i=line.index+1;i<h.history.length;i++){
      const x=h.history[i];
      if(x.street!==line.street||x.seat===hero)break;
      answers.push(x);if(x.type==="raise")break;
    }
    const callers=answers.filter(x=>x.type==="call");
    const raised=answers.some(x=>x.type==="raise");
    const success=!raised&&!callers.length&&!h.result.showdown;
    const profit=(h.players[hero].stack-line.before)/bb;
    const board=h.board.slice(0,{preflop:0,flop:3,turn:4,river:5}[line.street]);
    let weaker=0,stronger=0;
    if(board.length){
      const own=score(h.players[hero].hole,board);
      for(const a of callers){
        const other=score(h.players[a.seat].hole,board);
        weaker+=Number(other<own);stronger+=Number(other>own);
      }
    }
    stats.lines.push([line.kind,line.street,profit,+success,callers.length,+raised,weaker,stronger,
      Number(!success&&!raised&&!callers.length),line.line,line.fraction]);
  }
  return stats;
}
function play(h,c,candidate,reads,random,elapsed,prior){
  const {hero,roster,mode}=c,turns=new Uint8Array(c.size),lines=[],trace=[];
  const stats={decisions:0,lines:[],vpip:0,pfr:0,threeBet:0,threeOpp:0,stealOpp:0,foldSteal:0,
    cbetOpp:0,foldCbet:0,checkOpp:0,checkRaise:0,post:0,aggr:0,jams:0,allin:0,firstIn:0,cbet:0,invalidBluff:0,
    streets:[0,0,0,0],pots:[0,0,0],fallback:0,budget:0,tableFallback:0,tableBudget:0,tableDecisions:0};
  let shared=!!prior,lastPre=null,preRaises=0,steal=false,limp=false,flopLead=null,flopRaises=0,checked=false;
  while(!h.finished){
    ensure(h.version<512,"nonterminating hand");
    const seat=h.actor,isHero=seat===hero;
    const bot=isHero?(candidate?C:B):(mode==="A"?C:B);
    const seed=mix(random.decision^Math.imul(1+seat,0x9e3779b1)^Math.imul(++turns[seat],0x85ebca6b));
    const v=E.view(h,seat),L=v.legal;
    ensure(!v.players.some(p=>p.seat!==seat&&p.hole)&&!v.deck&&!v.burns,"private projection");
    v.reads=reads[!variant&&bot===C?"c":"b"];
    const oldRow=shared&&prior[h.version];
    let d;
    if(oldRow&&oldRow.bot===bot&&oldRow.reads===v.reads)d=oldRow.d;
    else{
      const start=performance.now();
      // The incumbent's equity cache excludes reads. Recompute all public read adjustments per arm.
      d=variant&&oldRow&&oldRow.bot===B&&oldRow.reads===v.reads&&bot===C
        ?C.adjust(v,roster[seat],oldRow.d):bot.decide(v,roster[seat],seed,{cacheSize:variant?64:0});
      elapsed.push(Math.round((performance.now()-start)*1000));
    }
    const {action:a,diagnostic:g,basis}=d;
    ensure(g.fallback!=="illegal","invalid candidate");
    if(!candidate)trace.push({bot,d,reads:v.reads});
    if(shared&&(!oldRow||oldRow.d.action.type!==a.type||oldRow.d.action.raiseTo!==a.raiseTo))shared=false;
    stats.tableDecisions++;
    if(g.fallback)stats.tableFallback++;
    if(basis.budgetFallback)stats.tableBudget++;
    const raise=a.type==="raise",fold=a.type==="fold",pre=h.street==="preflop",flop=h.street==="flop";
    const p=h.players[seat];
    if(isHero){
      stats.decisions++;
      stats.streets[["preflop","flop","turn","river"].indexOf(h.street)]++;
      const active=h.players.filter(q=>!q.folded).length;
      stats.pots[Math.min(2,active-2)]++;
      if(g.fallback)stats.fallback++;
      if(basis.budgetFallback)stats.budget++;
      if(raise&&a.raiseTo===L.maxRaiseTo)stats.jams++;
      if(stats.jams||a.type==="call"&&L.callAmount===p.stack)stats.allin=1;
      if(pre){
        if(!preRaises&&!limp&&L.canRaise)stats.firstIn=1;
        if(variant&&seat===h.bigBlindSeat&&preRaises===1&&L.call)stats.blind=1;
        if(raise||a.type==="call")stats.vpip=1;
        if(raise)stats.pfr=1;
        if(preRaises===1&&L.canRaise){stats.threeOpp=1;stats.threeBet=+raise;}
        if(preRaises===1&&steal&&[h.smallBlindSeat,h.bigBlindSeat].includes(seat)){
          stats.stealOpp=1;stats.foldSteal=+fold;
        }
      }else{
        stats.post++;stats.aggr+=+raise;
        if(flop&&!flopRaises&&lastPre===hero&&L.canRaise)stats.cbet=1;
        if(variant&&flop&&!flopRaises&&L.canRaise&&L.check&&C.made(v,g))stats.flopValue=1;
        if(flop&&flopRaises===1&&flopLead===lastPre&&flopLead!==hero){stats.cbetOpp=1;stats.foldCbet=+fold;}
        if(checked&&L.call&&L.canRaise){stats.checkOpp++;stats.checkRaise+=+raise;}
        checked=a.type==="check";
      }
      if(raise){
        const row=g.candidates.find(x=>x.raiseTo===a.raiseTo);
        if(["pure-bluff","semi-bluff"].includes(basis.strategyClass)&&!(row?.value>0&&row.edge>0&&!row.rejected))stats.invalidBluff++;
        lines.push({index:h.history.length,street:h.street,kind:pre?(preRaises?"pre-reraise":"open"):basis.strategyClass,
          before:p.stack,line:basis.line||"",fraction:(a.raiseTo-h.currentBet)/Math.max(1,g.eligiblePot)});
      }
    }
    if(pre&&raise){
      const pos=(seat-h.button+c.size)%c.size;
      steal=!preRaises&&!limp&&[0,1,c.size-1].includes(pos);
      lastPre=seat;preRaises++;
    }
    if(pre&&a.type==="call")limp=true;
    if(flop&&raise){flopLead=seat;flopRaises++;}
    const street=h.street;
    h=E.act(h,a);
    stats.accepted=(stats.accepted||0)+1;
    if(h.street!==street)checked=false;
  }
  return {h,trace,stats:finish(h,hero,stats,lines)};
}
function block(c,count=length){
  const {size,depth,hero,index,roster,mode}=c;
  const rows=[],elapsed=[],stacks=Array(size).fill(depth*bb);
  const id=[c.seed,c.cell,index].join("-");
  const arms=[{},{}];
  let same=true;
  const models=variant?["b"]:mode==="A"?["c","b"]:["b","c"];
  for(let i=0;i<count;i++){
    const random=seeds(c,i),button=(i+index)%size;
    const h=E.startHand({stacks,button,sb,bb,handId:id+"-"+i,seed:random.deal});
    const reads=arms.map(()=>({}));
    for(const key of models){
      const o=key==="c"?O:old;
      reads[0][key]=o.read(arms[0][key],id,roster);
      reads[1][key]=same?reads[0][key]:o.read(arms[1][key],id,roster);
    }
    const b=play(h,c,false,reads[0],random,elapsed),a=play(h,c,true,reads[1],random,elapsed,b.trace);
    const position=(size===6?["BTN","SB","BB","UTG","HJ","CO"]:["BTN","SB","BB","UTG","UTG+1","UTG+2","LJ","HJ","CO"])[(hero-button+size)%size];
    rows.push({position,b:b.stats,c:a.stats});
    same=same&&JSON.stringify(b.h.history)===JSON.stringify(a.h.history);
    for(const [j,hand] of [b.h,a.h].entries()){
      const record={handId:hand.id,startStacks:stacks,bb,history:hand.history,button,board:hand.board,
        shown:hand.result.shown.map(({seat})=>({seat}))};
      for(const key of models){
        const o=key==="c"?O:old;
        arms[j][key]=j&&same?arms[0][key]:o.update(arms[j][key],id,roster,record);
      }
    }
  }
  return {signature,config:c,rows,elapsed};
}
function matches(data,c,count=length){
  return data.signature===signature&&JSON.stringify(data.config)===JSON.stringify(c)&&data.rows.length===count;
}
function file(c){
  return path.join(out,"blocks",signature.slice(0,16),String(c.seed),c.size+"-"+c.depth,c.index+".json.gz");
}
function load(c){
  const data=JSON.parse(zlib.gunzipSync(fs.readFileSync(file(c))));
  ensure(matches(data,c),"checkpoint mismatch");return data;
}
function execute(c){
  const name=file(c);
  if(fs.existsSync(name)){load(c);return false;}
  const data=block(c);
  fs.mkdirSync(path.dirname(name),{recursive:true});
  const temp=name+"."+process.pid+".tmp";
  fs.writeFileSync(temp,zlib.gzipSync(JSON.stringify(data),{level:1}));
  fs.renameSync(temp,name);
  return true;
}
function seedsForBootstrap(c){return seeds(c,0).sampling;}
async function run(){
  const args=process.argv.slice(2);
  const get=(name,fallback)=>args.includes("--"+name)?args[args.indexOf("--"+name)+1]:fallback;
  const seeds=get("seeds",process.env.POKER_SEED||(variant?"0x33005e17":"260209")).split(",").map(Number);
  ensure(new Set(seeds).size===seeds.length,"duplicate seed");
  const stage=get("stage","auto"),workers=Number(get("workers",Math.min(10,require("node:os").availableParallelism())));
  ensure(["auto","smoke","development","standard","extended"].includes(stage)&&Number.isInteger(workers)&&workers>=1&&workers<=16,"bad stage or worker count");
  fs.mkdirSync(out,{recursive:true});
  const start=Date.now(),tasks=[];
  for(const seed of seeds)for(const n of sizes)for(const d of depths){
    const count=({smoke:200,development:2000,standard:20000,extended:100000})[stage]||
      (fs.existsSync(file(config(seed,n,d,1999)))?100000:20000);
    for(let i=0;i<count/length;i++)tasks.push(config(seed,n,d,i));
  }
  tasks.sort((a,b)=>a.index-b.index||a.cell-b.cell);
  const todo=tasks.filter(c=>!fs.existsSync(file(c)));
  console.log(JSON.stringify({signature,stage,seeds,workers,blocks:tasks.length,missing:todo.length,blockSize:length,start:new Date()}));
  let next=0,done=0;
  const pool=[];
  try{
    await Promise.all(Array.from({length:Math.min(workers,todo.length)},()=>new Promise((resolve,reject)=>{
      const w=new Worker(__filename);pool.push(w);
      function send(){if(next<todo.length)w.postMessage(todo[next++]);else resolve();}
      w.on("error",reject);
      w.on("exit",code=>{if(code!==0)reject(Error("worker exit "+code));});
      w.on("message",msg=>{
        if(msg.error){reject(Error(msg.error));return;}
        done++;
        if(done===todo.length||done%32===0)console.log(new Date().toISOString(),done+"/"+todo.length,
          Math.round(done*length*1000/(Date.now()-start))+" pairs/s");
        send();
      });send();
    })));
  }finally{await Promise.all(pool.map(w=>w.terminate()));}
  const summary=M.aggregate(tasks,load,bb,seedsForBootstrap(tasks[0]));
  Object.assign(summary,{signature,stage,seeds,blockSize:length,variant});
  const name=stage==="auto"?"simulation-summary":"simulation-"+stage+(stage==="development"?"-"+variant:"");
  fs.writeFileSync(path.join(out,name+".json"),JSON.stringify(summary,null,2));
  fs.writeFileSync(path.join(out,name+".csv"),M.csv(summary));
  const {pairs,deltaBB100,ci95}=summary.groups.all;
  console.log(JSON.stringify({pairs,deltaBB100,ci95,elapsedSeconds:(Date.now()-start)/1000}));
}
if(!isMainThread && require.main===module)parentPort.on("message",c=>{
  try{execute(c);parentPort.postMessage({ok:true});}
  catch(e){parentPort.postMessage({error:JSON.stringify(c)+" "+e.stack});}
});
else if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={mix,config,seeds,block,verify,matches,load,file,signature};
