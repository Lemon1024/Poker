// Browser-only incumbent. Construct the archival factory from the verified live baseline, never from Git.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,"../.."),before=require("./hashes-before.json");
const result=require("./simulation-extended.json").groups;
assert.ok(result.all.deltaBB100<0||result.all.ci95[0]<-.25||result["target/firstIn"].ci95[0]<=0||result["target/flopCbet"].ci95[0]<=0);
const deps=[["board-texture","BattleTexture"],["bluff-policy","BattleBluff"],["opponent-model","BattleOpponents"],["bots","BattleBots"]];
const src=["// Frozen V1 decision policy. Source and hashes: reports/ai-quality-v2/freeze-stable.cjs.",
  "// Keep the public session projection and the rules shared. No runtime fetching or eval.",
  "function createBattleStableBots() {"];
for(const [file,name] of deps){
  const key="battle/"+file+".js",bytes=fs.readFileSync(path.join(root,".work/ai-quality-v2-baseline",key));
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),before[key],key);
  const text=bytes.toString("utf8").replaceAll("\r\n","\n");
  const begin=text.indexOf("function create"+name+"("),end=text.indexOf("\nconst "+name,begin);
  assert.ok(begin>=0&&end>begin);
  src.push(text.slice(begin,end).split("\n").map(line=>line?"  "+line.trimEnd():"").join("\n"));
  src.push(name==="BattleBots"?"  return createBattleBots();":"  const "+name+"=create"+name+"();");
}
src.push("}","const BattleUseCandidate=new URLSearchParams(location.search).get('aiQuality')==='v2';",
  "if(!BattleUseCandidate)Object.assign(BattleBots,createBattleStableBots());","");
const file=path.join(root,"battle/stable-bots.js"),content=src.join("\n");
if(fs.existsSync(file))assert.equal(fs.readFileSync(file,"utf8").replaceAll("\r\n","\n"),content);
else fs.writeFileSync(file,content,{flag:"wx"});
console.log(file,crypto.createHash("sha256").update(content).digest("hex"));
