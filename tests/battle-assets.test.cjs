const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {test} = require("node:test");
const chips = require("../battle/chips.js");
const appearance = require("../battle/appearance.js");

test("visible chip groups and omitted amounts account for every chip",()=>{
  for (const amount of [0,1,5,25,137,200,25000,987654321,Number.MAX_SAFE_INTEGER]) {
    for (const maxGroups of [1,3,8]) {
      const visual = chips.model(amount,{maxGroups,maxLayers:3});
      assert.equal(visual.breakdown.reduce((sum,group)=>sum+group.denomination.value*group.count,0),amount);
      assert.equal(visual.groups.reduce((sum,group)=>sum+group.total,visual.hiddenAmount),amount);
      assert.ok(visual.groups.every(group=>group.layers<=3 && group.layers<=group.count));
    }
  }
  assert.deepEqual(chips.model(0).groups,[]);
  assert.equal(chips.model(1).groups[0].layers,1);
  assert.equal(chips.model(200).groups[0].layers,2);
  assert.throws(()=>chips.model(-1),RangeError);
  assert.throws(()=>chips.model(2.5),RangeError);
});

test("local portraits are distinct, complete and stably assigned by session",()=>{
  assert.equal(appearance.avatars.length,12);
  for (const count of [6,9]) {
    const first=appearance.forSession("s:existing",count);
    assert.deepEqual(first,appearance.forSession("s:existing",count));
    assert.equal(new Set(first.map(item=>item.id)).size,count);
    assert.equal(first[0],appearance.hero);
    assert.notDeepEqual(first,appearance.forSession("s:another",count));
  }
  for (const portrait of [appearance.hero,...appearance.avatars]) {
    const file=readFileSync(join(__dirname,"../battle",portrait.src));
    assert.equal(file.toString("ascii",8,12),"WEBP");
  }
});
