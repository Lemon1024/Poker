/* Training-map progress is derived from accepted training records, never stored separately. */
const TrainingMap = (() => {
  "use strict";
  const session = typeof module !== "undefined" && module.exports ? require("./session.js") : TrainingSession;
  const phases = Object.freeze([
    {id:"open",number:"01",name:"主动开池",caption:"前面全弃，建立位置感",description:"从前位到盲位，练习哪些起手牌值得主动入池。"},
    {id:"vsOpen",number:"02",name:"面对开池",caption:"跟注、3-bet，还是弃牌",description:"结合开池者的位置，练习你的防守范围。"},
    {id:"vsThreeBet",number:"03",name:"应对 3-bet",caption:"继续争池，或及时止步",description:"开池后遭遇再加注，练习跟注、4-bet 与弃牌。"}
  ].map(Object.freeze));
  const key = spot => [spot.mode,spot.hero,spot.opponent || ""].join("/");
  const nodes = Object.freeze(phases.flatMap(phase => session.spots[phase.id].map(spot => Object.freeze({
    ...spot,id:key(spot),title:spot.mode === "open" ? spot.hero + " 开池" :
      spot.mode === "vsOpen" ? spot.hero + " 面对 " + spot.opponent : spot.hero + " 对抗 " + spot.opponent + " 3-bet"
  }))));

  function progress(state) {
    const entries = new Map(nodes.map(node => [node.id,{node,attempts:0,accepted:0,completedRounds:0,recent:[],mastered:false}]));
    const seen = new Set(), byRound = new Map();
    for (const event of state.events || []) {
      if (event.rangeVersion !== state.rangeVersion || seen.has(event.id)) continue;
      seen.add(event.id);
      const entry = entries.get(key(event.question));
      if (!entry || !["high","low","avoid"].includes(event.tier)) continue;
      const accepted = event.tier !== "avoid";
      entry.attempts++; entry.accepted += Number(accepted);
      entry.recent.push({accepted,time:event.time || 0,order:entry.attempts});
      const group = byRound.get(event.roundId) || [];
      group.push(event); byRound.set(event.roundId,group);
    }
    const completed = new Set();
    for (const archive of state.archives || []) {
      if (archive.rangeVersion !== state.rangeVersion || archive.reason !== "completed" || archive.type !== "fixed" || completed.has(archive.id)) continue;
      completed.add(archive.id);
      const events = byRound.get(archive.id) || [];
      if (archive.answered !== 10 || events.length !== archive.answered) continue;
      const nodeId = key(events[0].question);
      if (events.every(event => key(event.question) === nodeId)) entries.get(nodeId).completedRounds++;
    }
    for (const entry of entries.values()) {
      const recent = entry.recent.sort((a,b)=>a.time-b.time || a.order-b.order).slice(-10);
      entry.recentAccepted = recent.filter(event => event.accepted).length;
      entry.recentCount = recent.length;
      entry.recentRate = recent.length ? Math.round(100 * entry.recentAccepted / recent.length) : null;
      entry.mastered = entry.attempts >= 20 && recent.length === 10 && entry.recentAccepted >= 8;
      entry.progress = Math.min(100,Math.round(entry.attempts / 20 * 100));
      delete entry.recent;
    }
    const values = [...entries.values()];
    return {entries,total:nodes.length,attempted:values.filter(entry=>entry.attempts>0).length,
      mastered:values.filter(entry=>entry.mastered).length,answers:values.reduce((sum,entry)=>sum+entry.attempts,0),
      completedRounds:values.reduce((sum,entry)=>sum+entry.completedRounds,0)};
  }
  return {phases,nodes,key,progress};
})();
if (typeof module !== "undefined" && module.exports) module.exports = TrainingMap;
