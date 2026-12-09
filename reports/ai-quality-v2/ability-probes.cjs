// Matched mechanism checks, separate from the cash-game results.
const E=require("../../battle/engine"),B=require("../../battle/bots"),fs=require("node:fs"),path=require("node:path");
const {fixture}=require("../../tools/calibrate-humanization.cjs");
const rows=[];
for(let level=1;level<=6;level++){
  const profile={role:"standard",sizing:0,appetite:0,ability:B.roster(level,6,47)[1].ability};
  const row={level,ability:profile.ability};
  for(const [key,button] of [["UTG",3],["BTN",0]]){
    let raises=0,vpip=0,n=0;
    for(let a=0;a<52;a++)for(let b=0;b<a;b++){
      let h=E.startHand({stacks:Array(6).fill(80),sb:1,bb:2,button,handId:"probe",seed:192,heroHole:[a,b]});
      while(h.actor!==0)h=E.act(h,{type:"fold"});
      const d=B.decide(E.view(h,0),profile,Math.imul(a*52+b,2246822519)>>>0);
      if(d.diagnostic.fallback)throw Error(d.diagnostic.fallback);
      raises+=Number(d.action.type==="raise");vpip+=Number(["raise","call"].includes(d.action.type));n++;
    }
    row[key]={n,raise:raises/n,vpip:vpip/n};
  }
  row.positionGap=row.BTN.raise-row.UTG.raise;
  const v=E.view(fixture(6,40,2,"flop",false,123),0);
  for(const [k,x] of [["tight",.86],["station",.12]]){
    const reads=v.players.map(()=>({foldFlop:{mean:x,samples:96},wtsd:{mean:.8-.65*x,samples:96}}));
    const d=B.decide({...v,reads},profile,1972);
    row[k]={shift:d.diagnostic.pressure[0].foldShift,foldEstimate:d.diagnostic.candidates.find(a=>a.raiseEV!=null)?.fold};
  }
  const fixed=require("./calibration.json").groups["level/"+level].candidate;
  row.strong={count:fixed.strong,raises:fixed.strongRaises,meanBB:fixed.strongMeanBB};
  rows.push(row);
}
fs.writeFileSync(path.join(__dirname,"ability-probes.json"),JSON.stringify(rows,null,2));
console.table(rows.map(x=>({level:x.level,early:x.UTG.raise,late:x.BTN.raise,gap:x.positionGap,
  tight:x.tight.shift,station:x.station.shift,strongBB:x.strong.meanBB})));
