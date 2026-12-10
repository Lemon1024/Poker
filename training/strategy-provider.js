/* Load only the requested family/street. Classic scripts also work from file://. */
const ScenarioProvider = (() => {
  "use strict";
  const coverage=ScenarioIndex;
  const cache=new Map(), pending=new Map(), checks=new Map();
  function register(rows) {
    const file=document.currentScript.src.split("/").pop();
    const cells=coverage.filter(c=>c.file===file);
    if(!cells.length || rows.length!==cells.reduce((n,c)=>n+c.distinctQuestionCount,0)) return;
    for(const q of rows) {
      if(!cells.some(c=>c.familyId===q.familyId && c.street===q.street && c.heroView===q.heroView &&
          c.resultIds.includes(q.resultId)) || !q.questionId.startsWith(q.resultId+".")) return;
      ScenarioGrading.validate(q.actions);
    }
    checks.set(file,StrategyData.register(file,rows).then(()=>rows,()=>null));
  }
  async function load(cell) {
    if(!cell?.file) return [];
    const file=cell.file;
    if(!cache.has(file) && !pending.has(file)) {
      pending.set(file,new Promise((resolve,reject)=>{
        const script=document.createElement("script");
        script.src="../data/training/"+file;
        script.onload=script.onerror=async()=>{
          const rows=await checks.get(file);
          checks.delete(file);
          if(rows)cache.set(file,rows);
          pending.delete(file);
          script.remove();
          if(cache.has(file)) resolve();
          else reject(Error("本地题包缺失或版本不匹配，请重新安装完整离线包。"));
        };
        document.head.append(script);
      }));
    }
    await pending.get(file);
    return cache.get(file);
  }
  async function listQuestions({familyId,heroView,street,topic,originTableSize=null}) {
    if(originTableSize!==null) return [];
    const cell=coverage.find(c=>c.familyId===familyId && c.street===street && c.heroView===heroView);
    return (await load(cell)).filter(q=>q.heroView===heroView && (!topic || q.topics.includes(topic)));
  }
  async function getQuestion(id) {
    const result=String(id).split(".")[0];
    const cell=coverage.find(c=>c.resultIds.includes(result));
    return (await load(cell)).find(q=>q.questionId===id) || null;
  }
  async function getProvenance(resultId) {
    const cell=coverage.find(c=>c.resultIds.includes(resultId));
    const q=(await load(cell)).find(q=>q.resultId===resultId);
    return q && {...StrategyData.provenance(q),resultId,modelHash:q.modelHash,quality:q.quality,limitations:q.limitations,sourceKind:q.sourceKind};
  }
  return {coverage,register,listQuestions,getQuestion,getAnswer:getQuestion,getProvenance,
    listCoverage:async(query={})=>coverage.filter(c=>Object.entries(query).every(([k,v])=>c[k]===v))};
})();
