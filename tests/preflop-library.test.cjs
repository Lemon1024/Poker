const test = require("node:test");
const assert = require("node:assert/strict");
const ranges = require("../preflop/ranges.js");
const library = require("../preflop/library.js");

test("all 35 six-handed spots preserve every existing teaching recommendation and size", () => {
  let count = 0;
  for (const mode of Object.keys(ranges.modes)) {
    for (const hero of library.heroOptions(6, mode)) {
      for (const opponent of mode === "open" ? [undefined] : library.opponentOptions(6, mode, hero)) {
        const original = ranges.getSpot(mode, hero, opponent);
        const spot = library.getSpot(6, mode, hero, opponent);
        assert.equal(spot.raiseTo, original.raiseTo);
        assert.equal(spot.openTo, original.openTo);
        assert.equal(spot.threeBetTo, original.threeBetTo);
        assert.equal(spot.metadata.type, "teaching");
        for (const hand of ranges.hands) {
          assert.deepEqual(library.recommend(spot, hand), ranges.recommend(original, hand));
        }
        count++;
      }
    }
  }
  assert.equal(count, 35);
});

test("nine-handed openings use eight distinct positional ranges", () => {
  const positions = library.heroOptions(9, "open");
  assert.deepEqual(positions, ["UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO", "BTN", "SB"]);
  const spots = positions.map(hero => library.getSpot(9, "open", hero));
  const signatures = spots.map(spot => JSON.stringify(ranges.hands.map(hand => library.recommend(spot, hand))));
  assert.equal(new Set(signatures).size, 8);
  assert.equal(library.recommend(spots[0], "55").primary, "fold");
  assert.equal(library.recommend(library.getSpot(6, "open", "UTG"), "55").primary, "raise");
  const counts = spots.map(spot => library.coverage(spot).counts.raise);
  assert.deepEqual(counts.slice(0, 7), counts.slice(0, 7).sort((a, b) => a - b));
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2] && counts[2] < counts[3]);
});

test("BB has no first-in opening, and illegal pairs have no substitute range", () => {
  assert.equal(library.getSpot(9, "open", "BB"), null);
  assert.equal(library.getSpot(9, "vsOpen", "BTN", "BB"), null);
  assert.equal(library.getSpot(9, "vsThreeBet", "BB", "UTG"), null);
  const defense = library.getSpot(9, "vsOpen", "BB", "SB");
  assert.equal(defense.openTo, 3);
  assert.equal(defense.raiseTo, 9);
  assert.equal(defense.training, false);
  assert.match(defense.metadata.source, /复用/);
  assert.match(defense.metadata.limitations, /牌张分布/);
});

test("coverage counts physical combinations and excludes hands outside the previous range", () => {
  assert.equal(ranges.hands.length, 169);
  assert.deepEqual(["AA", "A5s", "AKo"].map(library.combinations), [6, 4, 12]);
  assert.equal(ranges.hands.reduce((sum, hand) => sum + library.combinations(hand), 0), 1326);
  const opening = library.coverage(library.getSpot(6, "open", "UTG"));
  assert.equal(opening.total, 1326);
  assert.equal(opening.counts.raise + opening.counts.fold, 1326);
  const spot = library.getSpot(6, "vsThreeBet", "UTG", "BB");
  const response = library.coverage(spot);
  assert.equal(response.total, ranges.hands.filter(hand => ranges.recommend(spot, hand).reachable)
    .reduce((sum, hand) => sum + library.combinations(hand), 0));
  assert.equal(Object.values(response.counts).reduce((sum, count) => sum + count, 0), response.total);
  assert.ok(response.total < 1326);
  assert.equal(library.recommend(spot, "72o").reachable, false);
});

test("v10 metadata, sizes and all 44 × 169 recommendations match their original digests", () => {
  const baseline = require("../reports/v11/preflop-v10.json");
  assert.equal(Object.keys(baseline).length, 44);
  for (const [key, expected] of Object.entries(baseline)) {
    const spot = library.getSpot(...key.split("/"));
    const values = [spot, ...ranges.hands.map(hand => library.recommend(spot, hand))];
    assert.equal(require("node:crypto").createHash("sha256").update(JSON.stringify(values)).digest("hex"), expected, key);
  }
});

test("115 legal nodes, 19435 records and full nine-seat postflop order", () => {
  let records = 0;
  for (const size of [6, 9]) {
    const seats = library.positions[size], post = seats.slice(-2).concat(seats.slice(0,-2));
    const counts = {open:0, vsOpen:0, vsThreeBet:0};
    for (const mode of Object.keys(counts)) for (const [i, hero] of seats.entries()) {
      for (const opp of mode === "open" ? [undefined] : seats) {
        const legal = mode === "open" ? hero !== "BB" : mode === "vsOpen" ? i > seats.indexOf(opp) : i < seats.indexOf(opp);
        const spot = library.getSpot(size, mode, hero, opp);
        if (!legal) {assert.equal(spot, null); continue;}
        assert.ok(spot, [size,mode,hero,opp].join("/"));
        counts[mode]++;
        assert.equal(spot.training, size === 6);
        assert.ok(spot.metadata.source && spot.metadata.version);
        if (opp) assert.equal(spot.inPosition, post.indexOf(hero) > post.indexOf(opp));
        const opening = mode === "vsThreeBet" && library.getSpot(size,"open",hero);
        let physical = 0;
        for (const hand of ranges.hands) {
          records++;
          const result = library.recommend(spot,hand);
          assert.equal(result.reachable, !opening || library.recommend(opening,hand).tiers.raise !== "avoid");
          if (!result.reachable) {assert.deepEqual(result,{reachable:false});continue;}
          physical += library.combinations(hand);
          assert.ok(spot.actions.includes(result.primary));
          assert.ok(result.low.every(a => spot.actions.includes(a) && a !== result.primary));
          for (const action of spot.actions)
            assert.equal(result.tiers[action], action===result.primary ? "high" : result.low.includes(action) ? "low" : "avoid");
        }
        const coverage = library.coverage(spot);
        assert.equal(physical,coverage.total);
        assert.ok(coverage.counts[spot.actions[0]] > 0 && coverage.counts.fold > 0);
        assert.equal(physical,Object.values(coverage.counts).reduce((a,b)=>a+b));
      }
    }
    assert.deepEqual(Object.values(counts),size===9?[8,36,36]:[5,15,15]);
  }
  assert.equal(records,19435);
});
