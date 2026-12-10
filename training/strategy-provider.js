/* Load only the requested family/street. Classic scripts also work from file://. */
const ScenarioProvider = (() => {
  "use strict";
  const coverage=ScenarioIndex;
  const cache=new Map(), pending=new Map(), registrations=new WeakMap();
  const errors={
    missing:"当前设备没有此题包。可返回特训地图，或安装完整离线包后重试。",
    invalid:"题包校验未通过。请安装完整离线包后重试。",
    timeout:"读取题包超时。你可以重试，或返回特训地图。"
  };
  function register(rows) {
    const script=document.currentScript;
    const job=script&&registrations.get(script);
    if(!job || !Array.isArray(rows)) return;
    const cells=coverage.filter(c=>c.file===job.file);
    if(rows.length!==cells.reduce((n,c)=>n+c.distinctQuestionCount,0)) return;
    try {
      for(const q of rows) {
        if(!cells.some(c=>c.familyId===q.familyId && c.street===q.street && c.heroView===q.heroView &&
            c.resultIds.includes(q.resultId)) || !q.questionId.startsWith(q.resultId+".")) return;
        ScenarioGrading.validate(q.actions);
      }
      job.validation=StrategyData.register(job.file,rows).then(()=>rows,()=>null);
    }catch{
      job.validation=null;
    }
  }
  async function load(cell) {
    if(!cell?.file) return [];
    const file=cell.file;
    if(cache.has(file)) return cache.get(file);
    if(!pending.has(file)) {
      const script=document.createElement("script");
      const job={file,validation:null};
      registrations.set(script,job);
      script.src="../data/training/"+file;
      const promise=new Promise((resolve,reject)=>{
        let settled=false;
        const timer=setTimeout(()=>finish(null,"timeout"),10000);
        function finish(rows,reason) {
          if(settled) return;
          settled=true;
          clearTimeout(timer);
          pending.delete(file);
          registrations.delete(script);
          script.remove();
          if(rows) {
            cache.set(file,rows);
            resolve(rows);
          } else reject(Error(errors[reason]));
        }
        script.onerror=()=>finish(null,"missing");
        script.onload=async()=>finish(await job.validation,"invalid");
        document.head.append(script);
      });
      pending.set(file,promise);
    }
    return pending.get(file);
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
