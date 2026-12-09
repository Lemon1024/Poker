/* Only an explicit public preset binds both assumed ranges and the allowed tree.
   Matching a board, or a single player's holding, cannot establish that binding. */
function createBattleRiverPolicy() {
  "use strict";
  const card=c=>"23456789TJQKA"[c>>2]+"cdhs"[c%4];
  async function lookup(v,local,records) {
    const preset=local.presets.find(p=>p.id===v.riverStudy?.id);
    if(!preset||v.street!=="river")return null;
    return match(v,local,records,await local.prepare(preset.input));
  }
  // Synchronous IDB transactions cannot await WebCrypto. Pin the three bundled
  // presets only. Tests recompute the digests and validRecord compares all
  // normalized inputs, ranges, tree, solver version and convergence evidence.
  const fingerprints={
    value:"2d04c141daf0b0a7ed8b06e6f8c467079623a4e5be3245e36244d8f706300fba",
    bluff:"0dc25e52cdda8ad59670a23132b949dca19a553580c49b19068c9afb88560d2d",
    blocker:"0429bbca249baba3f1f108ae8c736bdc7cd8938e265fe0afe5c0b9c02b657c95"
  };
  function bundled(v,local,records){
    const preset=local.presets.find(p=>p.id===v.riverStudy?.id);
    if(!preset||fingerprints[preset.id]!==v.riverStudy.hash)return null;
    return match(v,local,records,{...local.normalize(preset.input),modelHash:v.riverStudy.hash});
  }
  function match(v,local,records,prepared) {
    if(!v.riverStudy || v.street!=="river" || v.actor!==v.seat || v.finished || v.rake ||
       v.board.length!==5 || v.hole.length!==2 || v.history.length>256) return null;
    const live=v.players.filter(p=>!p.folded);
    if(live.length!==2 || !live.every(p=>p.stack>0) || !live.some(p=>p.seat===v.seat))return null;
    const preset=local.presets.find(p=>p.id===v.riverStudy.id);
    const r=records.find(x=>x.modelHash===v.riverStudy.hash);
    if(!preset || !r || !r.quality.trainingReady || r.status!=="converged")return null;
    if(!local.validRecord(prepared,r) || prepared.modelHash!==v.riverStudy.hash)return null;
    const m=prepared.model,n=v.players.length;
    const ordered=[...v.board.slice(0,3).sort((x,y)=>x-y),...v.board.slice(3)].map(card);
    const before=p=>p.contribution-p.streetBet;
    if(v.bb!==r.context.chipsPerBB || ordered.some((x,i)=>x!==m.board[i]) ||
       before(live[0])!==before(live[1]) || v.players.some(p=>before(p)<0||before(p)>before(live[0])) ||
       v.players.reduce((s,p)=>s+before(p),0)!==m.root_pot ||
       live.some(p=>p.stack+p.streetBet!==m.remaining_stacks.oop))return null;
    const pos=p=>(p.seat-v.button-1+n)%n;
    live.sort((a,b)=>pos(a)-pos(b));
    let history="root",raised=false;
    const paid=[0,0];
    for(const a of v.history.filter(x=>x.street==="river")){
      const node=r.context.tree[history],i=node?.actor==="oop"?0:1;
      const key=a.type==="raise"?(raised?"raise:":"bet:")+a.raiseTo:a.type;
      if(!node || live[i].seat!==a.seat || !node.actions.includes(key))return null;
      if(a.type==="raise"){paid[i]=a.raiseTo;raised=true;}
      history=history==="root"?key:history+"/"+key;
    }
    const q=local.query(r,history,v.hole.map(card));
    if(q.status!=="available" || !(q.reachWeight>0) || live[q.context.actor==="oop"?0:1].seat!==v.seat ||
       live.some((p,i)=>p.streetBet!==paid[i]) || v.currentBet!==Math.max(...paid) ||
       q.context.potBB*v.bb!==v.pot || q.context.toCallBB*v.bb!==v.legal.callAmount) return null;
    const options=[];
    for(const x of q.choices) {
      const target=x.targetBB==null?null:x.targetBB*v.bb;
      if(target!==null?(!v.legal.canRaise || !Number.isSafeInteger(target) || target<v.legal.minRaiseTo ||
          target>v.legal.maxRaiseTo):!v.legal[x.kind])return null;
      if(x.evBB>=0 && x.frequency>0)options.push({action:target===null?{type:x.kind}:{type:"raise",raiseTo:target},
        frequency:x.frequency,ev:x.evBB*v.bb});
    }
    return options.length?options:null;
  }
  return {lookup,bundled,fingerprints:Object.freeze(fingerprints)};
}
const BattleRiverPolicy=createBattleRiverPolicy();
if(typeof module!=="undefined" && module.exports)module.exports=BattleRiverPolicy;
