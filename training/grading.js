/* Values are incremental BB for the same exact hand and frozen continuation. */
const ScenarioGrading = (() => {
  "use strict";
  const rules = Object.freeze({version:"interval-v1",epsilonBB:.02,minReach:1e-7,
    residualFrequency:.01,residualCostBB:.002,residualDrift:.005});
  const labels = {fold:"弃牌",check:"过牌",call:"跟注",bet:"下注",raise:"加注"};
  const nonnegative = n => Number.isFinite(n) && n>=0;
  const sum = (items,f) => items.reduce((total,item,i)=>total+f(item,i),0);
  function validate(actions,grouped=true) {
    if (!Array.isArray(actions) || actions.length<2 || !actions.every(a=>a &&
        Object.hasOwn(labels,a.action) && a.includedInModel!==false && a.legalInGame!==false &&
        nonnegative(a.frequency) && a.frequency<=1) ||
        Math.abs(sum(actions,a=>a.frequency)-1)>1e-8 ||
        (grouped && new Set(actions.map(a=>a.action)).size!==actions.length)) {
      throw Error("缺少完整的合法动作频率，无法评分。");
    }
  }

  function aggregate(raw) {
    validate(raw,false);
    const groups = new Map();
    for (const a of raw) {
      if (!groups.has(a.action)) groups.set(a.action,[]);
      groups.get(a.action).push(a);
    }
    return [...groups].map(([action,rows])=>{
      const frequency=sum(rows,r=>r.frequency);
      const relevant=rows.length===1 ? rows : rows.filter(r=>r.frequency>0);
      function conditional(key,valid) {
        if (!relevant.length || !relevant.every(r=>valid(r[key]))) return null;
        return rows.length===1 ? rows[0][key] : sum(relevant,r=>r[key]*r.frequency)/frequency;
      }
      return {action,frequency,evBB:conditional("evBB",Number.isFinite),deltaBB:conditional("deltaBB",nonnegative),
        drift:rows.every(r=>nonnegative(r.drift)) ? sum(rows,r=>r.drift) : null,
        rawActionIds:rows.flatMap(r=>r.rawActionIds || [r.id || r.action]),
        evMeaning:rows.length===1 ? "single_action" : "conditional_group_continuation"};
    });
  }

  function assess(q) {
    const unavailable = reason => ({eligible:false,reason,rows:[]});
    if (q.status!=="ready") return unavailable("该结果当前不可评分。");
    if (q.datasetId!==undefined && (q.sourceType!=="solver" || q.qualityStatus!=="converged" ||
        q.datasetId!=="camp-custom-hu" || q.datasetVersion!==q.resultVersion ||
        q.sourceKind!=="local_equilibrium")) return unavailable("尚无适用的可评分数据，仅供参考。");
    if (q.sourceKind==="local_equilibrium" && (!nonnegative(q.quality?.exploitabilityBB) ||
        q.quality.exploitabilityBB>.02 || !Number.isSafeInteger(q.quality.iterations) || q.quality.iterations<=0)) {
      return unavailable("本地模型尚未通过求解质量门槛。");
    }
    try {validate(q.actions);} catch(e) {return unavailable(e.message);}
    if (q.gradingEligibility!=="ev") return unavailable("仅比较参考频率，未确认局部价值精度。");
    if (!nonnegative(q.actualInfosetReach) || q.actualInfosetReach<rules.minReach) {
      return unavailable("该局面的到达权重过低或未知，仅供参考。");
    }
    const actions=q.actions;
    if (!actions.every(a=>Number.isFinite(a.evBB) && nonnegative(a.deltaBB))) {
      return unavailable("部分动作缺少价值或可靠误差界，仅供参考。");
    }
    const best=Math.max(...actions.map(a=>a.evBB));
    const bestLower=Math.max(...actions.map(a=>a.evBB-a.deltaBB));
    const bestUpper=Math.max(...actions.map(a=>a.evBB+a.deltaBB));
    let suspect=false;
    const rows=actions.map(a=>{
      const loss=best-a.evBB;
      const lower=Math.max(0,bestLower-(a.evBB+a.deltaBB));
      const upper=Math.max(0,bestUpper-(a.evBB-a.deltaBB));
      const large=lower>rules.epsilonBB+1e-12;
      const residual=large && a.frequency>0 && a.frequency<=rules.residualFrequency &&
        a.frequency*loss<=rules.residualCostBB && nonnegative(a.drift) && a.drift<=rules.residualDrift;
      if (large && a.frequency>0 && !residual) suspect=true;
      const kind=large ? "loss" : upper<=rules.epsilonBB+1e-12 ?
        (a.frequency>0 ? "accepted" : "equivalent") : "reference";
      return {action:a.action,loss,lower,upper,residual,kind};
    });
    return suspect ? unavailable("局部质量需复核，暂不判定动作优劣。") : {eligible:true,rows,reason:null};
  }

  function action(q,choice) {
    validate(q.actions);
    const chosen=q.actions.find(a=>a.action===choice);
    if (!chosen) throw Error("请选择本题提供的动作。");
    const result=assess(q);
    if (!result.eligible) {
      const label=q.gradingEligibility==="frequency_reference" && q.status==="ready" ?
        (chosen.frequency>0 ? "参考策略采用" : "参考策略未采用") : "仅提供参考，暂不评分";
      return {kind:"reference",label,reason:result.reason,loss:null};
    }
    const row=result.rows.find(r=>r.action===choice);
    const gap=row.loss.toFixed(3)+" BB";
    const feedback={
      accepted:["策略内选择","在本题给定范围和后续策略下，"+labels[choice]+"与最高参考价值的差距在教学容差内。"],
      equivalent:["接近等价","参考策略未采用这一动作，但同一手牌下的价值差在教学容差内。"],
      loss:["有明显损失",(row.residual ? "参考中的微小频率属于迭代残余。" : "")+"本题动作方向的参考 EV 差为 "+gap+"，超过教学容差。"],
      reference:["仅提供参考，暂不评分","价值差的误差区间跨越教学容差，无法确定是否存在明显损失。"]
    };
    const [label,reason]=feedback[row.kind];
    return {...row,label,reason};
  }

  function frequency(q,percent) {
    validate(q.actions);
    if (!Array.isArray(percent) || percent.length!==q.actions.length ||
        !percent.every(n=>Number.isInteger(n) && n>=0 && n<=100) || sum(percent,n=>n)!==100) {
      throw Error("每项须为 0 到 100 的整数，合计须为 100%。");
    }
    const exact=q.actions.map(a=>100*a.frequency);
    const nearest=exact.map(Math.floor);
    const missing=100-sum(nearest,n=>n);
    const order=exact.map((n,i)=>({i,remainder:n-nearest[i]})).sort((a,b)=>b.remainder-a.remainder);
    for (const {i} of order.slice(0,missing)) nearest[i]++;
    const distance=u=>sum(exact,(n,i)=>Math.abs(u[i]-n))/200;
    const d=distance(percent),minDistance=distance(nearest);
    const matched=d<=minDistance+1e-10;
    const similarity=100*(1-d);
    return {kind:"frequency",similarity,matched,distance:d,minDistance,
      differences:percent.map((n,i)=>n-exact[i]),
      label:matched?"输入精度内完全匹配":"与本参考分布的接近度 "+similarity.toFixed(2)+"%",
      reason:matched?"按 1% 步长输入时，这组比例已经达到可实现的最小分布偏差。":
        "表中偏差按你的输入减去参考频率计算，正数表示该动作填得偏多。"};
  }
  return {rules,aggregate,assess,action,frequency,validate};
})();
if (typeof module!=="undefined" && module.exports) module.exports=ScenarioGrading;
