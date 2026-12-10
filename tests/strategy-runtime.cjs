/* Compare the full immutable answers, including provenance and uncertainty. */
const assert=require("node:assert/strict"),S=require("../strategy-data/schema"),R=require("../strategy-data/registry");
const catalog=require("../data/strategy/catalog");
async function compare({navigate,js}){
  const q=R.readChunk(Object.keys(catalog.chunks)[0])[0];
  const results=[];
  for(const [page,queries] of [
    ["preflop/index.html",[{tableSize:6,street:"preflop",mode:"open",heroPosition:"BTN",hand:"AKs",effectiveStackBB:100},
      {tableSize:9,street:"preflop",mode:"vsOpen",heroPosition:"BB",opponentPosition:"SB",hand:"T9s",effectiveStackBB:100}]],
    ["training/scenario.html",[{questionId:q.questionId},{questionId:q.questionId,tableSize:6},
      {street:"river",tableSize:9,hand:["Ks","As"],board:["3s","4s","5d","Qh","6c"]}]]]){
    await navigate(page);
    for(const query of queries){
      const expected=await R.lookup(query);
      const actual=await js("(async()=>{const r=await StrategyData.lookup("+JSON.stringify(query)+");"+
        "return {status:r.status,hash:await StrategySchema.hash(r)};})()");
      assert.equal(actual.status,expected.status);
      assert.equal(actual.hash,await S.hash(expected));results.push({page,...actual});
    }
  }
  return results;
}
module.exports=compare;
if(require.main===module)(async()=>{
  const {chromium}=require(process.env.POKER_PLAYWRIGHT||"playwright"),{pathToFileURL}=require("node:url"),path=require("node:path");
  const browser=await chromium.launch({headless:true,executablePath:process.env.POKER_BROWSER});
  try{
    const p=await browser.newPage({offline:true}),errors=[];p.on("pageerror",e=>errors.push(e.message));
    const rows=await compare({navigate:f=>p.goto(pathToFileURL(path.resolve(f)).href),js:s=>p.evaluate(s)});
    assert.deepEqual(errors,[]);console.log(JSON.stringify(rows));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
