# R1 决策链核对

入口与[原版调用链](../ai-quality-v22/decision-call-graph.md)相同。首页与对战页只有显式 `?aiQuality=v22` 会启用本轮 R1。Node session 默认加载 `battle/value-release.js`，测试用 runtime.bots 注入候选。Blob Worker 复用相同工厂。未添加新前端文件、账户字段或网络请求。

1. V2.1 先计算公开特征、候选尺度与风格先验。翻前保持 V2.1，所有翻后动作仍只推进一次决策 RNG。
2. `strategy-evaluator.js` 建立同一公开视图、权益样本与可争夺分池。未面对下注时对照过牌，面对下注时对照跟注与弃牌。公共牌未发完时，跟注使用 `postflop-policy.js` 内的有限兑现率修正。
3. 候选各尺度依次走 `BattleResponse.probabilities → evaluate → settle`，按响应者和分池权重计算净 EV。河牌价格单独决定支付范围。阻断牌、薄价值、诈唬和再加注风险进入策略选择。合法动作再由引擎验证。
4. Worker 离线验证覆盖无参数、stable、v2、v21 和 v22。浏览器主线程与 Worker 的 action、rngState、basis 对应一致，过期回包不能提交，超时走安全回退。
5. 只有离线仿真使用 `tools/river-probe-v22.cjs`。同节点重放从基线的公开局面重新行动。抓诈唬原版计价和强弱支付比较均在终局后进行，未向任何策略暴露对手私牌、发牌状态或未来公共牌。

正式候选共调用外部响应模型 4,133,698 次。翻牌 2,315,988，转牌 1,220,493，河牌 597,217。计数包括 A 模式中的候选对手和不同下注尺度，独立重放与原版重新计价不向正式统计传入计数器。见 [response-integration.json](response-integration.json)。
