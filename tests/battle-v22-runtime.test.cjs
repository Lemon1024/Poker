const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const B=require("../battle/value-release"),C=require("../battle/strategy-evaluator")(B);
const E=require("../battle/engine"),{fixture}=require("../tools/calibrate-humanization.cjs");
function load(page,search){
  const box=vm.createContext({URLSearchParams,location:{search},structuredClone});
  const file=require("node:path").resolve(__dirname,"..",page);
  for(const [,src] of fs.readFileSync(file,"utf8").matchAll(/<script defer src="([^"]+\.js)"/g)){
    if(src.endsWith("session.js")&&!src.startsWith("training/"))break;
    if(src.startsWith("training/")||/navigation|player-profile/.test(src))continue;
    vm.runInContext(fs.readFileSync(require("node:path").resolve(file,"..",src),"utf8"),box);
  }
  return vm.runInContext("BattleBots",box);
}
test("home, table and Node default to V2.1 and opt into V2.2 only by name",async()=>{
  for(const page of ["index.html","battle/index.html"]){
    for(const q of ["","?aiQuality=v21","?aiQuality=other","?aiQuality=v22"]){
      const actual=load(page,q),expected=q.endsWith("22")?C:B;
      for(const street of ["preflop","flop","turn","river"]){
        const v=E.view(fixture(6,100,3,street,true,17),0);
        const args=[v,{ability:.82,role:"tag",sizing:0,appetite:0},87];
        const digest=({action,basis,rngState})=>JSON.stringify([action,basis,rngState]);
        assert.equal(digest(actual.decide(...args)),digest(expected.decide(...args)),page+q+street);
        assert.equal(digest(await actual.decideWorker(...args)),digest(expected.decide(...args)));
      }
    }
  }
});
test("appassets lists all V2.2 modules in both offline allowlists",()=>{
  for(const file of ["battle/postflop-policy.js","battle/strategy-evaluator.js"]){
    for(const path of ["tools/android_release.py","android/src/org/rivernotes/poker/MainActivity.java"])
      assert.ok(fs.readFileSync(require.resolve("../"+path),"utf8").includes(file.slice(7)));
  }
});
test("Android accepts the exact experiment parameter only on the two entry pages",()=>{
  const src=fs.readFileSync(require.resolve("../android/src/org/rivernotes/poker/MainActivity.java"),"utf8");
  assert.match(src,/\(HOME \+ "\?aiQuality=v22"\)\.equals\(url\)/);
  assert.match(src,/\(BATTLE \+ "\?aiQuality=v22"\)\.equals\(url\)/);
  assert.match(src,/uri\.getQuery\(\) != null && !experiment\(/);
  assert.match(src,/!request\.isForMainFrame\(\).*experiment\(url\)/);
});
test("Node session uses V2.1 by default, supports explicit injection, and keeps challenge records private",()=>{
  const session=require("../battle/session");
  for(const experiment of [false,true]){
    const account=session.initial(),runtime={seeds:[71,92,101]};
    if(experiment)runtime.bots=C;
    const apply=(type,payload)=>session.apply(account,session.command(session.project(account),type,payload),runtime);
    apply("enter",{mode:"challenge",size:6,roomId:1});
    let post=0;
    for(let hand=0;hand<4;hand++){
      apply("start");
      const s=account.session,deal=s.dealRng;
      let result;
      while(!s.hand.finished){
        const h=s.hand,view=E.view(h,h.actor);
        if(h.actor===0)result=apply("act",{action:{type:view.legal.check?"check":"call"}});
        else{
          const d=(experiment?C:B).decide(session.botView(s,view),s.roster[h.actor],s.botRng);
          if(view.street!=="preflop")post++;
          result=apply("bot");
          assert.equal(s.botRng,d.rngState);
          assert.equal(s.hand.history.at(-1).type,d.action.type);
          if(d.action.type==="raise")assert.equal(s.hand.history.at(-1).streetBet,d.action.raiseTo);
          if(!s.hand.finished)assert.deepEqual(s.botBases.at(-1).basis,d.basis);
        }
        assert.equal(s.dealRng,deal);
        assert.doesNotMatch(JSON.stringify(session.project(account)),/botBases|diagnostic|candidates|readSamples/);
      }
      assert.equal(result.record.botBases,undefined);
      if(!s.stacks[0])break;
    }
    assert.ok(post>0);
  }
});
