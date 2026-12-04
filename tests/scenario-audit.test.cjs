const test = require('node:test');
const assert = require('node:assert/strict');
const {auditRiver,auditStreets,auditLines} = require('../tools/scenario-audit.cjs');
const {makeModels} = require('../tools/scenario-river.cjs');
const create = require('../strategy/solver.js');
test('rational replay rejects a wrong conditional Q and a wrong reach',()=>{
  const model=makeModels()[0],policy=create(model.game).policy();
  const cards=Object.keys(policy.root)[0].split(' ');
  const evaluation=require('../strategy/evaluate.js')(model.game,policy);
  const info=evaluation.infos.root[cards.join(' ')];
  const q={nodeId:'root',heroView:'OOP',heroCards:cards,actualInfosetReach:info.reach,
    actions:Object.entries(info.action_ev).map(([id,val])=>({frequency:.5,evBB:val/2,deltaBB:1e-9,rawActionIds:[id]}))};
  const packet={model,policy,questions:[q]};
  assert.equal(auditRiver(packet).actions,2);
  q.actualInfosetReach*=2;
  assert.throws(()=>auditRiver(packet));
  q.actualInfosetReach=info.reach;
  q.actions[0].evBB+=.001;
  assert.throws(()=>auditRiver(packet));
});
test('independent multistreet replay with exact policy bits includes later betting',()=>{
  const model={board:['Ts','Js','Qs'],turn:'As',potBB:5,stackBB:10,
    game:{oop_range:[{cards:['Ks','As'],weight:1}],ip_range:[{cards:['8s','9s'],weight:1}]}};
  const p=new Float64Array((53+52*52)*4);
  for (let i=53*4;i<p.length;i+=4) p[i+2]=p[i+3]=1;
  const q={nodeId:'root',street:'flop',heroView:'OOP',heroCards:['Ks','As'],actualInfosetReach:1,
    actions:[{evBB:15,frequency:1,deltaBB:1e-9},{evBB:5,frequency:0,deltaBB:1e-9}]};
  assert.equal(auditStreets({model,questions:[q]},p).actions,2);
  q.actions[0].evBB=5;
  assert.throws(()=>auditStreets({model,questions:[q]},p));
});
test('check-raise and triple-barrel exports match a separately reconstructed policy layout',()=>{
  const lines=require('../tools/scenario-lines.cjs');
  const model=lines.input('SRP-BTN-BB'),root=lines.build(model);
  const p=lines.train(root).policy();
  const {questions,...quality}=lines.measure(root,p);
  const sample=['r/','bb/'].flatMap(prefix=>questions.filter(q=>q.nodeId.startsWith(prefix)).slice(0,4));
  assert.equal(sample.length,8);
  const packet={model,quality,questions:sample};
  assert.equal(auditLines(packet,p).actions,16);
  sample[0].actions[1].evBB+=.1;
  assert.throws(()=>auditLines(packet,p));
});

test('line game conserves paid stacks and deals each legal river once per private deal',()=>{
  const lines=require('../tools/scenario-lines.cjs');
  for (const family of ['SRP-BTN-BB','SRP-BTN-UTG']) {
    const model=lines.input(family),root=lines.build(model),half=model.potBB/2;
    const seen=new Set();
    for (const node of root.nodes) {
      const {board,line,paid,part,names,children,live,actor,bet}=node;
      const id=[line,part,...board].join('/');
      assert.ok(!seen.has(id));
      seen.add(id);
      const flop=board.length===3,river=board.length===5;
      assert.equal(board.length,3+line.length);
      assert.equal(paid,(line[0]==='r'?5:line[0]==='b'?2:0)+(line[1]==='b'?3:0));
      assert.equal(bet,flop?2:river?model.stackBB-paid:3);
      assert.equal(actor,part==='defence'?0:1);
      if (part==='open') assert.deepEqual(names,['check','bet']);
      else {
        assert.deepEqual(names,flop && part==='defence'?['fold','call','raise']:['fold','call']);
        assert.equal(children[0].fixed,part==='raise'?half+paid+bet:-half-paid);
      }
      for (const [i,child] of children.entries()) {
        if (child.fixed!==undefined) continue;
        const action=names[i];
        if (action==='bet' || action==='raise') {
          assert.equal(child.part,action==='raise'?'raise':'defence');
          assert.equal(child.paid,paid);
          continue;
        }
        const cost=action==='check'?0:part==='raise'?5:bet;
        if (river) {
          assert.equal(child.stake,half+paid+cost);
          continue;
        }
        assert.equal(child.count,flop?45:44);
        const cards=child.next.map(n=>n.board.at(-1));
        assert.equal(new Set(cards).size,cards.length);
        assert.ok(child.next.every(n=>n.paid===paid+cost && n.part==='open' && !board.includes(n.board.at(-1))));
        for (const d of live) assert.equal(cards.filter(c=>!d.both.includes(c)).length,child.count);
      }
    }
  }
});
