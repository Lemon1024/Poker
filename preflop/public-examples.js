/* A small, attributed set of published examples, not a complete strategy range. */
const PreflopPublicExamples = (() => {
  "use strict";
  const source = Object.freeze({
    name:"Poker Academy 公开案例",
    url:"https://poker.academy/blog/post/what-is-gto-in-poker",
    title:"What is GTO in poker? Equilibrium, mixing and balance with real solver numbers",
    updated:"2026-09-17",
    retrieved:"2026-12-03",
    model:"GGPoker NL200 · 六人现金桌 · 100 BB",
    rake:"原文未详列抽水比例与封顶，仅作该模型的公开案例。",
    ev:"单位 BB，以弃牌为 0。KQs 的数据保留原文给出的三位小数，面板显示两位。",
    scope:"仅收录原文明确公布的 5 个手牌案例，不代表完整 169 类手牌或九人策略。",
    note:"原文 LJ 是六人桌首个行动位置，映射为本项目 UTG。"
  });
  const value = (frequency,ev,available=true) => Object.freeze({available,frequency,ev});
  const unavailable = () => value(null,null,false);
  const examples = Object.freeze([
    Object.freeze({id:"bb-btn-kqs",nodeId:"bb-vs-btn",label:"BB · KQs",hand:"KQs",actions:Object.freeze({fold:value(0,0),call:value(0.339,1.188),raise:value(0.661,1.187)})}),
    Object.freeze({id:"bb-btn-aa",nodeId:"bb-vs-btn",label:"BB · AA",hand:"AA",actions:Object.freeze({fold:value(0,0),call:value(0,6.19),raise:value(1,10.47)})}),
    Object.freeze({id:"bb-btn-a2s",nodeId:"bb-vs-btn",label:"BB · A2s",hand:"A2s",actions:Object.freeze({fold:value(0,0),call:value(1,0.46),raise:value(0,0.43)})}),
    Object.freeze({id:"btn-j3s",nodeId:"btn-open",label:"BTN · J3s",hand:"J3s",actions:Object.freeze({fold:value(0.483,0),call:unavailable(),raise:value(0.517,0)})}),
    Object.freeze({id:"utg-qjo",nodeId:"utg-open",label:"UTG · QJo",hand:"QJo",actions:Object.freeze({fold:value(0.416,0),call:unavailable(),raise:value(0.584,0)})})
  ]);
  const nodes=Object.freeze([
    Object.freeze({id:"bb-vs-btn",label:"BB 面对 BTN 开池",context:Object.freeze({tableSize:6,mode:"vsOpen",hero:"BB",opponent:"BTN",effectiveStackBB:100}),openToBB:2.5,raiseToBB:11}),
    Object.freeze({id:"btn-open",label:"BTN 无人开池",context:Object.freeze({tableSize:6,mode:"open",hero:"BTN",opponent:null,effectiveStackBB:100}),openToBB:2.5,raiseToBB:2.5}),
    Object.freeze({id:"utg-open",label:"UTG 无人开池",context:Object.freeze({tableSize:6,mode:"open",hero:"UTG",opponent:null,effectiveStackBB:100}),openToBB:2.5,raiseToBB:2.5})
  ]);
  function matchingNodes(query) {return nodes.filter(node=>node.context.tableSize===Number(query.tableSize)&&node.context.mode===query.mode&&
    node.context.hero===query.hero&&node.context.opponent===(query.mode==="open"?null:query.opponent));}
  function handDetail(nodeId,hand) {
    const node=nodes.find(item=>item.id===nodeId);if(!node) return null;
    const example=examples.find(item=>item.nodeId===nodeId&&item.hand===hand);
    if (example) return {hand,status:"available",actions:example.actions,partial:true};
    return {hand,status:"missing",partial:true,actions:{fold:value(null,null),call:value(null,null,node.context.mode!=="open"),raise:value(null,null)}};
  }
  return Object.freeze({source,nodes,examples,matchingNodes,handDetail});
})();
if (typeof module!=="undefined"&&module.exports) module.exports=PreflopPublicExamples;
