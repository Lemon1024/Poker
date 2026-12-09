# V2.2 决策架构与翻后验收

**2026-12-09 · FAIL · 默认保持 V2.1**。正式 800,000 对整体提升 +9.38 BB/100。独立扩样后共 960,000 对，整体 +9.17 [7.71, 10.68]。河牌成牌首注机会组为 −13.62 [−26.22, −1.26]，触发主要场景退化门槛。未经下一轮独立验收不得切换。实验入口为 `index.html?aiQuality=v22` 或 `battle/index.html?aiQuality=v22`。

## 阅读顺序

1. [最终验收](final-acceptance.md) 和 [机器判定](release-gate.json) 给出发布决定。[原样本初算](gate-extended.json) 仅保存增加统计精度前的历史结果。
2. [调用链](decision-call-graph.md)、[响应树与数学审计](response-model-audit.md)、[实际调用计数](response-integration.json) 说明怎样验证外部模型确实影响选择。
3. [转牌](turn-policy-analysis.md)、[河牌](river-policy-analysis.md)、[动作归因](decision-attribution.json) 和 [河牌首注拆分](river-attribution.json) 区分机会、动作和整手收益。
4. [原设计](experiment-design.md)、[扩样设计](supplement-design.md)、[主样本](simulation-summary.csv)、[追加组](simulation-supplement.csv)、[精度复核](precision.json) 记录抽样方案与全部分层。两份 CSV 的完整数据分别见同名 JSON。街道组可以重叠。
5. [固定校准](fixed-calibration.json)、[离线 Worker](performance.json)、[测试日志](test-results.log) 和 [资源清单](assets.json) 记录工程验证。

## 在仓库根目录使用 PowerShell 复核

需要 Node.js、Python 3、Playwright 与 Chromium 内核浏览器。保留 V2 和 V2.1 旧报告，以便检查种子域和输入指纹。复现会重写 V2.2 同名结果和耗时，需保留原始日志时请在副本中运行。旧版本报告与 APK 无需修改。

```powershell
node reports/ai-quality-v21/check-freeze.cjs
node tools/calibrate-ai-v22.cjs
foreach ($stage in 'smoke','standard','extended') {
  node tools/simulate-ai-v22.cjs $stage 14
  if ($LASTEXITCODE) { throw $stage }
  node tools/report-ai-v22.cjs $stage
  if ($LASTEXITCODE) { throw $stage }
}
node tools/supplement-ai-v22.cjs
node tools/report-ai-v22.cjs supplement
node tools/precision-ai-v22.cjs
node tools/river-attribution-v22.cjs
python -B reports/ai-quality-v22/check-assets.py
node --test tests/*.test.cjs 2>&1 | Tee-Object reports/ai-quality-v22/test-results.log
```

仿真按指纹、种子、桌型、深度和区块定位。重跑同一命令会校验并续用已完成的区块。未随版本控制保存的 blocks 可按冻结代码重新生成。每次汇总重新核验全部区块哈希，在八格中分别重放一个完整区块。Smoke、Standard 是 Extended 的前缀。开发记录、已停用的 pre-webview 和独立追加组均未写入主样本。

下面是本机浏览器配置。其他机器可替换模块与浏览器路径。仅在当前 PowerShell 进程设置变量。默认入口的结果文件名是 `worker-.log`。

```powershell
$env:POKER_PLAYWRIGHT = Join-Path $HOME '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:POKER_BROWSER = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
$env:POKER_REPORT_DIR = (Resolve-Path reports/ai-quality-v22).Path

foreach ($q in '','stable','v2','v21','v22') {
  $env:POKER_AI_QUALITY = $q
  node tests/battle-worker-browser.cjs | Tee-Object "reports/ai-quality-v22/worker-$q.log"
  if ($LASTEXITCODE) { throw 'Worker' }
}
$env:POKER_AI_QUALITY = 'v22'
node tools/measure-battle-worker.cjs
node tools/gate-ai-v22.cjs
```

门槛脚本仅读证据并写入 `release-gate.json`，未通过时返回退出码 1。脚本没有切换策略或安装 APK 的操作。离线测试由 Edge 拦截 appassets 请求并提供本地文件，验证 Blob Worker 与 CSP。没有在 Android 真机或已安装 APK 上运行本轮实验。
