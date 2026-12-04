/* Curriculum IDs describe intent. They never imply a sourced starting range. */
const Scenarios = (() => {
  "use strict";
  const topics = {};
  for (const [prefix,names] of Object.entries({
    F:"A高干燥面 K/Q高干燥面 中低张非连接面 高连接面 低连接面 双同花面 单色面 成对面",
    T:"空白转牌 高张转牌 同花完成 顺子完成或加强 公共牌成对 新增听牌 延迟下注 翻牌加注后的转牌",
    R:"价值下限 抓诈唬 未完成听牌 同花完成 顺子完成 成对河牌 三枪防守 面对大注或全下 主动下注后遇到加注"
  })) names.split(" ").forEach((name,i)=>topics[prefix+"0"+(i+1)]=name);
  const families = [{id:"PF",title:"翻前特训",topics:[],line:"开池、面对开池、应对 3Bet"}];
  const units = [];
  for (const [id,opener,focus,goal] of [
    ["SRP-BTN-BB","BTN","156 237 237","比较宽范围下的防守与持续施压"],
    ["SRP-BB-SB","SB","368 17 12","辨认盲位主动方无位置的决策"],
    ["SRP-HJ-BB","HJ","235 24 17","比较较紧开池后的继续条件"],
    ["SRP-UTG-BB","UTG","145 35 28","识别早位范围与边缘牌防守"],
    ["SRP-BTN-UTG","UTG","26 78 29","比较冷跟后的反击与延迟进攻"],
    ["SRP-BTN-MP","LJ","137 27 16","比较中位开池与按钮冷跟"],
    ["3BP-BTN-BB","BTN","126 13 28","识别低筹码底池比下的防守"],
    ["3BP-BTN-SB","BTN","278 25 29","比较小盲主动与按钮防守"],
    ["3BP-BB-SB","SB","156 47 13","练习有位置的盲位再加注方"],
    ["3BP-UTG-BB","UTG","147 35 28","辨认早位面对再加注的继续范围"],
    ["3BP-BTN-UTG","UTG","238 12 19","比较有位置再加注与早位防守"]
  ]) {
    const [pool,IP,other]=id.split("-"), OOP=other==="MP"?"LJ":other;
    const second=opener===IP?OOP:IP, three=pool==="3BP", plannedTableSize=OOP==="LJ"?9:6;
    const line=opener+" 开池，"+second+(three?" 3Bet，"+(id==="3BP-BTN-SB"?"BB 弃牌，":"")+opener+" 跟注":second==="BTN"?" 冷跟":" 跟注");
    const title=IP+" vs "+(OOP==="LJ"?"中位（LJ）":OOP)+" · "+(three?"3Bet 池":"单次加注池");
    const tags=focus.split(" ").flatMap((part,i)=>[...part].map(n=>"FTR"[i]+"0"+n));
    families.push({id,title,IP,OOP,opener,aggressor:three?second:opener,line,plannedTableSize,topics:tags,goal});
    for (const heroView of ["IP","OOP"]) for (const street of ["flop","turn","river"])
      units.push({id:[id,heroView,street].join("/"),familyId:id,heroView,street,plannedTableSize,
        topics:tags.filter(t=>t[0]===street[0].toUpperCase()),goal,firstAnswers:{action:10,frequency:10}});
  }
  return {version:"sc1",families,topics,units};
})();
if(typeof module!=="undefined" && module.exports) module.exports=Scenarios;
