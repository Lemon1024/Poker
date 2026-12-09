# V2.2 R2 河牌实验

[最终验收](final-acceptance.md) · [发布门槛](release-gate.json) · [完整分组](simulation-summary.csv) · [抓诈唬](river-catch-calibration.md) · [薄价值](river-thin-value-analysis.md) · [Android](../android-ai-v22-r2/final-acceptance.md)

**FAIL。V2.1 默认不变，R1 的 v22 入口保留。** 在独立确认的 800,000 对中，R2 相对 R1 为 −0.004125 BB/100，95% 区间 [−0.0233125, +0.0145]。不构建或发布 R2 APK。

## 如何复查

从仓库根目录执行。Node 版本和每次运行的命令、退出码、起止时间、指纹、输出哈希见 [runs](runs/)。阶段回执另存压缩文件与内容的有序哈希。原始区块、固定局面和冻结前副本分别保存在本机 blocks、nodes 和 before，按仓库惯例忽略，未清理。复核需要保留这些本机文件。

```powershell
python tools/stage-v22-r2.py
node tools/river-nodes-v22-r2.cjs
node tools/simulate-ai-v22-r2.cjs verify
node tools/report-v22-r2.cjs extended
node reports/ai-quality-v22-r2/describe-calibration.cjs
node reports/ai-quality-v22-r2/describe-prices.cjs
node tools/gate-v22-r2.cjs
```

打开生成的 `.work/ai-v22-r2/index.html?aiQuality=v22r2` 或其下的 `battle/index.html?aiQuality=v22r2`。原始根目录属于冻结基线，直接向原页面追加该键仍回退 V2.1。隔离树内 Node session 读取进程变量 `POKER_AI_QUALITY`，独立调用可用 `require("./battle/route-r2")("v22r2").bots`。应用账户、规则、签名和数据库 Schema 均未改。浏览器 Worker 测试使用本机 Edge、Playwright 和 appassets HTTPS 拦截，变量见 runs 中对应的 JSON。

- [开工快照](hashes-before.json)包含 R1 输入及历史报告共 499 项 SHA-256。[新域检查](key-proof.json)核验域前缀，并避开历史固定节点。[实验设计](experiment-design.md)早于固定探索，[开发决定](candidate-notes.md)早于正式确认。
- [冻结清单](hashes-after.json)含 73 个输入，指纹 `71763b845788aee77fab97cc78be9b625b09c268140a23994871185087b39722`。阶段命令依次为 `node tools/simulate-ai-v22-r2.cjs smoke 14`、`standard 14` 和 `extended 14`。同签名已存在的区块先校验再复用。确认集禁止调参。历史试跑与失败日志保留。
- [测试](test-results.log)含两套 Node 回归、真实 Node session、Worker 失效及超时测试、跨运行时对照。开发时的失败也保留在 runs。首轮薄价值小样本没覆盖弱牌支付，补了独立开发牌例。Node session 测试按结算后的公开复盘读取已亮牌解释。原版 R1 的跨引擎浮点尾差单列，R2 的序列化解释要求三端精确一致。
- 固定确认入口在主进程校验冻结文件时出现 CommonJS 循环导入警告。触发的是互相引用的离线工具，实际计算由独立 Worker 执行，两批输出均已完成且压缩证据通过哈希复核。为保留确认指纹，未在确认后重写脚本。Java 编译提示宿主引用过时 API。
- 统计文件中的 `a: null` 仅指与基线完全一致时复用结算。同一手的两臂分开更新公开画像。仿真合计采用 8 个格子的最终样本，不把 Smoke / Standard 额外累加。规则补测 [unequal-stacks.json](unequal-stacks.json)使用独立探索域，不计入确认收益。
- 原始 V2.2、R1 和本轮分开评估。[原始 V2.2](../ai-quality-v22/release-gate.json)为 FAIL，[R1](../ai-quality-v22-r1/release-gate.json)为实验 PASS。R2 相对 R1 的本轮 FAIL 不改变先前结论。
