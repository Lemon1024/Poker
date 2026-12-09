# AI Quality V2 · 2026-12-09

**验收为 FAIL，保留稳定策略。** 800,000 对同种子完整牌局中，候选相对开工工作区 B 的收益差为 **−4.47 BB/100**，95% 置信区间 **[−6.07, −2.78]**。固定节点改善与完整对局结论相反。没有发布或替换任何 APK、ZIP，没有提交、切换分支、回退或清理 Git 改动。

- [最终验收及 15 项回答](final-acceptance.md) · [负向分组与原因](regression-analysis.md) · [实验设计](experiment-design.md)
- [完整结果 CSV](simulation-summary.csv) · [完整 JSON](simulation-summary.json) · [独立逐手重算](audit-extended.json) · [7,200 手决策归因](decision-attribution.json)
- [工作区保护](phase0-audit.md) · [变更清单](changed-files.txt) · [相对开工快照的增量](increment.diff) · [开工 SHA-256](hashes-before.json) · [最终 SHA-256](hashes-after.json)
- [牌面与阻断](board-texture-audit.md) · [响应与 EV](response-model-analysis.md) · [固定校准](calibration.json) · [性能](performance.json) · [全日志](test-results.log) · [命令及退出码](exits.txt)

## 过程和使用边界

1. 先保护未提交工作区。A 只用于复现历史固定校准，B 为开工时 174 个源码及依赖文件的工作区快照。所有旧文件均仍存在。V2 的 26 项源码、入口、工具与测试增量见清单，报告和检查点另存本目录。引擎和翻前数据库均未改动。
2. 牌面独立验证通过后接入响应模型，数学、引擎和 Worker 验证通过后才进入策略校准。之后对齐模式和统计口径。在第一次 Standard 期间追加检查发现阻断公式的单缺口边界，旧结果归档在 pre-boundary。先重过 Phase 1 至 4 的检查，再从 Smoke 按修正后的指纹运行。旧结果不计入最终样本。
3. [Smoke](simulation-smoke.csv)、[Standard](simulation-standard.csv)、[Extended](simulation-extended.csv) 每格累计为 200、20,000 和 100,000 对。Standard 的差值为 −4.62，八组均需扩样。扩样后所有分组保留。Phase 6 从全部 16,000 个检查点重建统计，除阶段名外与 Extended 完全相同。数据指纹为 `4fa5ea94611ff15268add521f16449368763c08d1e2afce7af771e28bc80aa91`。
4. 正常打开 [对战页](../../battle/index.html) 使用稳定策略。测试入口为 `battle/index.html?aiQuality=v2`，无需持久化开关。稳定决策工厂由 [生成脚本](freeze-stable.cjs) 校验 B 的四项 SHA-256 后封装。[入口测试](release-gate.log) 核对 48 组输入。画像机会、公开视图和规则仍由当前工程共享。两条路径的 [默认 Worker](worker-stable.log) 与 [候选 Worker](worker-candidate.log) 均验证离线、并发、过期与超时保护。
5. 对战 125/125 和全量 245/245 通过。[首次反馈浏览器运行](battle-feedback-browser.log) 在九人桌第二手等待下注提示时超时，原因未确认。未改断言、脚本或时限，单独重跑 [8 组 72 条动作](battle-feedback-isolated/feedback.json) 全部通过，无外部请求或页面错误。首次结果也已保存。测试覆盖桌面 Edge 和模拟 appassets 资源路由，未在真机测试。

## 复现

以下记录对应历史实验，当前默认策略见 [V2.1 验收](../ai-quality-v21/final-acceptance.md)。要查看本机归档的历史分块，先在项目根目录运行 `./tools/cleanup-project.ps1 -RestoreSimulation v2`。参见[归档说明](../../docs/DEVELOPMENT.md#还原和复核)。

从项目根目录运行，保留 `.work/humanization-base`、`.work/ai-quality-v2-baseline` 和本目录。环境变量沿用原 Playwright 和浏览器安装路径。固定校准每 288 个节点保存一次，原 10,368 个种子不变。补测和仿真默认种子 260209。仿真另支持 `--seeds 260209,260210` 和 `--workers 8`。独立新实验应设置新的 POKER_REPORT_DIR。

```powershell
$env:POKER_REPORT_DIR=(Resolve-Path reports/ai-quality-v2).Path
$env:POKER_ENTRY=(Resolve-Path index.html).Path
$env:POKER_PLAYWRIGHT=Join-Path $HOME '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:POKER_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node --test tests/battle*.test.cjs
node --test tests/*.test.cjs
node tools/calibrate-ai-quality-v2.cjs
node tools/simulate-ai-population.cjs --stage smoke
node tools/simulate-ai-population.cjs --stage standard
node tools/simulate-ai-population.cjs --stage extended
node tools/simulate-ai-population.cjs
node reports/ai-quality-v2/audit-pairs.cjs summary
$env:POKER_BASELINE=(Resolve-Path .work/ai-quality-v2-baseline).Path
node tools/measure-battle-worker.cjs
node tests/battle-worker-browser.cjs
$env:POKER_AI_QUALITY='v2'
node tests/battle-worker-browser.cjs
node tests/battle-feedback-browser.cjs
```

[运行记录](exits.txt) 包括新增测试先失败、回归定位、修正与最终验收的实际退出码。区块文件包含按手汇总、公开配置和计时，不保存未公开底牌或牌堆。所有统计均为模拟结果。
