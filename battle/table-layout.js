/* Coordinates are percentages of the table, measured at each region's centre.
   The engine seat is stable within a session. Only the button rotates. */
const BattleTableLayout = (() => {
  "use strict";
  const roles = {
    6:["BTN","SB","BB","UTG","HJ","CO"],
    9:["BTN","SB","BB","UTG","UTG+1","UTG+2","LJ","HJ","CO"]
  };
  // Clockwise, starting at the top (upper left on a nine-handed table).
  const slots = {
    6:[
      [[50,10],[50,23],[50,31],[68,10]],
      [[89,27],[70,27],[68,37],[89,15]],
      [[89,74],[70,74],[68,65.5],[89,86]],
      [[50,92],[50,76],[50,65.5],[73,92]],
      [[11,74],[30,74],[32,65.5],[11,86]],
      [[11,27],[30,27],[32,37],[11,15]]
    ],
    9:[
      [[36,9],[36,19],[38,31],[19,9]],
      [[64,9],[64,19],[62,31],[81,9]],
      [[89,25],[70,25],[68,37],[89,14]],
      [[89,51],[89,62],[68,61.5],[89,39]],
      [[89,77],[70,77],[68,68],[89,88]],
      [[50,93],[50,80],[50,70],[73,93]],
      [[11,77],[30,77],[32,68],[11,88]],
      [[11,51],[11,62],[32,61.5],[11,39]],
      [[11,25],[30,25],[32,37],[11,14]]
    ]
  };

  function forSeat(size, seatId) {
    const heroSlot = size === 6 ? 3 : 5;
    const [seat,cards,bet,dealer] = slots[size][(seatId + heroSlot) % size];
    const points = {seat,cards,bet,dealer};
    return {portrait:points,landscape:points};
  }

  function role(size, seatId, button) {
    return roles[size][(seatId - button + size) % size];
  }

  function place(element, anchors, type) {
    const [x,y] = anchors.portrait[type];
    element.style.left = x + "%";
    element.style.top = y + "%";
  }

  return {forSeat, role, place};
})();

if (typeof module !== "undefined" && module.exports) module.exports = BattleTableLayout;
