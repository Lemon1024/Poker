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

test("BB has no first-in opening, and nine-handed gaps have no substitute range", () => {
  assert.equal(library.getSpot(9, "open", "BB"), null);
  assert.equal(library.getSpot(9, "vsOpen", "BB", "BTN"), null);
  assert.equal(library.getSpot(9, "vsThreeBet", "UTG", "BB"), null);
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
