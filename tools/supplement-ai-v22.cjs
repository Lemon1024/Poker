// Additional precision check. Reuse the exact frozen Worker and its signed
// checkpoint path. Never pool these hands into the original Extended receipt.
const S=require("./simulate-ai-v22.cjs"),fs=require("node:fs"),path=require("node:path");
const {Worker}=require("node:worker_threads"),assert=require("node:assert/strict");
const seed=0x6b77ac43;
function tasks(){
  return S.tasks("standard").map(c=>S.config(seed,c.size,c.depth,c.index));
}
function pin(){
  S.freeze();
  const extended=JSON.parse(fs.readFileSync(path.join(S.out,"extended-receipt.json")));
  assert.equal(extended.signature,S.signature);assert.equal(extended.pairs,800000);
  const proof=S.proof({...S.domains,supplement:seed});
  const record={signature:S.signature,pairs:160000,seed,proof,runner:S.digest(fs.readFileSync(__filename)),
    design:S.digest(fs.readFileSync(path.join(S.out,"supplement-design.md")))};
  const f=path.join(S.out,"supplement-freeze.json");
  if(fs.existsSync(f))assert.deepEqual(JSON.parse(fs.readFileSync(f)),record);
  else fs.writeFileSync(f,JSON.stringify(record,null,2),{flag:"wx"});
}
async function run(){
  pin();
  const list=tasks(),workers=[],hashes=[],start=Date.now();
  let next=0,done=0,delta=0;
  try{
    await Promise.all(Array.from({length:14},()=>new Promise((resolve,reject)=>{
      const w=new Worker(require.resolve("./simulate-ai-v22.cjs"));workers.push(w);
      let index;
      function send(){
        if(next===list.length)return resolve();
        index=next++;w.postMessage(list[index]);
      }
      w.on("error",reject);
      w.on("exit",code=>{if(code)reject(Error("worker exit "+code));});
      w.on("message",msg=>{
        hashes[index]=msg.sha256;delta+=msg.delta;
        if(++done%160===0)console.log(new Date().toISOString(),done+"/"+list.length);
        send();
      });
      send();
    })));
  }finally{await Promise.all(workers.map(w=>w.terminate()));}
  const receipt={stage:"supplement",signature:S.signature,seed,pairs:done*50,deltaBB100:delta*2/done,
    seconds:(Date.now()-start)/1000,blocksHash:S.digest(JSON.stringify(hashes))};
  fs.writeFileSync(path.join(S.out,"supplement-receipt.json"),JSON.stringify(receipt,null,2));
  console.log(receipt);
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={tasks,pin};
