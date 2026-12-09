const fs=require("node:fs"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const path=require("node:path");
process.env.POKER_VALUE_VARIANT="combined";
const S=require("../../tools/simulate-ai-population.cjs");
const digest=file=>crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const inputs=Object.keys(require.cache).filter(f=>!f.includes(path.sep+"reports"+path.sep)).map(f=>path.relative(process.cwd(),f).split(path.sep).join("/"));
const seeds=[260209,0x1100a17d,0x2200beef,0x33005e17];
const mask=0xfff00000,prefixes=seeds.flatMap(seed=>[0,0x40000000,0x80000000].map(bit=>((seed^bit)&mask)>>>0));
assert.equal(new Set(prefixes).size,prefixes.length);
assert.ok(8*100000<2**20);
const record={signature:S.signature,inputs:Object.fromEntries(inputs.map(file=>[file,digest(file)])),seeds,prefixes};
const name=path.join(__dirname,"frozen.json");
if(fs.existsSync(name))assert.deepEqual(record,JSON.parse(fs.readFileSync(name)));
else {
  assert.ok(fs.readFileSync("battle/value-release.js","utf8").includes("const released=false"));
  fs.writeFileSync(name,JSON.stringify(record,null,2),{flag:"wx"});
}
console.log(record.signature,inputs.length,"inputs,",prefixes.length,"disjoint seed prefixes");
