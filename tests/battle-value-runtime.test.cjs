const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const B=require("../battle/stable-bots"),C=require("../battle/value-bots")(B);
const E=require("../battle/engine"),legacy=require("../battle/bots");
const released=true;
function load(search){
  const box={URLSearchParams,location:{search},BattleBots:{...legacy},BattleEngine:E,
    BattleTexture:require("../battle/board-texture"),createPokerEngine:require("../web/equity"),
    BattlePreflopPolicy:require("../battle/preflop-policy"),BattleShowdownPolicy:require("../battle/showdown-policy"),
    createBattleAnalysis:require("../battle/review").createBattleAnalysis};
  for(const path of ["stable-bots","value-bots","value-release"])
    vm.runInNewContext(fs.readFileSync(require.resolve("../battle/"+path),"utf8"),box);
  return box.BattleBots;
}
test("offline entry points load the same policy chain and keep both opt-ins reproducible",()=>{
  for(const file of ["index.html","battle/index.html"]){
    const html=fs.readFileSync(require.resolve("../"+file),"utf8");
    let prev=-1;
    for(const name of ["bots","stable-bots","value-bots","value-release","session","store"]){
      const index=html.indexOf('src="'+(file==="index.html"?"battle/":"")+name+'.js"');
      assert.ok(index>prev,file+" "+name);prev=index;
    }
  }
  const selected=released?C:B;
  const paths=[[load(""),selected],[load("?aiQuality=other"),selected],[load("?aiQuality=stable"),B],
    [load("?aiQuality=v21"),C],[load("?aiQuality=v2"),legacy],[require("../battle/value-release"),selected]];
  const profile={role:"standard",ability:1,sizing:0,appetite:0};
  let changed=0;
  for(let seed=1;seed<=40;seed++){
    let h=E.startHand({stacks:Array(6).fill(80),button:0,bb:2,sb:1,handId:"release",seed});
    while(h.actor!==0)h=E.act(h,{type:"fold"});
    h=E.act(h,{type:"raise",raiseTo:5});
    while(h.street==="preflop")h=E.act(h,{type:h.actor===1?"fold":"call"});
    h=E.act(h,{type:"check"});
    const args=[E.view(h,0),profile,seed];
    const digest=bot=>{
      const d=bot.decide(...args);
      return JSON.stringify([d.action,d.rngState,d.basis]);
    };
    changed+=Number(digest(B)!==digest(C));
    for(const [actual,expected] of paths)assert.equal(digest(actual),digest(expected));
  }
  assert.ok(changed>=3);
});
