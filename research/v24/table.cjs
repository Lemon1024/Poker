const E=require("../../battle/engine"),V=require("../../battle/value-release"),Lab=require("./range-lab");
const assert=require("node:assert/strict"),crypto=require("node:crypto");
const roles=Object.keys(Lab.profiles);
const seed=key=>crypto.createHash("sha256").update(key).digest().readUInt32LE(0);
function setup(domain,i){
  const key=domain+"/"+i,size=[6,9][i%2],depth=[18,40,100,160][(i>>1)%4],room=1+Math.floor(i/8)%6;
  const button=(Math.floor(i/48)+Math.floor(i/8)+Math.floor(i/2))%size;
  const roster=V.roster(room,size,seed(key+"/seats"));
  roster[0]={...roster[1],name:"actor"};
  for(let seat=0;seat<size;seat++)roster[seat].role=roles[(seat+Math.floor(i/48)+i%6)%6];
  const h=E.startHand({stacks:Array(size).fill(depth*2),button,sb:1,bb:2,seed:seed(key+"/deal"),handId:String(i)});
  return {key,size,depth,room,button,roster,h};
}
function step(t,h,policy=V.decide){
  const seat=h.actor,v=E.view(h,seat),p=t.roster[seat];
  assert(v.players.every(x=>x.seat===seat||!("hole" in x)));
  v.roles=t.roster.map(p=>p.role);
  const nth=v.history.filter(a=>a.seat===seat&&a.type!=="sb"&&a.type!=="bb").length;
  const rng=seed(t.key+"/action/"+seat+"/"+nth);
  const d=policy(v,p,rng);
  return {v,p,rng,d,next:E.act(h,d.action)};
}
function valid(t,h){
  assert(h.finished);assert.equal(h.result.net.reduce((a,b)=>a+b,0),0);
  assert.equal(h.players.reduce((n,x)=>n+x.stack,0),t.size*t.depth*2);
  E.validate(h);
}
module.exports={setup,step,valid,roles,seed};
if(require.main===module){
  const data=Object.fromEntries(roles.map(r=>[r,{hands:0,vpip:0,pfr:0,post:0,bets:0,netBB:0}]));
  for(let i=0;i<288;i++){
    const t=setup("poker/v24/role-smoke/1",i);
    let h=t.h;
    while(!h.finished)h=step(t,h).next;
    valid(t,h);
    t.roster.forEach((p,s)=>{
      const row=data[p.role],own=h.history.filter(a=>a.seat===s);
      const pre=own.filter(a=>a.street==="preflop"),post=own.filter(a=>a.street!=="preflop");
      row.hands++;row.vpip+=Number(pre.some(a=>a.type==="raise"||a.type==="call"));
      row.pfr+=Number(pre.some(a=>a.type==="raise"));row.post+=post.length;
      row.bets+=post.filter(a=>a.type==="raise").length;row.netBB+=h.result.net[s]/2;
    });
  }
  for(const r of Object.values(data)){
    r.vpipRate=r.vpip/r.hands;r.pfrRate=r.pfr/r.hands;r.betRate=r.post?r.bets/r.post:null;
  }
  console.log(JSON.stringify(data));
  assert(data.caller.vpipRate>data.careful.vpipRate&&data.maniac.pfrRate>data.caller.pfrRate);
}
