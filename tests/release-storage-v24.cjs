"use strict";
// Synthetic data only. No device access and no overwrite of an existing export.
const assert=require("node:assert/strict"),fs=require("node:fs");
const S=require("../battle/session"),F=require("../web/full-backup");
const T=require("../training/session"),Scenario=require("../training/scenario-state");
function game(mode="training",size=6) {
  const account=S.initial(),commands=[],hands=[],learning=[];
  const events=[{id:"initial",type:"initialGrant",version:0,at:1,amount:account.wallet}];
  const data={account,commands,hands,events,learning};
  function send(type,payload={}) {
    const c=S.command(S.project(account),type,payload);
    const result=S.apply(account,c,{at:commands.length+2,seeds:[11,22,33],record:hands.at(-1),
      settled:events.find(e=>e.id==="settled:"+account.lastHandId),
      bots:{roster:require("../battle/value-release").roster,decide:(v,p,rngState)=>({action:{type:"fold"},rngState})}});
    commands.push({commandId:c.commandId,version:account.version,encoded:JSON.stringify(c)});
    events.push(...result.events);
    if(result.record)hands.push(result.record);
  }
  send("enter",{roomId:1,mode,size});send("start");
  function settle(){
    while(!account.session.hand.finished)send(account.session.hand.actor?"bot":"act",
      account.session.hand.actor?{}:{action:{type:"fold"}});
  }
  return {data,send,settle};
}
module.exports=game;

async function example(){
  const d=F.empty(),g=game();
  g.settle();g.send("leave");d.battle=g.data;
  d.profile={name:"模拟验收",avatar:"club"};
  d.preferences.fast="on";d.preferences.home={size:6,mode:"training",roomId:1};
  d.scenarioTraining={...Scenario.fresh(),favorites:["closure-v24"]};
  const state=T.fresh();
  assert(T.start(state,"mixed"));assert(T.submit(state,"fold"));
  d.preflopTraining.state=state;
  const request={mode:"fixed",hero:["As","Ah"],villain:["Ks","Kh"],board:[],samples:100,seed:5};
  const result=require("../web/equity")().analyze(request);
  d.research.history=[{id:"closure-equity-v24",time:"2026-12-10T00:00:00Z",
    name:"验收",note:"合成记录",request,result}];
  return F.encode(d,{platform:"web",appVersion:"V2.4"});
}

async function summarize(raw){
  const {data}=await F.decode(raw),a=data.battle.account;
  assert(a&&a.hands>0&&!a.session&&data.research.history.length>0);
  assert(data.preflopTraining.state?.events.length&&data.scenarioTraining?.favorites.length);
  assert(data.preferences.fast&&data.profile.name);
  const sections={};
  for(const k of F.sections)sections[k]=await F.hash(data[k]);
  return {wallet:a.wallet,hands:a.hands,history:data.research.history.length,
    training:data.preflopTraining.state.events.length,sections,hash:await F.hash(data)};
}
async function main([action,...paths]){
  if(action==="create"){
    assert.equal(paths.length,1);
    const raw=await example();
    console.log(JSON.stringify(await summarize(raw)));
    fs.writeFileSync(paths[0],raw,{flag:"wx"});
  }else{
    assert.equal(action,"compare");assert(paths.length>=2);
    const rows=await Promise.all(paths.map(p=>summarize(fs.readFileSync(p,"utf8"))));
    for(const row of rows.slice(1))assert.deepEqual(row,rows[0]);
    console.log(JSON.stringify({status:"passed",files:paths.length,summary:rows[0]}));
  }
}
if(require.main===module)main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
