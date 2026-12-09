const assert=require("node:assert/strict"),fs=require("node:fs"),crypto=require("node:crypto");
const root="reports/ai-quality-v22-r2/";
const domains=require("../"+root+"domains.json"),before=process.env.POKER_VALUE_VARIANT;
process.env.POKER_VALUE_VARIANT="combined";
const {mix,config,seeds,verify}=require("./simulate-ai-population.cjs");
if(before==null)delete process.env.POKER_VALUE_VARIANT;else process.env.POKER_VALUE_VARIANT=before;
const E=require("../battle/engine"),O=require("../battle/opponent-model"),V=require("../battle/value-release");
const R=require("../battle/strategy-evaluator")(V),hand=require("../battle/river-hand-r2")();
const digest=x=>crypto.createHash("sha256").update(x).digest("hex");
const json=(name,obj)=>fs.writeFileSync(root+name,JSON.stringify(obj,null,2));
const roles=["tag","standard","lag","caller","careful","maniac"];
const profile=(role,ability=.82)=>({role,ability,appetite:0,sizing:0});
const act=(h,type,raiseTo)=>E.act(h,{type,raiseTo});
function publicView(h,reads){
  const v=E.view(h,h.actor);
  if(v.players.some(p=>p.seat!==v.seat&&p.hole)||v.deck||v.burns||v.rngState)throw Error("private projection");
  v.reads=reads;
  return v;
}
function fixture(domain,i){
  const seed=domains[domain],deal=mix(seed^i),decision=mix(seed^i^0x40000000),sampling=mix(seed^i^0x80000000);
  let h=E.startHand({stacks:Array(6).fill([80,200,320][sampling%3]),button:0,sb:1,bb:2,seed:deal,handId:domain+"-"+i});
  while(h.actor!==0)h=act(h,"fold");
  h=act(act(act(h,"raise",5),"fold"),"call");
  const ip=!!(sampling&8),seat=ip?0:2,other=ip?2:0;
  // Exogenous lines and test portraits, independent of the eventual showdown.
  for(const [amount,bit] of [[4,16],[8,32]]){
    if(sampling&bit){
      if(sampling&(bit<<3))h=act(h,"check");
      h=act(act(h,"raise",amount),"call");
    }else h=act(act(h,"check"),"check");
  }
  const role=roles[(sampling>>>10)%roles.length],samples=[0,12,48][(sampling>>>14)%3];
  const roster=Array.from({length:6},(_,j)=>profile(j===other?role:"standard"));
  const reads=O.read(null,"fixed",roster,true);
  for(const r of Object.values(reads[other])){
    r.samples=samples;r.confidence=samples===0?"low":samples===12?"medium":"high";
    r.mean=(r.mean*12+Math.round(samples*r.mean))/(12+samples);
  }
  return {h,seat,other,role,samples,roster,reads,decision,sampling};
}
const roll=(seed,seat,n)=>mix(seed^Math.imul(1+seat,0x9e3779b1)^Math.imul(n,0x85ebca6b));
function facing(domain,i){
  let {h,seat,other,role,samples,roster,reads,decision,sampling}=fixture(domain,i);
  if(h.actor===seat)h=act(h,"check");
  // The opponent selects hands using its own public view. Randomized actual
  // prices break the correlation of size and role in this stress test.
  const bot=(sampling>>>20)%10===0?R:V;
  const bet=bot.decide(publicView(h,reads),roster[other],roll(decision,other,1));
  if(bet.action.type!=="raise")return;
  const size=[1/3,.5,.75,1,1.25][(sampling>>>24)%5];
  h=act(h,"raise",Math.min(E.legalActions(h).maxRaiseTo,Math.round(size*E.view(h,other).pot)));
  assert.equal(h.actor,seat);
  const v=publicView(h,reads),p=roster[seat],seed=roll(decision,seat,1);
  return {v,p,h,seed,role,samples};
}
function checkSeeds(){
  const old=require("../"+root+"hashes-before.json"),past=new Set([...old.historical,
    ...Object.values(require("../"+root+"seed-inventory.json")).flat()]);
  const prefixes=new Set(old.historical.flatMap(s=>[s>>>20,(s^0x40000000)>>>20,(s^0x80000000)>>>20]));
  const checked={};
  for(const [name,seed] of Object.entries(domains)){
    assert(!past.has(seed));
    for(const bit of [0,0x40000000,0x80000000]){
      const prefix=(seed^bit)>>>20;
      assert(!prefixes.has(prefix));prefixes.add(prefix);
      if(name==="reference")continue;
      const fixed=name.startsWith("fixed");
      for(let k=0;k<(fixed?500000:800000);k++){
        if(!fixed&&name!=="confirmation"&&k%100000>=10000)continue;
        assert(!past.has(mix(seed^k^bit)),"historic individual key "+name+"/"+k);
        checked[name]=(checked[name]||0)+1;
      }
    }
  }
  return {domains,checked,prefixes:[...prefixes],past:past.size,collisions:0};
}
if(require.main===module){const proof=checkSeeds();json("key-proof.json",proof);console.log(proof.checked);}
module.exports={E,O,V,R,hand,verify,mix,config,seeds,publicView,act,domains,root,roll,json,digest,fixture,facing,checkSeeds};
