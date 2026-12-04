const test = require("node:test");
const assert = require("node:assert/strict");
const {dealAt, interval, guaranteedRoyalGain, legalDecision, chartOutcome} = require("../tools/calibrate_battle.cjs");
const library = require("../preflop/library.js");

test("every reference position sees 100 BB and all mixed reference depths on both table sizes", () => {
  for (const size of [6, 9]) {
    const groups = new Map();
    for (let hand = 0; hand < size * 8; hand++) {
      const trial = dealAt(1, size, hand);
      const depths = groups.get(trial.position) ?? new Set();
      depths.add(trial.cohort + "/" + trial.depths[0]);
      groups.set(trial.position, depths);
      if (trial.cohort === "100BB") assert.ok(trial.depths.every(depth => depth === 100));
      else assert.ok(new Set(trial.depths).size > 1);
    }
    assert.equal(groups.size, size);
    for (const depths of groups.values())
      assert.deepEqual([...depths].sort(), ["100BB/100", "mixed/100", "mixed/160", "mixed/18", "mixed/40"]);
    assert.notEqual(dealAt(1, size, 0).deal, dealAt(2, size, 0).deal);
  }
});

test("paired uncertainty uses within-deal differences and independent roster blocks", () => {
  const groups = [Float64Array.from({length: 72}, (_, i) => i < 36 ? 1 : 3)];
  const baseline = [Float64Array.from({length: 72}, () => 0)];
  const {n,mean,low,high}=interval(groups, baseline);
  assert.deepEqual({n,mean,low:Math.round(low),high}, {n:72, mean:200, low:4, high:396});
  assert.deepEqual(interval(groups, groups), {n:72, mean:0, low:0, high:0});
});

test("independent royal checker counts only eligible contributions and known returns", () => {
  const positions = [0,1,2,3];
  const view = {
    board:[32,36,40,3,1], hole:[44,48], seat:0, legal:{callAmount:192},
    players:positions.map((seat) => ({
      seat, folded:false, contribution:seat === 1 ? 198 : seat === 0 ? 6 : 10, stack:seat === 0 ? 192 : 0
    }))
  };
  assert.equal(guaranteedRoyalGain(view), 224);
  assert.equal(guaranteedRoyalGain({
    ...view, board:[32,36,40,44,48], hole:[5,6], legal:{callAmount:100},
    players:[
      {seat:0, folded:false, contribution:42, stack:158},
      {seat:1, folded:false, contribution:142, stack:0},
      {seat:2, folded:true, contribution:2, stack:198}
    ]
  }), 43);
  assert.equal(guaranteedRoyalGain({...view, hole:[44,49]}), null);
});

test("calibration counts malformed actions as legality failures", () => {
  const legal = {check:false,call:true,fold:true,canRaise:true,minRaiseTo:8,maxRaiseTo:80};
  assert.equal(legalDecision(legal,{type:"raise",raiseTo:8}),true);
  assert.equal(legalDecision(legal,{type:"raise",raiseTo:8.5}),false);
  assert.equal(legalDecision(legal,{type:"raise",raiseTo:81}),false);
  assert.equal(legalDecision(legal,{type:"check"}),false);
});

test("chart alignment accepts any legal raise amount when the teaching primary is raise", () => {
  const spot=library.getSpot(6,"open","CO");
  const chart={spot,hand:"54s",key:"6/100BB/CO/open"};
  const basis={type:"teaching_range",key:chart.key,source:spot.metadata.source,
    version:spot.metadata.version,roleAdjusted:false};
  const view={bb:2,legal:{fold:true,canRaise:true,minRaiseTo:6,maxRaiseTo:80}};
  const outcome=raiseTo=>chartOutcome(chart,{action:{type:"raise",raiseTo},basis},view,library);
  assert.equal(spot.raiseTo*view.bb,5);
  assert.equal(outcome(8).sourceErrors,0);
  assert.equal(outcome(8).offReferenceSize,1);
  assert.equal(outcome(81).sourceErrors,1);
  assert.equal(outcome(81).offReferenceSize,0);
  assert.equal(chartOutcome(chart,{action:{type:"fold"}},view,library).sourceErrors,1);
});
