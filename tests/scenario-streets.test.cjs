const test=require('node:test'), assert=require('node:assert/strict');
const {create,models}=require('../tools/scenario-streets.cjs');
test('full deck conditional runouts, average and exact restart',()=>{
  const m=models()[0],s=create(m);
  assert.ok(s.deals>1);
  assert.equal(s.runouts,45*44*s.deals);
  s.iterate(3);
  const restored=create(m,s.checkpoint());
  s.iterate(2); restored.iterate(2);
  assert.deepEqual(restored.policy(),s.policy());
  assert.ok(s.policy().every(p=>p>=0 && p<=1));
  assert.throws(()=>create({...m,potBB:m.potBB+1},s.checkpoint()));
});
test('multi-street games use distinct role ranges and all eight starting textures',()=>{
  const set=models();
  for(const id of new Set(set.map(m=>m.familyId))) assert.equal(new Set(set.filter(m=>m.familyId===id).map(m=>m.texture)).size,8);
  for(const texture of new Set(set.map(m=>m.texture))) assert.equal(new Set(set.filter(m=>m.texture===texture).map(m=>JSON.stringify(m.game))).size,11);
});
