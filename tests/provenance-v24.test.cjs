const test=require("node:test"),assert=require("node:assert/strict");
const T=require("../training/session"),S=require("../training/scenario-state"),G=require("../training/grading");
const R=require("../strategy-data/registry"),C=require("../data/strategy/catalog"),B=require("../battle/session");
const keys=["datasetId","datasetVersion","sourceType","qualityStatus"];
test("all released questions retain identity, grades and legacy review snapshots",()=>{
  let n=0,ev=0,ref=0;
  for(const file of Object.keys(C.chunks)){
    const raw=R.readChunk(file);
    for(let i=0;i<raw.length;i+=20){
      const pool=raw.slice(i,i+20);
      const state=S.reduce(S.fresh(),{type:"start",mode:"action",review:true,questions:pool},0,1);
      for(const [j,q] of [...state.round.questions,...state.round.reserve].entries()){
        const old=pool[j];
        assert.deepEqual(keys.map(k=>q[k]),keys.map(k=>R.provenance(old)[k]));
        assert.equal(S.identity(old),S.identity(q));
        for(const a of q.actions)assert.deepEqual(G.action(q,a.action),G.action(old,a.action));
        assert(!old.datasetId);n++;
        if(G.assess(q).eligible)ev++;else ref++;
      }
    }
  }
  assert.deepEqual([n,ev,ref],[3403,2621,782]);
});
test("missing quality or incompatible data cannot grant an EV grade",()=>{
  const q=R.readChunk(Object.keys(C.chunks)[0]).find(x=>G.assess(x).eligible);
  for(const change of [{qualityStatus:"missing"},{sourceType:"heuristic"},{datasetVersion:"other"},{datasetId:"unknown"}]){
    const altered={...q,...R.provenance(q),...change};
    assert.equal(G.action(altered,q.actions[0].action).kind,"reference");
  }
});
test("new chart and battle snapshots, old mistakes preserved",()=>{
  const t=T.fresh();T.start(t,"mixed");const q=t.round.questions[0];
  assert.equal(q.datasetId,"camp-preflop-6");assert.equal(q.datasetVersion,t.rangeVersion);
  const {mode,hero,opponent,hand}=q;const old={mode,hero,hand,...(opponent&&{opponent})};
  t.mistakes=[old];const saved=JSON.stringify(t.mistakes);
  T.start(t,"review");assert.equal(JSON.stringify(t.mistakes),saved);
  assert.deepEqual(t.round.questions[0],old);
  assert.equal(t.round.strategySource.qualityStatus,"qualitative");
  T.submit(t,require("../preflop/ranges").recommend(T.getSpot(old),hand).primary);
  assert.equal(t.events.at(-1).question.datasetId,"camp-preflop-6");
  const a=B.initial(),apply=(k,p={})=>B.apply(a,B.command(B.project(a),k,p),{seeds:[34,1,124]});
  apply("enter",{roomId:1,size:6,mode:"training"});let res=apply("start");
  while(!a.session.hand.finished)res=a.session.hand.actor?apply("bot"):apply("act",{action:{type:"fold"}});
  assert.equal(res.record.strategyVersion,"v21");
  assert.equal(res.record.datasetId,R.battleSource().datasetId);
  assert(res.record.decisions.length>0);
  assert.equal(res.record.decisions[0].datasetVersion,"v21");
  assert.equal(res.record.decisions[0].sourceType,"heuristic");
});
