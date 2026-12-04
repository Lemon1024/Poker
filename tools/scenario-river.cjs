/* Offline M1. Ranges start at the river, conditional on the stated history. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {Worker,isMainThread,workerData,parentPort} = require('node:worker_threads');
const local = require('../strategy/local-model.js');
const createSolver = require('../strategy/solver.js');
const evaluate = require('../strategy/evaluate.js');
const engine = require('../web/equity.js')();
const {families} = require('../training/scenarios.js');
const hash = value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const build = hash(['../strategy/solver.js','../strategy/evaluate.js','../strategy/local-model.js','../web/equity.js']
  .map(name=>fs.readFileSync(require.resolve(name),'utf8').replaceAll('\r\n','\n')));
const targetBB = .02;
const minIterations = 32768;
const dir = path.resolve(__dirname,'../.work');
const cache = path.join(dir,'scenario-river-cache');
const boards = [
  ['双同花转三同花','Js 8s 3d 6c Ks','R04'],
  ['低连接转四连张','9h 8c 7d 2s Tc','R05'],
  ['A 高干燥转成对','As 7d 2c 9h 7c','R06'],
  ['高张双同花落空','Qs 9s 4c 3h 2d',null]
];
// Deliberate class samples (OOP then IP), NOT action probabilities. Include
// premium pairs, defended broadways, draws and misses from the two roles.
const ranges = {
  'SRP-BTN-BB': ['K9s QJs T8s 98s 76s A4s 44','AKs AJo KQs JTs 65s 99 77'],
  'SRP-BB-SB': ['A9o KTs Q8s J9s T7s 55 33','KJo QTs J8s 87s A3s 96s 66'],
  'SRP-HJ-BB': ['AJs KTo QTs 98s 76s 88 55','AQs KQs ATs JTs QQ TT 77'],
  'SRP-UTG-BB': ['AJo KQs QJs JTs T9s 99 44','AKo AQs KJs AA KK JJ 88'],
  'SRP-BTN-UTG': ['AKs AQo KQs AJs AA JJ TT','AQs KJs QJs JTs TT 99 77'],
  'SRP-BTN-MP': ['AKo AJs KQs QJs KK TT 88','ATs KQs JTs T9s 99 88 66'],
  '3BP-BTN-BB': ['AA QQ TT AKs A5s KJs QTs','JJ 99 88 AQo KQs JTs T9s'],
  '3BP-BTN-SB': ['AA KK JJ AKo AQs KQs A4s','QQ TT 88 AJs KJs QJs 98s'],
  '3BP-BB-SB': ['QQ JJ 99 AQs KJs T9s 87s','AA KK TT AKo A9s KTs A5s'],
  '3BP-UTG-BB': ['AA KK QQ AKs AKo AQs A5s','QQ JJ TT 99 AKs AQs KQs'],
  '3BP-BTN-UTG': ['KK QQ JJ TT AKo AQs KQs','AA KK QQ AKs AJs KQs A5s']
};

function sample(classes,board) {
  return classes.split(' ').map(([a,b,type])=>{
    for (const s of 'shdc') for (const t of 'shdc') {
      if ((type==='s') !== (s===t) || board.includes(a+s) || board.includes(b+t)) continue;
      return {cards:[a+s,b+t],weight:1};
    }
    throw Error('No legal suit assignment for '+a+b);
  });
}
function makeModels() {
  return families.slice(1).flatMap(({id,IP,OOP,line})=>boards.map(([texture,cards,boardTopic])=>{
    const board = cards.split(' '), [oop,ip] = ranges[id];
    const three = id.startsWith('3BP'), committed = three ? 8 : 2.5;
    const deadBB = ([IP,OOP].includes('BB') ? 0 : 1) + ([IP,OOP].includes('SB') ? 0 : .5);
    const potBB = 2*committed+deadBB, stackBB = 20-committed;
    const stack = stackBB*2, bet = boardTopic===null ? stack : three ? 12 : 6;
    const {model:game} = local.normalize({kind:'river',board,root_pot:2*potBB,remaining_stacks:{oop:stack,ip:stack},
      oop_range:sample(oop,board),ip_range:sample(ip,board),chipsPerBB:2,
      betting_model:{open_bets:[bet],raise_to_after_open:bet===stack ? {} : {[bet]:[stack]}}});
    return {familyId:id,positions:{IP,OOP},game,texture,boardTopic,board:game.board,potBB,stackBB,deadBB,
      preflopLine:line.replace('开池','开池至 2.5 BB').replace('3Bet','3Bet 至 8 BB')+'，其余位置弃牌',
      priorHistory:'翻牌、转牌双方过牌',originTableSize:null,playersEligibleForPot:2,bigBlindInModelUnits:2,
      initialStackBB:20,blindsBB:[.5,1],anteBB:0,rake:0,
      jointRangeConstruction:'按角色指定河牌牌类，按 shdc 顺序取首个未阻断组合，等权乘积排除冲突后归一化。忽略弃牌者条件牌张。',
      limitations:['自定义河牌范围，前序行动为假设，不从翻前策略推导','零抽水，单一开注，至多加注一次']};
  }));
}

function solve(model,{checkpoint,save=()=>{},maxIterations=131072}={}) {
  const {game,bigBlindInModelUnits:bb} = model;
  const solver = createSolver(game,checkpoint?.solver);
  const checkpoints = checkpoint?.checkpoints.slice() || [];
  let previous = checkpoint?.previous, previousEval = previous && evaluate(game,previous);
  const elapsed = checkpoint?.elapsedMs || 0;
  const start = performance.now();
  let policy = solver.policy(), evaluation = evaluate(game,policy);
  while (true) {
    if (solver.iterations && checkpoints.at(-1)?.iterations!==solver.iterations) {
      throw Error('Invalid checkpoint history');
    }
    if ((solver.iterations>=minIterations && evaluation.exploitability/bb<=targetBB) || solver.iterations>=maxIterations) break;
    previous = policy;
    previousEval = evaluation;
    const next = Math.min(maxIterations,Math.max(256,2**(1+Math.floor(Math.log2(solver.iterations)))));
    solver.iterate(next-solver.iterations);
    policy = solver.policy();
    evaluation = evaluate(game,policy);
    checkpoints.push({iterations:next,exploitabilityBB:evaluation.exploitability/bb,
      rootEvBB:evaluation.root_ev.map(n=>n/bb)});
    save({solver:solver.checkpoint(),previous,checkpoints,elapsedMs:elapsed+performance.now()-start});
  }
  const exploitabilityBB = evaluation.exploitability/bb;
  const quality = {exploitabilityBB,targetBB,potFraction:evaluation.pot_fraction,nashConvBB:evaluation.nash_conv/bb,
    rootEvBB:evaluation.root_ev.map(n=>n/bb),bestResponseBB:evaluation.best_response_ev.map(n=>n/bb),
    compatiblePairs:evaluation.compatible_pairs,brMethod:'full_information_set_enumeration',brCoverage:'all_compatible_deals_and_actions',
    brSearchErrorBB:0,upperBoundBB:exploitabilityBB,iterations:solver.iterations,maxIterations,
    minIterations,termination:solver.iterations>=minIterations && exploitabilityBB<=targetBB?'converged':'budget_exhausted',
    checkpoints,elapsedMs:elapsed+performance.now()-start,peakProcessRSSKiB:process.resourceUsage().maxRSS,
    engineBuild:build,algorithm:solver.algorithm,averaging:'own_reach_weighted_DCFR_1.5_0_2',seed:null,
    evReference:'incremental_from_current_decision',evPrecision:'float64_exact_enumeration_fixed_continuation',
    policyChecksum:hash(policy)};
  return {quality,policy,evaluation,previous,previousEval};
}

const handTypes = ['高牌','一对','两对','三条','顺子','同花','葫芦','四条','同花顺'];
const ids = cards=>cards.map(card=>engine.cards.indexOf(card));
function exportResult(model,{quality,policy,evaluation,previous,previousEval}) {
  if (quality.termination!=='converged') throw Error(quality.termination);
  const prepared = local.normalize({...model.game,chipsPerBB:model.bigBlindInModelUnits});
  const result = {...prepared,policy,evaluation,quality};
  const questions = [];
  for (const [nodeId,rows] of Object.entries(policy)) for (const hand of Object.keys(rows)) {
    const view = local.query(result,nodeId,hand), c = view.context;
    if (view.status!=='available' || view.reachWeight<.0001) continue;
    const heroView = c.actor.toUpperCase(), heroCards = hand.split(' ');
    const category = handTypes[Math.floor(engine.score(ids(heroCards),ids(model.board))/(8192*8192))];
    const otherBB = model.stackBB-c.otherPaidBB;
    const topics = model.boardTopic ? [model.boardTopic] : [];
    if (nodeId.includes('raise:')) topics.push('R09');
    if (otherBB===0) topics.push('R08');
    if (c.toCallBB===0 && category!=='高牌') topics.push('R01');
    if (c.toCallBB>0 && ['一对','两对'].includes(category)) topics.push('R02');
    if (!model.boardTopic && heroCards.every(card=>card[1]==='s')) topics.push('R03');
    if (!topics.length) continue;
    const line = c.publicHistory.map((action,i)=>{
      const [kind,value] = action.split(':'), actor = model.positions[i%2?'IP':'OOP'];
      return actor+(kind==='check'?' 过牌':(kind==='bet'?' 下注 ':' 加注至 ')+Number(value)/c.chipsPerBB+' BB');
    });
    const actions = view.choices.map(({kind,action,evBB,frequency})=>{
      const oldEV = previousEval.infos[nodeId][hand].action_ev[action];
      return {action:kind,frequency,evBB,deltaBB:1e-9,rawActionIds:[action],
        drift:Math.abs(previous[nodeId][hand][action]-frequency),
        evDriftBB:oldEV===null?null:Math.abs((oldEV+c.ownPaidBB*c.chipsPerBB)/c.chipsPerBB-evBB)};
    });
    questions.push({nodeId,heroView,heroCards,topics,category,
      history:model.priorHistory+'；河牌'+(line.length?' '+line.join('，'):'尚无人行动'),
      potBB:c.potBB,ownBB:c.remainingStackBB,otherBB,callBB:c.toCallBB,actualInfosetReach:view.reachWeight,actions});
  }
  return {model,quality,policy,questions};
}

function atomic(file,value) {
  const tmp = file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(value));
  fs.renameSync(tmp,file);
}
function run(model) {
  const key = hash([model,build,local.algorithm,targetBB]);
  const file = path.join(cache,key+'.json');
  let checkpoint;
  if (fs.existsSync(file)) {
    const data = JSON.parse(fs.readFileSync(file,'utf8'));
    if (data.digest!==hash([key,data.checkpoint])) throw Error('Checkpoint checksum mismatch: '+file);
    checkpoint = data.checkpoint;
  }
  const solved = solve(model,{checkpoint,save:value=>atomic(file,{digest:hash([key,value]),checkpoint:value})});
  console.log(model.familyId,model.texture,solved.quality.iterations,solved.quality.exploitabilityBB,solved.quality.termination);
  return exportResult(model,solved);
}
async function main() {
  fs.mkdirSync(cache,{recursive:true});
  const models = makeModels(), results = [];
  let next = 0;
  async function worker() {
    while (next<models.length) {
      const i = next++;
      results[i] = await new Promise((resolve,reject)=>{
        const task = new Worker(__filename,{workerData:models[i]});
        task.once('message',resolve);
        task.once('error',reject);
      });
    }
  }
  await Promise.all(Array.from({length:4},worker));
  atomic(path.join(dir,'scenario-river.json'),results);
  console.log('Published',results.length,'models,',results.reduce((sum,r)=>sum+r.questions.length,0),'questions');
}
module.exports = {makeModels,solve,exportResult,ranges,sample};
if (require.main===module) {
  if (isMainThread) main().catch(error=>{console.error(error); process.exitCode=1;});
  else parentPort.postMessage(run(workerData));
}
