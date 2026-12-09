// Independent cross-foot of the R1 evidence. No bot decisions are altered.
const fs=require("node:fs"),assert=require("node:assert/strict"),path=require("node:path");
process.env.POKER_V22_RUN="r1";
const S=require("../../tools/simulate-ai-v22.cjs");
const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,f+".json")));
const previous=read("hashes-before"),s=read("simulation-summary"),v=read("river-extended"),gate=read("release-gate");
S.freeze();
assert.equal(previous.signature,require("../ai-quality-v22/hashes-after.json").signature);
assert.equal(s.signature,S.signature);assert.equal(v.signature,S.signature);assert.equal(gate.signature,S.signature);
for(const p of ["battle/stable-bots.js","battle/value-release.js","battle/value-bots.js","battle/engine.js","battle/store.js"])
  assert.equal(S.inputs[p],previous.hashes[p]);
assert.equal(S.proof().prefixes.length,39);
const hashes=[],deals=new Set(),cells={},counts={baseline:{},shadow:{}};
let opportunities=0,missing=0,shadow=0,route=0,base=0,candidate=0,conditional=0,calls=0,old=0,err=0,catchReturn=0;
for(const c of S.tasks("extended")){
  const b=S.load(c);hashes.push(b.sha256);
  for(const [i,row] of b.rows.entries()){
    const key=S.seeds(c,i).deal;assert.ok(!deals.has(key));deals.add(key);
    cells[c.cell]=(cells[c.cell]||0)+1;
    const {a,b:ref,river:r}=row;
    assert.ok(a.checked&&ref.checked);base+=ref.net;candidate+=a.net;
    const found=x=>x.street==="river"&&x.made&&x.first;
    assert.equal(ref.actions.some(found),!!r);
    if(r){
      opportunities++;conditional+=a.net-ref.net;shadow+=r.net-ref.net;route+=a.net-r.net;
      assert.equal(a.actions.some(found),r.reached);
      missing+=+!r.reached;
      for(const [arm,k] of [["baseline",r.oldPaid],["shadow",r.paid]])counts[arm][k]=(counts[arm][k]||0)+1;
    }
    for(const x of a.actions){
      if(x.ifCall==null)continue;
      assert.ok([x.ifCall,x.referenceEV,x.callEV].every(Number.isFinite));
      if(x.type==="call"){
        calls++;catchReturn+=x.ifCall;assert.equal(x.ifCall,c.depth*S.bb+a.net-x.stack);
      }
      if(x.referenceType==="call"){old++;err+=Math.abs(x.callEV-x.ifCall)-Math.abs(x.referenceEV-x.ifCall);}
    }
  }
  if([32,3200,16000].includes(hashes.length)){
    const stage=({32:"smoke",3200:"standard",16000:"extended"})[hashes.length],receipt=read(stage+"-receipt");
    assert.equal(receipt.signature,S.signature);assert.equal(receipt.seed,S.domains.confirmation);
    assert.equal(receipt.pairs,deals.size);assert.equal(receipt.blocksHash,S.digest(JSON.stringify(hashes)));
    assert.equal((candidate-base)*100/S.bb/deals.size,receipt.deltaBB100);
    const report=stage==="extended"?s:read("simulation-"+stage);
    assert.equal(report.blocksHash,receipt.blocksHash);assert.equal(report.replayed.length,8);
  }
}
assert.equal(deals.size,800000);
assert.equal(Object.keys(cells).length,8);assert.ok(Object.values(cells).every(n=>n===100000));
assert.equal(conditional,shadow+route);
assert.equal(opportunities,s.groups["target/riverValue"].pairs);assert.equal(missing,v.groups["reached/false"].n);
assert.equal(base,s.groups.all.baseline.netChips);assert.equal(candidate,s.groups.all.candidate.netChips);
assert.equal(conditional*100/S.bb/opportunities,s.groups["target/riverValue"].deltaBB100);
assert.equal(shadow/S.bb/opportunities,v.groups.shadow.meanBB);assert.deepEqual(counts,v.payments);
assert.equal(old,v.groups["matched/original-call/original"].n);
assert.equal(err/S.bb/old,v.groups["matched/original-call/absoluteErrorChange"].meanBB);
assert.equal(calls,v.groups["catch/call"].n);assert.equal(catchReturn/S.bb/calls,v.groups["catch/call"].meanBB);
assert.equal(gate.default,"V2.1");assert.equal(gate.verdict,"PASS");assert.ok(Object.values(gate.checks).every(Boolean));
assert.equal(gate.deltaBB100,s.groups.all.deltaBB100);assert.equal(v.blocksHash,s.blocksHash);
assert.ok(s.groups["target/riverValue"].ci95[0]>0&&v.groups.shadow.ci95BB[0]>0);
console.log(JSON.stringify({signature:S.signature,blocksHash:s.blocksHash,blocks:hashes.length,pairs:deals.size,
  cells,opportunities,missing,base,candidate,conditional,shadow,route,calls,old,counts,verdict:gate.verdict},null,2));
