const BattleConfig = (() => {
  "use strict";
  const rooms = [
    ["新手场", 1, 2], ["基础场", 2, 4],
    ["进阶场", 5, 10], ["挑战场", 10, 20],
    ["精英场", 25, 50], ["大师场", 50, 100]
  ].map(([name, sb, bb], index) => Object.freeze({
    id: index + 1, name, sb, bb, buyIn: 100 * bb, cap: 100 * bb
  }));
  return Object.freeze({rooms: Object.freeze(rooms), initialGrant: rooms[0].buyIn,
    reliefGrant: rooms[0].buyIn, ante: 0, rake: 0});
})();
if (typeof module !== "undefined" && module.exports) module.exports = BattleConfig;
