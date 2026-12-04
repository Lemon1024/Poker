/* Seat IDs are fixed by the engine. The coordinates only place their public display. */
const BattleTableLayout = (() => {
  "use strict";

  function positions(seats, bets, markers) {
    return seats.map((seat, index) => ({seat, bet:bets[index], dealer:markers[index]}));
  }

  const portrait = {
    6: positions(
      [[50,90],[15,69],[15,32],[50,12],[85,32],[85,69]],
      [null,[32,67],[33,29],[50,28],[67,29],[68,67]],
      [[69,91],[26,68],[26,31],[63,11],[74,31],[74,68]]
    ),
    9: positions(
      [[50,90],[14,72],[13,49],[14,26],[38,11.5],[62,11.5],[86,26],[87,49],[86,72]],
      [null,[32,70],[31,53],[30,27],[42,28],[58,28],[70,27],[69,53],[68,70]],
      [[69,91],[24,71],[23,48],[24,25],[46,11],[54,11],[76,25],[77,48],[76,71]]
    )
  };
  const landscape = {
    6: positions(
      [[50,91],[21,77],[14,36],[50,12],[86,36],[79,77]],
      [null,[29,65],[27,37],[50,26],[73,37],[71,65]],
      [[60,92],[28,78],[20,36],[57,12],[80,36],[72,78]]
    ),
    9: positions(
      [[50,91],[27,82],[11,58],[13,31],[34,12],[66,12],[87,31],[89,58],[73,82]],
      [null,[33,68],[20,56],[23,32],[37,26],[63,26],[77,32],[80,56],[67,68]],
      [[60,92],[34,82],[17,57],[19,31],[41,12],[59,12],[81,31],[83,57],[66,82]]
    )
  };

  function forSeat(size, seatId) {
    return {portrait:portrait[size][seatId], landscape:landscape[size][seatId]};
  }

  function place(element, anchors, type) {
    for (const [orientation, points] of Object.entries(anchors)) {
      const [x,y] = points[type];
      const topRowBet = type === "bet" && orientation === "portrait" && points.seat[1] <= 12;
      // A tall portrait table leaves too much space below the top seats if the gap scales with table height.
      const top = topRowBet ? `min(${y}%, calc(${points.seat[1]}% + clamp(48px, 7vw, 56px)))` : `${y}%`;
      element.style.setProperty(`--${orientation}-x`, `${x}%`);
      element.style.setProperty(`--${orientation}-y`, top);
    }
  }

  return {forSeat, place};
})();

if (typeof module !== "undefined" && module.exports) module.exports = BattleTableLayout;
