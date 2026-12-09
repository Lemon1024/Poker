// Rank semantics are independent of betting and of the opponent's range.
function createRiverHandR2(){
  "use strict";
  const score=(typeof module!=="undefined"&&module.exports?require("../web/equity"):createPokerEngine)().score;
  const base=8192**2;
  function classify(hole,board,estimate){
    const cards=board.concat(hole);
    if(board.length!==5||hole.length!==2||new Set(cards).size!==7||
      cards.some(c=>!Number.isInteger(c)||c<0||c>=52))throw Error("invalid river cards");
    const heroBestRank=score(hole,board),boardBestRank=score([],board);
    const handCategory=Math.floor(heroBestRank/base),boardCategory=Math.floor(boardBestRank/base);
    const categoryImproved=handCategory>boardCategory,sharedBoard=heroBestRank===boardBestRank;
    // In the official rank encoding the upper 13 bits within the category
    // identify the repeated ranks. Straights and flushes have no kickers.
    const kickerImproved=!sharedBoard&&!categoryImproved&&[1,2,3,7].includes(handCategory)&&
      Math.floor(heroBestRank/8192)===Math.floor(boardBestRank/8192);
    const privateMadeHand=handCategory>0&&!sharedBoard&&!kickerImproved;
    const sorted=hole.slice().sort((a,b)=>a-b);
    const one=sharedBoard?null:sorted.find(c=>score([c],board)===heroBestRank);
    const contributingCards=sharedBoard?[]:one==null?sorted:[one];
    const ranks=[...new Set(board.map(c=>c>>2))].sort((a,b)=>b-a);
    const [a,b]=sorted.map(c=>c>>2);
    let group;
    if(sharedBoard)group="shared";
    else if(kickerImproved)group="board-kicker";
    else if(handCategory>=3)group="trips+";
    else if(handCategory===2)group=boardCategory===2?"higher-two":boardCategory===1?"paired-two":"private-two";
    else if(!handCategory)group="high-card";
    else if(a===b)group=a>ranks[0]?"overpair":"pocket";
    else {
      const pair=ranks.includes(a)?a:b;
      group=pair===ranks[0]?(a+b-pair>=10?"top-strong":"top-weak"):pair===ranks.at(-1)?"bottom":"middle";
    }
    const equity=estimate?.equity;
    const showdownValue=Number.isFinite(equity)&&equity>=0&&equity<=1?
      {equity,confidence:estimate.confidence||"low",source:estimate.source||"heuristic"}:
      {equity:null,confidence:"unknown",source:"unknown"};
    return {handCategory,handRank:heroBestRank,boardCategory,privateMadeHand,improvesBoardHand:!sharedBoard,
      sharedBoard,boardBestRank,heroBestRank,group,privateContribution:{categoryImproved,kickerImproved,contributingCards},showdownValue};
  }
  return classify;
}
if(typeof module!=="undefined"&&module.exports)module.exports=createRiverHandR2;
