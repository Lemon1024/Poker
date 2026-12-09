// Materialize an isolated, hash-checked historical evaluator for after-hand
// repricing. Only the two modified sources need to be archived in the report.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const previous=require("../reports/ai-quality-v22/hashes-after.json");
const root=path.resolve(__dirname,".."),dir=path.join(root,".work","river-reference",previous.signature);
function prepare(write=false){
  for(const [file,hash] of Object.entries(previous.inputs)){
    if(!/^(battle|strategy|web|preflop)\/[\w-]+\.js$/.test(file))continue;
    const old=["battle/strategy-evaluator.js","battle/postflop-policy.js"].includes(file);
    const input=old?path.join(root,"reports/ai-quality-v22-r1/reference",path.basename(file)+".txt"):path.join(root,file);
    const dest=path.join(dir,file);
    if(write&&!fs.existsSync(dest)){
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.copyFileSync(input,dest,fs.constants.COPYFILE_EXCL);
    }
    assert.equal(crypto.createHash("sha256").update(fs.readFileSync(dest)).digest("hex"),hash,file);
  }
  return require(path.join(dir,"battle/strategy-evaluator"))(require(path.join(dir,"battle/value-release")));
}
if(require.main===module){prepare(true);console.log("verified V2.2",previous.signature);}
module.exports={prepare};
