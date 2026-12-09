# V2.2 R1 河牌专项

**PASS，默认保留 V2.1。** 独立 80 万对总体为 +9.49 BB/100，基线有河牌成牌首注机会的 55,948 对为 +30.13 [17.43, 42.73] BB/100。原版愿跟注的相同节点上平均绝对误差减少 10.67 BB。R1 对跟注整体偏保守，少量一对跟注仍亏损。显式实验入口为 `index.html?aiQuality=v22` 或 `battle/index.html?aiQuality=v22`。

- [最终验收报告](final-acceptance.md)及[机器判定](release-gate.json)
- [诊断依据](diagnosis.md)、[前街防守](turn-policy-analysis.md)、[河牌重放与估值](river-policy-analysis.md)
- [冻结实验设计](experiment-design.md)、[完整分组](simulation-summary.csv)、[河牌原始统计](river-extended.json)、[原始区块复核](verified.json)
- [全量测试](test-results.log)、[离线性能](performance.json)、[资源指纹](assets.json)

## 复现

从仓库根目录在 PowerShell 中运行。请保留同级目录下原 V2 和 V2.1、V2.2 的历史清单及种子记录。首轮诊断、开发结果只作留档，其构建签名与正式候选不同。下面的命令只复现冻结后的确认集。建议在副本中运行以保留本次的日志与耗时。

```powershell
$env:POKER_V22_RUN = 'r1'
$dir = 'reports/ai-quality-v22-r1'
node reports/ai-quality-v21/check-freeze.cjs
node tools/prepare-river-reference.cjs
node tools/calibrate-ai-v22.cjs
python -B "$dir/check-assets.py"
node --test tests/*.test.cjs 2>&1 | Tee-Object "$dir/test-results.log"
if ($LASTEXITCODE) { throw 'tests' }
foreach ($stage in 'smoke','standard','extended') {
  node tools/simulate-ai-v22.cjs $stage 14
  if ($LASTEXITCODE) { throw $stage }
  node tools/river-review-v22.cjs $stage
  if ($LASTEXITCODE) { throw $stage }
  node tools/report-ai-v22.cjs $stage
  if ($LASTEXITCODE) { throw $stage }
}
```

仿真按签名和种子查找已完成区块，读取时重新验签。缺失区块将按相同输入生成。reference 仅保存上版两个发生改动的策略文件文本。准备脚本从这些文件与原样保留的共享依赖创建隔离的旧版计价器，逐文件比对上版 SHA-256。旧版只获得已结束牌局中的公开决策视图。开发和确认、两次确认之间的原始区块均不混用。

以下为本机的无头 Edge 配置。若运行环境不同，请补充本地 Playwright 和浏览器路径。Worker 使用离线 appassets 路由，计时不含传输和 IndexedDB。默认入口日志为 `worker-.log`。

```powershell
$env:POKER_PLAYWRIGHT = Join-Path $HOME '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:POKER_BROWSER = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
$env:POKER_REPORT_DIR = (Resolve-Path reports/ai-quality-v22-r1).Path

foreach ($q in '','stable','v2','v21','v22') {
  $env:POKER_AI_QUALITY = $q
  node tests/battle-worker-browser.cjs | Tee-Object "$dir/worker-$q.log"
  if ($LASTEXITCODE) { throw 'Worker' }
}
$env:POKER_AI_QUALITY = 'v22'
node tools/measure-battle-worker.cjs
node tools/gate-ai-v22.cjs
if ($LASTEXITCODE) { throw 'gate' }
node "$dir/verify.cjs" | Tee-Object "$dir/verified.json"
```

本次确认集未触发扩样，门槛脚本不负责切换策略。最后的复核脚本专门检查本次 PASS 证据，与门槛判定分开执行。
