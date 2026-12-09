// One public decision changes per branch. The base deal and all later random streams stay paired.
const {Worker,isMainThread,parentPort,workerData}=require("node:worker_threads");
const S=require("./simulate-ai-population.cjs"),M=require("./ai-simulation-metrics.cjs");
const E=require("../battle/engine"),O=require("../battle/opponent-model"),B=require("../battle/stable-bots");
const T=require("../battle/board-texture"),score=require("../web/equity")().score;
const {sb,bb}=require("../battle/config").rooms[0];
const seed=0x1100a17d,blocks=40;
const selected=process.argv.includes("--selected")?require("../battle/value-bots")(B):null;
function alternative(v,d,profile) {
  if(selected){
    const r=selected.adjust(v,profile,d);
    if(r===d)return;
    return {...r.action,key:r.diagnostic.change,row:r.diagnostic.candidates.find(x=>x.type==="raise"&&x.raiseTo===r.action.raiseTo)};
  }
  const {diagnostic:g,action:a}=d,L=v.legal;
  if(g.fallback||g.locked.length||g.terminal)return;
  if(v.street==="preflop"&&v.seat===v.bigBlindSeat&&g.raises===1&&L.call&&g.effectiveBB<=40){
    if(a.type==="call"||a.type==="fold")return {type:a.type==="call"?"fold":"call",key:"blind-"+a.type};
  }
  if(v.street!=="flop")return;
  const made=v.hole[0]>>2===v.hole[1]>>2||v.hole.some(x=>v.board.some(y=>(y>>2)===(x>>2)))||g.hand.category>=4;
  if(g.raises>=2&&made&&L.call&&["call","fold"].includes(a.type)){
    return {type:a.type==="call"?"fold":"call",key:"reraise-"+a.type};
  }
  if(a.type!=="check"||!L.canRaise||g.raises)return;
  const row=g.candidates.filter(x=>x.type==="raise"&&!x.jam&&Number.isFinite(x.value)&&
    x.risk<=g.eligiblePot*.8&&x.risk<=v.players[v.seat].stack*.6)
    .sort((x,y)=>Math.abs(x.risk/g.eligiblePot-.6)-Math.abs(y.risk/g.eligiblePot-.6))[0];
  if(!row)return;
  const t=T.analyze(v.board,v.hole,g.opponents);
  const key=made?(g.opponents===1?"passive":"multi"):t.draw.effectiveOutsEstimate>=3?"draw":
    t.draw.overcards>=1?"high":"air";
  if(key==="air")return;
  return {type:"raise",raiseTo:row.raiseTo,key,row};
}
function play(h,c,reads,random,turns,events){
  while(!h.finished){
    const seat=h.actor,v=E.view(h,seat);v.reads=reads;
    const rng=S.mix(random.decision^Math.imul(1+seat,0x9e3779b1)^Math.imul(++turns[seat],0x85ebca6b));
    const d=B.decide(v,c.roster[seat],rng,{cacheSize:0});
    const alt=events&&alternative(v,d,c.roster[seat]);
    if(alt){
      const action=alt.type==="raise"?{type:"raise",raiseTo:alt.raiseTo}:{type:alt.type};
      const other=play(E.act(h,action),c,reads,random,turns.slice());
      const g=d.diagnostic,r=alt.row,groups=["all","stack"+c.depth,g.preflopRaiser?"pfr":"other",
        g.opponents===1?"hu":g.opponents===2?"three":"many",c.depth<=40?"short":"deep"];
      if(r){
        groups.push(g.hand.strength>=.64?"top+":g.hand.strength>=.36?"middle":"unpaired",
          r.weakerCalls>=r.call*.4?"paid":"lowPaid",r.value>g.share*g.realized*g.projectedPot?"aboveCheck":"belowCheck",
          r.calledShare>=.46?"share46+":r.calledShare>=.3?"share30":"shareLow");
      }else groups.push(g.share*g.realized<g.price?"expensive":"priced");
      const resp={call:0,raise:0,callBetter:0,raiseBetter:0};
      if(r){
        const own=score(other.players[seat].hole,v.board);
        for(const x of other.history.slice(h.history.length+1)){
          if(x.street!==v.street||x.seat===seat)break;
          if(x.type==="call"||x.type==="raise"){
            resp[x.type]++;
            if(score(other.players[x.seat].hole,v.board)>own)resp[x.type+"Better"]++;
            if(x.type==="raise")break;
          }
        }
      }
      events.push({seat,key:alt.key,groups,resp,net:other.result.net[seat]});
    }
    h=E.act(h,d.action);
  }
  S.verify(h);return h;
}
function probe(c){
  const stacks=Array(c.size).fill(c.depth*bb),id=[c.seed,c.cell,c.index].join("-"),out={};
  let memory;
  for(let i=0;i<50;i++){
    const random=S.seeds(c,i),button=(c.index+i)%c.size,events=[];
    const h=play(E.startHand({stacks,button,sb,bb,handId:id+"-"+i,seed:random.deal}),c,
      O.read(memory,id,c.roster),random,new Uint8Array(c.size),events);
    for(const x of events)for(const group of x.groups){
      const row=out[x.key+"/"+group]??={count:0,sum:0,call:0,raise:0,callBetter:0,raiseBetter:0};
      row.count++;row.sum+=(x.net-h.result.net[x.seat])/bb;
      for(const k in x.resp)row[k]+=x.resp[k];
    }
    memory=O.update(memory,id,c.roster,{handId:h.id,startStacks:stacks,bb,history:h.history,button,board:h.board,
      shown:h.result.shown.map(({seat})=>({seat}))});
  }
  return out;
}
async function main(){
  const cells=[6,9].flatMap(n=>[18,40,100,160].map(d=>[n,d]));
  const results=await Promise.all(cells.map(cell=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:cell,argv:process.argv.slice(2)});
    w.once("message",resolve);w.once("error",reject);
  })));
  const groups={};
  for(const block of results.flat())for(const [k,row] of Object.entries(block))(groups[k]??=[]).push(row);
  const summary={seed,hands:cells.length*blocks*50,groups:{}};
  for(const [k,rows] of Object.entries(groups)){
    const total=key=>rows.reduce((a,x)=>a+x[key],0),count=total("count");
    summary.groups[k]={count,delta:total("sum")/count,ci:M.interval(rows,seed)?.map(x=>x/100),
      callers:total("call"),strongerCall:total("callBetter"),raises:total("raise"),strongerRaise:total("raiseBetter")};
    if(k.endsWith("/all"))console.log(k,count,summary.groups[k].delta,summary.groups[k].ci);
  }
  if(selected&&(!summary.groups["reraise/all"]||summary.groups["blind-call/all"]))throw Error("probe variant mismatch");
  require("node:fs").writeFileSync(require("node:path").join(process.env.POKER_REPORT_DIR,selected?"selected-node.json":"single-node.json"),JSON.stringify(summary,null,2));
}
if(isMainThread)main().catch(e=>{console.error(e);process.exitCode=1;});
else parentPort.postMessage(Array.from({length:blocks},(_,i)=>probe(S.config(seed,...workerData,i))));
