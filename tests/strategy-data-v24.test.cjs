const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../strategy-data/registry"),S=require("../strategy-data/schema");
const catalog=require("../data/strategy/catalog"),library=require("../preflop/library");
test("teaching and missing nodes never manufacture estimates",async()=>{
  const q={tableSize:6,heroPosition:"BTN",mode:"open",street:"preflop",effectiveStackBB:100,hand:["As","Ah"]};
  const answer=await R.lookup(q);
  assert.equal(answer.status,"available");assert.equal(answer.sourceType,"heuristic");
  assert.equal(answer.frequency,null);assert.equal(answer.actionEV,null);
  assert.deepEqual(answer.teaching,library.recommend(library.getSpot(6,"open","BTN"),"AA"));
  assert.equal((await R.lookup({...q,effectiveStackBB:40})).status,"missing");
  assert.equal((await R.lookup({...q,mode:"vsThreeBet",heroPosition:"UTG",opponentPosition:"BB",hand:"72o"})).status,"unreachable");
  assert.equal((await R.lookup({...q,street:"river",board:["2s","3s","4c","6d","Ts"]})).status,"missing");
  assert.equal((await R.lookup({...q,street:"flop",board:["As","4c","6d"]})).status,"incompatible");
});
test("all existing rows retain their exact frequencies, EVs and scoring boundaries",async()=>{
  let total=0,ev=0;
  for(const file of Object.keys(catalog.chunks)){
    const rows=R.readChunk(file);
    await R.register(file,rows);
    for(const q of rows){
      const result=await R.lookup({questionId:q.questionId});
      assert.equal(result.status,"available");
      assert.deepEqual(result.frequency,q.actions.map(a=>a.frequency));
      assert.deepEqual(result.actionEV,q.actions.map(a=>a.evBB??null));
      assert.equal(result.scorable,q.gradingEligibility==="ev");total++;ev+=Number(result.scorable);
      assert.equal((await R.lookup({questionId:q.questionId,tableSize:6})).status,"incompatible");
    }
  }
  assert.deepEqual([total,ev],[3403,2621]);
  assert.equal(Object.keys(catalog.models).length,134);
  const file=Object.keys(catalog.chunks)[0],bad=R.readChunk(file);
  bad[0].actions[0].frequency=.9;await assert.rejects(R.register(file,bad));
  assert.equal((await R.lookup({questionId:"missing"})).actionEV,null);
});
test("hash, EV units, card blockers, weight, tree and solver authority are independent gates",async()=>{
  const file=Object.keys(catalog.chunks)[0],q=R.readChunk(file)[0];
  await R.register(file,R.readChunk(file));
  const b=await R.lookup({questionId:q.questionId});
  const record=await S.seal(b.record);
  await S.validate(record);
  await assert.rejects(S.validate({...record,contentHash:"0".repeat(64)}));
  for(const mutate of [x=>x.evUnit="USD",x=>x.range.ip[0].weight=-.01,
    x=>x.hand[0]=x.board[0],x=>x.betSizingTree=[{action:"bet",toBB:-1}],
    x=>x.frequency[0]=2,x=>x.datasetId="claimed-solver",x=>x.actionEV[0]=1e9]){
    const copy=structuredClone(record);mutate(copy);
    await assert.rejects(S.validate(await S.seal(copy)),String(mutate));
  }
});
