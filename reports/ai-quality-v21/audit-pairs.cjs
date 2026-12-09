// Independently re-count the gzip checkpoints, without reading the simulator's accumulators.
const path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict"),zlib=require("node:zlib");
process.env.POKER_VALUE_VARIANT="combined";
const S=require("../../tools/simulate-ai-population.cjs");
const stage=process.argv[2]||"extended";
const summary=require("./simulation-"+stage+".json");
const {signature,seeds,groups,blockSize,bb}=summary;
assert.equal(signature,S.signature);
assert.deepEqual(seeds,[0x33005e17]);
const dir=path.join(__dirname,"blocks",signature.slice(0,16));
const count={},deals=new Set(),fields=new Set(),seats=new Set(),replayed=[];
const tags=new Map();
function total(key,x,y){
  const g=count[key]??={pairs:0,b:0,c:0};
  g.pairs++;g.b+=x;g.c+=y;
}
function raises(x,pre){return x.lines.filter(a=>(a[1]==="preflop")===pre).length;}
for(const seed of seeds)for(const n of [6,9])for(const depth of [18,40,100,160]){
  const cell=n+"-"+depth,blocks=groups["cell/"+cell].pairs/blockSize/seeds.length;
  const pathTo=path.join(dir,String(seed),cell);
  for(let j=0;j<blocks;j++){
    const f=path.join(pathTo,j+".json.gz");
    const block=JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));
    const c=S.config(seed,n,depth,j);
    assert.equal(block.signature,signature);
    assert.deepEqual(block.config,c);assert.equal(block.rows.length,blockSize);
    if(j===Math.floor(blocks*.73)+c.cell%Math.min(8,Math.ceil(blocks*.27))){
      const again=S.block(c);
      assert.deepEqual(again.rows,block.rows);
      replayed.push([cell,j]);
    }
    fields.add(c.field);seats.add(n+"/"+c.hero);
    for(const [i,r] of block.rows.entries()){
      const {b,c:a}=r;
      const {deal,decision,sampling}=S.seeds(c,i);
      assert.ok(deal!==decision&&decision!==sampling&&sampling!==deal);
      assert.ok(!deals.has(deal));deals.add(deal);
      for(const x of [a,b]){
        assert.equal(x.accepted,x.tableDecisions);assert.equal(x.checked,1);
        assert.ok(Number.isSafeInteger(x.net)&&x.net>=-depth*bb&&x.net<=(n-1)*depth*bb);
        assert.equal(x.streets.reduce((s,n)=>s+n,0),x.decisions);
        assert.equal(x.pots.reduce((s,n)=>s+n,0),x.decisions);
      }
      for(const k of ["all","cell/"+cell,"role/"+c.role,"position/"+r.position,"level/"+c.level,"mode/"+c.mode,
        "field/"+c.field,"stack/"+depth,"seat/"+c.hero,"table/"+n])total(k,b.net,a.net);
      if(c.mode==="C")total("fixed/"+c.field,b.net,a.net);
      if(b.firstIn)total("target/firstIn",b.net,a.net);
      if(b.cbet)total("target/flopCbet",b.net,a.net);
      if(b.flopValue)total("target/flopValue",b.net,a.net);
      if(b.blind)total("target/blind",b.net,a.net);
      const pre=raises(a,true)-raises(b,true),post=raises(a,false)-raises(b,false);
      const tag=pre<0?"fewer preflop raises":pre>0?"more preflop raises":post<0?"fewer postflop raises":
        post>0?"more postflop raises":a.vpip!==b.vpip?"VPIP changed":"same raise counts and VPIP";
      const t=tags.get(tag)||{pairs:0,differentNet:0,netBB:0};
      t.pairs++;t.differentNet+=Number(a.net!==b.net);t.netBB+=(a.net-b.net)/bb;tags.set(tag,t);
    }
  }
}
assert.equal(deals.size,groups.all.pairs);
for(const [k,g] of Object.entries(groups)){
  const x=count[k];assert.equal(g.pairs,x.pairs,k);assert.equal(g.baseline.net,x.b,k);assert.equal(g.candidate.net,x.c,k);
  assert.ok(Math.abs(g.deltaBB100-100*(x.c-x.b)/(bb*x.pairs))<1e-10);
}
for(const t of tags.values())t.contributionBB100=t.netBB*100/groups.all.pairs;
const audit={signature,stage,pairs:deals.size,groupsChecked:Object.keys(count).length,replayed,fields:[...fields],heroSeats:[...seats],
  descriptiveOnly:Object.fromEntries(tags)};
console.log(JSON.stringify(audit,null,2));
fs.writeFileSync(path.join(__dirname,"audit-"+stage+".json"),JSON.stringify(audit,null,2));
