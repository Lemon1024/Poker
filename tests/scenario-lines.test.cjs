const test=require("node:test"),assert=require("node:assert/strict");
const {build,train,measure}=require("../tools/scenario-lines.cjs");
test("restricted betting tree includes genuine raise/call and two barrel continuations",()=>{
  const root=build();
  assert.equal(root.children[1].names.join("/"),"fold/call/raise");
  assert.equal(root.children[1].children[2].children[1].next[0].paid,5);
  assert.equal(root.children[1].children[1].next[0].children[1].children[1].next[0].paid,5);
  const s=train(root);
  s.iterate(1);
  const result=measure(root,s.policy());
  assert.ok(result.exploitabilityBB>0);
  assert.ok(result.questions.some(q=>q.topics.includes("R07")));
  assert.ok(result.questions.some(q=>q.topics.includes("T08")));
});
