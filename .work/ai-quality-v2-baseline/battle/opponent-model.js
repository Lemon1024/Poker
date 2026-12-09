/* Session-local counters. The caller supplies only a completed public history. */
function createBattleOpponents() {
  "use strict";
  const prior={vpip:.27,pfr:.19,threeBet:.08,foldSteal:.55,foldFlop:.42,foldTurn:.43,
    foldRiver:.46,wtsd:.3,checkRaise:.09,aggression:.33};
  const limit=2048;
  function snapshot(saved,id,roster) {
    const valid=saved?.schema===1 && saved.id===id && Array.isArray(saved.seats) &&
      saved.seats.length===roster.length && Number.isSafeInteger(saved.hands) && saved.hands>=0 && saved.hands<1e9;
    const hands=valid?saved.hands:0;
    const seats=roster.map((p,i)=>{
      const key=i?i+"/"+p.name:"hero",stats={};
      const old=valid && saved.seats[i]?.key===key?saved.seats[i].stats:null;
      for(const k of Object.keys(prior)) {
        const {numerator:n,denominator:d,lastUpdated:h}=old?.[k]||{};
        stats[k]=[n,d,h].every(Number.isSafeInteger)&&n>=0&&n<=d&&d<=limit&&h>=0&&h<=hands?
          {numerator:n,denominator:d,lastUpdated:h}:{numerator:0,denominator:0,lastUpdated:0};
      }
      return {key,stats};
    });
    return {schema:1,id,hands,seats};
  }
  function read(saved,id,roster,publicRoles=false) {
    return snapshot(saved,id,roster).seats.map(({stats},seat)=>{
      const r={},role=publicRoles?roster[seat]?.role:null;
      const tight=({careful:.08,tag:.04,caller:-.1,lag:-.04,maniac:-.07})[role]||0;
      for (const [k,p] of Object.entries(prior)) {
        const {numerator,denominator:samples}=stats[k];
        const base=p+(k.startsWith("fold")?tight:k==="vpip"?-tight:0);
        r[k]={prior:base,mean:(numerator+12*base)/(samples+12),samples,confidence:samples>=32?"high":samples>=8?"medium":"low"};
      }
      return r;
    });
  }
  function update(saved,id,roster,{history,button,board,shown}) {
    const state=snapshot(saved,id,roster);
    state.hands++;
    function add(i,k,yes) {
      const s=state.seats[i].stats[k];
      if(s.denominator>=limit){s.numerator=Math.round(s.numerator/2);s.denominator=limit/2;}
      s.numerator+=yes?1:0;s.denominator++;s.lastUpdated=state.hands;
    }
    let last=null;
    const blinds=history.filter(a=>a.type==="sb"||a.type==="bb").map(a=>a.seat);
    for (const street of ["preflop","flop","turn","river"]) {
      const pre=street==="preflop",checks=new Set(),seen=new Set();
      let raises=0,lead=null,limp=false,steal=false;
      const actions=history.filter(a=>a.street===street&&!["sb","bb"].includes(a.type));
      for(const a of actions) {
        const i=a.seat,raise=a.type==="raise",fold=a.type==="fold";
        if(pre && !seen.has(i)) {
          const own=actions.filter(x=>x.seat===i);
          add(i,"vpip",own.some(x=>["call","raise"].includes(x.type)));
          add(i,"pfr",own.some(x=>x.type==="raise"));
          if(raises===1) {
            add(i,"threeBet",raise);
            if(steal && blinds.includes(i))add(i,"foldSteal",fold);
          }
        }
        if(!pre) {
          add(i,"aggression",raise);
          if(raises===1 && i!==lead) {
            if(checks.has(i))add(i,"checkRaise",raise);
            if(street==="river")add(i,"foldRiver",fold);
            else if(lead===last)add(i,street==="flop"?"foldFlop":"foldTurn",fold);
          }
        }
        seen.add(i);
        if(a.type==="check")checks.add(i);
        if(a.type==="call")limp=true;
        if(raise) {
          const n=roster.length,pos=(i-button+n)%n;
          steal=pre&&!raises&&!limp&&[0,1,n-1].includes(pos);
          raises++;lead=i;
        }
      }
      last=lead;
    }
    if(board.length>=3) for(let i=0;i<roster.length;i++) {
      if(!history.some(a=>a.seat===i&&a.street==="preflop"&&a.type==="fold"))
        add(i,"wtsd",shown.some(a=>a.seat===i));
    }
    return state;
  }
  function adjust(c,reads,ability) {
    let samples=0,defense=0;
    const key={preflop:"foldSteal",flop:"foldFlop",turn:"foldTurn",river:"foldRiver"}[c.street];
    for(const p of c.pressure) {
      const diff=k=>{
        const r=reads?.[p.seat]?.[k];
        if (!r || !Number.isInteger(r.samples)||r.samples<0||r.samples>limit||!(r.mean>=0&&r.mean<=1)) return 0;
        const base=r.prior>=0 && r.prior<=1?r.prior:prior[k];
        if(r.samples<8)return ability*(base-prior[k]);
        samples=Math.max(samples,r.samples);
        return ability*(base-prior[k]+Math.min(1,r.samples/32)*(r.mean-base));
      };
      const fold=diff(key),show=diff("wtsd"),three=diff("threeBet"),aggression=diff("aggression");
      p.foldShift=fold-.35*show-.16*diff("vpip");
      p.raiseShift=c.street==="preflop"?three:.35*aggression+.5*diff("checkRaise");
      if(p.seat===c.aggressor)defense=.12*(c.street==="preflop"?diff("pfr"):aggression);
      // A reliable extreme read is a stop condition even at the lowest skill.
      const reliable=k=>reads?.[p.seat]?.[k]?.samples>=32;
      if((reliable("wtsd") && show>.18*ability) || (reliable(key) && fold<-.23*ability))c.station=true;
      p.foldShift-=Math.max(0,p.raiseShift)*.5;
    }
    c.defense=defense;
    c.readConfidence=samples>=32?"high":samples?"medium":"low";
    c.readSamples=samples;
  }
  return {update,read,adjust,prior};
}
const BattleOpponents=createBattleOpponents();
if(typeof module!=="undefined" && module.exports)module.exports=BattleOpponents;
