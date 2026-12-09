# 德扑训练营 V2.2 R2：河牌决策精细化与 Android 正式交付专项
## Codex 执行规格

- 项目：`D:\Agent project\Poker`
- 当前正式默认策略：V2.1
- 当前实验基线：V2.2 R1
- 本轮候选：V2.2 R2
- 任务类型：河牌抓诈唬校准、牌力语义修复、薄价值决策复核、策略版本保护、Android Release 与真机验收
- 原则：先保护 R1，再定位问题；不重做已经通过验收的功能；所有策略修改先在实验入口运行，独立确认通过后再讨论发布。

---

# 0. 执行摘要与本轮边界

## 0.1 当前状态（必须以项目报告为依据）

项目已经完成 V2.2 R1 河牌专项优化，报告位于：

`reports/ai-quality-v22-r1/`

R1 最终验收报告记录：

- 独立确认集：800,000 对完整牌局。
- 相对 V2.1 整体收益差：+9.49 BB/100，95% CI [+7.99, +10.98]。
- 河牌成牌首注机会组：+30.13 BB/100，95% CI [+17.43, +42.73]。
- 转牌成牌首注机会组：+46.16 BB/100，95% CI [+34.85, +57.64]。
- 转牌第二枪机会组：+42.36 BB/100，95% CI [+19.33, +65.14]。
- 河牌单挑持一对面对下注机会组：+402.40 BB/100，95% CI [+364.54, +441.84]。
- 285 项自动化测试通过，无跳过。
- 160 万手正式牌局、23,148,992 个引擎动作；报告记录非法动作、未完成牌局、边池、退款、筹码守恒、隐藏信息投影和重复发牌键错误均为 0。
- R1 的 Worker P50/P95/P99 为 1.2/3.4/4.8ms，最大 9.8ms；低于 25ms 的 P99 预算。
- Solver 普通仿真命中 0 次，233,574 次河牌决策走启发式；受控 Solver 正例测试通过。
- 139 项 Android 离线资源通过核验；本轮报告没有完成 Android 真机实测，也没有构建、覆盖或安装 R1 APK。

**重要：R1 的 PASS 是独立实验验收 PASS，不代表它已经成为正式默认策略。**

当前路由仍保留 V2.1 默认策略；V2.2 R1 仅通过显式 `?aiQuality=v22` 实验入口启用。

## 0.2 R1 已知的剩余问题

本轮只处理以下已被 R1 报告明确记录的问题：

### A. 抓诈唬校准仍存在一对与两对差异

R1 实际抓诈唬跟注 97 次：
- 一对：29 次，实际平均收益 -2.67 BB；报告区间 [-3.88, -1.74]。
- 两对：68 次，实际平均收益 +17.49 BB；报告区间 [+8.10, +28.71]。

在原 V2.2 会跟注的 639 个相同节点上：
- 原 V2.2 平均估值高估实际回报 10.94 BB。
- R1 平均估值低估实际回报 5.44 BB。
- 平均绝对误差减少 10.67 BB，95% CI [8.81, 12.58]。

R1 已显著减少过度乐观，但存在一定程度的过度保守风险。97 次实际跟注，尤其 29 次一对跟注，样本较少，不能直接据此强行放宽跟注范围。

### B. 河牌薄价值下注转过牌的机会值得复核

R1 报告中的事后分组：
- 下注改为过牌：2,517 个机会。
- 该子组贡献：-4.02 BB/100 个基线机会。
- 平均每个机会少获得约 0.89 BB，95% CI [-1.59, -0.15]。

该分组属于事后探索性分组，未做多重比较校正，不能直接据此得出“应该增加河牌下注”的结论。必须先使用独立开发样本重新预注册和验证。

### C. made 布尔值的语义可能混用

当前 `battle/postflop-policy.js` 中的 `made` 主要由口袋对子、底牌与公共牌同 rank、或 `hand.category >= 4` 得出。

这可能遗漏“公共牌已经形成对子/三条，而私人高踢脚改善了最佳五张牌”的情况。

例如：
- 公共牌：Q♠ Q♥ Q♦ 7♣ 2♦
- Hero：A♠ K♣

Hero 最佳五张牌是三条 Q，A/K 踢脚；它优于公共牌自身的三条 Q，7/2 踢脚。但 Hero 没有口袋对子，也没有底牌 rank 与公共牌匹配，且牌型 category=3。现有 `made` 可能为 false。

该例只是需要建立的边界测试。Codex 必须审计所有调用点和产品语义，不能直接把 `category >= 4` 改成 `category >= 3`。

## 0.3 本轮目标

1. 将“私牌成牌”“改善公共牌最佳五张牌”“摊牌价值”拆成明确字段。
2. 校准河牌抓诈唬范围，重点研究一对、两对、踢脚和公共牌结构。
3. 复核河牌薄价值下注的下注/过牌选择，避免过度保守或过度下注。
4. 增加预测概率的独立校准指标，区分模型误差与单次摊牌方差。
5. 保持 R1 可复现、可回退；R2 只在新的显式实验入口运行。
6. 完成 R2 候选的独立仿真、完整回归和 Android Release/真机验收。
7. 只有所有发布门槛通过，才提交“建议切换默认版本”的结论；本轮 Codex 不得自行替换默认策略。

## 0.4 非目标

本轮不做：
- 重新实现河牌价值下注系统。
- 大规模重写翻前策略。
- 增加新的机器人角色或难度档位。
- 训练神经网络或引入云端 AI。
- 将双人河牌 Solver 扩展成多人翻牌/转牌 Solver。
- 为了提高诈唬次数而降低所有跟注门槛。
- 为了提高河牌下注次数而无条件放宽价值下注门槛。
- 修改德州扑克规则、发牌、资金结算、边池或退款算法。
- 修改 Android 数据库 Schema，除非发现可复现的兼容缺陷且单独说明。

---

# 1. Phase 0：冻结基线与保护工作区

优先级：P0

## 1.1 必须保护的版本

| 版本 | 用途 | 保护要求 |
|---|---|---|
| V2.1 | 当前正式默认和长期对照 | 不得修改 |
| V2.2 原始候选 | 历史研究对照 | 保留历史报告与指纹 |
| V2.2 R1 | 本轮策略实验基线 | 冻结源码、配置、报告和种子 |
| V2.2 R2 | 本轮新候选 | 新增独立路由和报告 |

R1 相关文件和证据：
- `battle/postflop-policy.js`
- `battle/strategy-evaluator.js`
- `battle/response-model.js`
- `battle/value-release.js`
- `reports/ai-quality-v22-r1/hashes-after.json`
- `reports/ai-quality-v22-r1/release-gate.json`
- `reports/ai-quality-v22-r1/verified.json`
- `reports/ai-quality-v22-r1/final-acceptance.md`
- `reports/ai-quality-v22-r1/river-policy-analysis.md`
- `reports/ai-quality-v22-r1/turn-policy-analysis.md`

Codex 必须在开工前逐项核对当前文件哈希与 R1 冻结清单。若不一致：
1. 找出差异；
2. 判断是否是 R1 后的必要变更；
3. 记录当前实际基线；
4. 不得覆盖历史文件来伪造一致性。

## 1.2 Git 与文件保护

开始前执行并保存：
- `git status --short`
- `git diff --stat`
- `git log -1 --oneline`
- 关键文件 SHA-256
- 当前默认策略路由
- 当前实验路由
- 当前 APK/applicationId/versionCode/versionName（若可读取）

禁止：
- `git reset --hard`
- `git clean -fd`
- `git checkout -- .`
- `git stash`
- 未经审查的批量覆盖
- 无差别 `git add .`
- 删除历史 reports、R1 reference 或仿真 blocks
- 覆盖用户已有修改、用户数据、签名文件和已交付 APK

本轮报告统一写入：

`reports/ai-quality-v22-r2/`

Android 交付证据写入：

`reports/android-ai-v22-r2/`

---

# 2. Phase 1：Made Hand / Board Hand / Showdown Value 语义修复

优先级：P0

涉及：
- `battle/postflop-policy.js`
- `battle/strategy-evaluator.js`
- `battle/board-texture.js`
- `battle/review.js`
- `web/equity.js`
- 相关单元测试

## 2.1 先完成调用点审计

搜索所有以下字段及其派生判断：
- `made`
- `shared`
- `uniqueBest`
- `hand.category`
- `showdownValue`
- `bluffCatch`
- `canPressure)
- `pure-bluff`
- `thin-value`
- `value`

输出：
`reports/ai-quality-v22-r2/made-hand-callsite-audit.md`

每个调用点必须说明：
- 该字段当前表达的语义；
- 需要表达的正确语义；
- 对策略分类的影响；
- 对复盘和诊断的影响；
- 是否可能造成重复分类或漏分类。

## 2.2 目标数据结构

在不破坏现有外部接口的前提下，新增明确、可序列化的牌力语义字段。建议至少包括：

```js
{
  handCategory: 0,
  handRank: 0,
  privateMadeHand: false,
  improvesBoardHand: false,
  sharedBoard: false,
  boardBestRank: 0,
  heroBestRank: 0,
  privateContribution: {
    categoryImproved: false,
    kickerImproved: false,
    contributingCards: []
  },
  showdownValue: {
    equity: null,
    confidence: "unknown",
    source: "unknown"
  }
}
```

说明：
- `handCategory` / `handRank` 来自正式牌型评价器。
- `privateMadeHand` 表示私人底牌是否实际参与形成相应成牌，具体定义必须在审计报告中固定。
- `improvesBoardHand` 应通过比较 `score(heroHole, board)` 与 `score([], board)` 得到，而不是只比较 rank 是否匹配。
- `sharedBoard` 表示 Hero 的最佳五张牌与公共牌最佳五张牌完全等值。
- `privateContribution` 用于区分改善牌型类别与只改善踢脚。
- `showdownValue` 是相对对手范围的权益/摊牌价值，不得简化为“是否成牌”的布尔值。
- 没有可靠范围时，equity 应为 null 或明确标注 heuristic，不得伪装为精确结果。

## 2.3 牌力语义的关键区别

必须区分：
1. Hero 有一手成牌；
2. Hero 的底牌改善了公共牌的最佳五张牌；
3. Hero 的底牌只改善 kicker；
4. 公共牌本身已经形成最佳牌型；
5. Hero 与对手可能共享最佳五张牌；
6. Hero 有较高摊牌权益，但没有传统意义上的私牌成牌；
7. Hero 有成牌，但对手范围通常更强。

不得用一个 `made` 字段同时表达上述全部语义。

## 2.4 必须覆盖的牌面测试

新增或扩展：
`tests/battle-made-hand-semantics.test.cjs`

至少覆盖：

### 公共牌三条
- 公共牌 QQQ72，Hero AK：私人 kicker 改善。
- 公共牌 QQQ72，Hero 98：不改善公共牌最佳五张。
- 公共牌 QQQ72，Hero Qx：私人底牌参与形成更高牌型。

### 公共牌对子
- 公共牌 QQ742，Hero AK。
- 公共牌 QQ742，Hero A7。
- 公共牌 QQ742，Hero 22。
- 公共牌 QQ742，Hero Qx。

### 公共牌双对子
- 公共牌 QQ772，Hero A-K。
- 公共牌 QQ772，Hero A-2。
- 公共牌 QQ772，Hero Qx。
- 公共牌 QQ772，Hero 7x。

### 公共牌顺子/同花
- 公共牌顺子，私人高牌改善踢脚或不改善。
- 公共牌同花，Hero 持有关键同花牌。
- 公共牌同花，Hero 不持有同花。
- 公共牌五张牌本身构成最佳牌型。
- 双方完全共享牌型。

### 一般边界
- 一对、两对、三条、顺子、同花、葫芦、四条、同花顺。
- 同 rank 不同 suit。
- 牌面花色置换不改变结果。
- 输入中重复牌必须拒绝。
- 最佳五张牌并列时结果确定。

## 2.5 独立参考验证

独立参考计算必须直接枚举五张牌组合，不得复用被测函数自身的分类逻辑。

至少 20,000 组合法局面，并覆盖固定边界 fixture。

验收：
- Hero 最佳五张牌与公共牌最佳五张牌比较正确；
- 牌型 category 与 kicker 顺序正确；
- shared board 识别正确；
- 不会将公共牌三条加私人高 kicker 错误标记为空气牌；
- 不会将公共牌已经共享的牌型错误标记为独占价值；
- 不会将低摊牌价值的弱对子自动视为可价值下注；
- 现有 R1 河牌价值下注回归 fixture 不退化。

---

# 3. Phase 2：河牌抓诈唬模型精细化

优先级：P0

涉及：
- `battle/postflop-policy.js`
- `battle/strategy-evaluator.js`
- `battle/opponent-model.js`
- `battle/response-model.js`
- `battle/review.js`

建议新增：
- `battle/river-catch-model.js`（先审计现有结构，确有必要才新增）
- `tests/battle-river-catch-calibration.test.cjs`

## 3.1 目标

不是简单提高一对跟注率，而是使 Hero 在河牌面对下注时，更准确估计：
- 对手价值牌组合；
- 对手诈唬组合；
- 对手下注尺度；
- 对手行动线；
- 对手画像可信度；
- Hero 的阻断牌；
- 底池赔率；
- 跟注与弃牌的增量 EV。

## 3.2 必须拆分的对手信息

严禁把 aggression 直接等同于河牌 bluff frequency。

分别维护：
- overall aggression；
- river bet frequency；
- river raise frequency；
- river showdown bluff rate（仅使用已公开摊牌结果）；
- missed-draw showdown frequency；
- value-showdown frequency；
- fold-to-river-bet；
- river bet sizing distribution。

统计必须包含 numerator、denominator、样本量和置信度。

只在对手公开摊牌后，才可以将其亮出的牌用于事后统计；不能用未摊牌底牌或未来信息影响当时的策略决策。

## 3.3 一对与两对分层

必须分别评估：
- 顶对强踢脚；
- 顶对弱踢脚；
- 中对；
- 底对；
- overpair；
- 口袋对子；
- 两对；
- 三条及以上；
- 公共牌主导的牌型；
- shared board；
- 只改善 kicker 的牌。

对每一类，结合：
- board texture；
- Hero blocker；
- 对手价值范围；
- 对手错失听牌范围；
- 下注尺度；
- 行动线；
- 对手画像置信度。

不能只用 `hand.category <= 2` 作为完整抓诈唬范围。

## 3.4 跟注 EV

必须统一以当前决策时点为起点。

比较：
- Fold EV；
- Call EV；
- 适用时 Raise EV。

要求：
- 底池赔率正确；
- 追加跟注成本正确；
- 已投入筹码不得重复计入；
- 平分概率单独处理；
- 多人底池按各边池资格计算；
- 已全下玩家不再作为可行动响应者；
- 估值误差和采样误差分开报告。

无可靠读牌时采用平滑先验，不得将单次弃牌或单次摊牌推断为极端对手倾向。

## 3.5 预测概率校准

新增工具：
`tools/calibrate-river-response-v22-r2.cjs`

至少输出：
- Brier Score；
- Log Loss；
- Calibration Curve；
- 预测诈唬概率分箱；
- 预测价值牌概率分箱；
- 按下注尺度分组；
- 按手牌类别分组；
- 按对手角色分组；
- 按样本量分组；
- 预测 EV 与实际反事实回报误差。

必须使用训练/开发/确认隔离数据。

模型拟合只使用开发集。确认集只能评估，不能再调参。

## 3.6 一对跟注的专项门槛

R1 的 29 次一对跟注样本不足以单独支持参数调整。

必须：
1. 先运行固定局面探索，构建足够多的一对面对河牌下注节点。
2. 分层控制顶对/中对/底对、踢脚、下注尺度和对手范围。
3. 同时保留合理的价值牌与诈唬牌组合。
4. 比较 R1 与 R2 对相同公开节点的 Fold/Call 选择。
5. 通过真实引擎完成反事实跟注结算。
6. 报告样本数、模型偏差、绝对误差和 95% CI。
7. 不得只选择对 R2 有利的节点。

不能要求所有一对跟注都盈利；目标是改善 EV 预测与策略选择，而不是保证每次摊牌赢牌。

## 3.7 两对与公共牌成牌的专项门槛

R1 的 68 次两对跟注平均盈利，但仍需检查：
- 两对是否来自 Hero 私牌；
- 是否来自公共牌配对；
- 是否有更高两对组合；
- 对手是否可能有三条、顺子或同花；
- kicker 是否改变胜负；
- 是否共享最佳五张牌。

必须避免把所有两对归为同一强度。

---

# 4. Phase 3：河牌薄价值下注与下注转过牌复核

优先级：P1

涉及：
- `battle/postflop-policy.js`
- `battle/strategy-evaluator.js`
- `battle/response-model.js`
- `tools/river-attribution-v22.cjs`
- `tools/river-review-v22.cjs`

## 4.1 研究对象

R1 报告记录：
- 下注改为过牌：2,517 个机会；
- 贡献 -4.02 BB/100 个基线机会；
- 平均每个机会约 -0.89 BB；
- 95% CI [-1.59, -0.15]。

该组是事后分组，存在选择偏差和多重比较风险。

**不得直接把该结果当作“所有河牌都应该更多下注”的证据。**

## 4.2 首次分歧归因

新增或扩展：
`tools/river-first-divergence-v22-r2.cjs`

每个配对牌局记录：
- seed；
- hand id；
- baseline opportunity id；
- street；
- action index；
- seat；
- baseline action；
- candidate action；
- raiseTo；
- pot；
- effective stack；
- opponent count；
- strategyClass；
- selected EV；
- response probability；
- reason codes；
- final net chips。

必须区分：
- 首次动作由 bet 变 check；
- 下注尺度变小；
- 下注尺度变大；
- 前街动作变化导致河牌机会不存在；
- 对手路线变化；
- 进入全下或边池；
- 其他原因。

## 4.3 固定河牌起点反事实

从 V2.1/R1 已到达的同一个公开河牌状态开始：
- 固定玩家、公共牌、底池、筹码、行动历史和画像；
- 分别运行 R1 和 R2 的决策；
- 使用同一套合法引擎与后续发牌种子；
- 后续对手决策随机流采用配对设计；
- 记录每个下注尺度的真实结算。

不能把完整牌局路线差异全部归因于河牌决策本身。

## 4.4 薄价值候选判断

必须考虑：
- 更弱牌跟注概率；
- 更强牌跟注概率；
- 对手再加注概率；
- Hero check-back 的摊牌价值；
- 当前下注尺度；
- 多人底池；
- 位置；
- 下注后剩余 SPR。

每个候选尺度都必须独立计算 EV。

必须验证：
- 应下注而过牌的场景；
- 应过牌而下注的场景；
- 下注尺度过大的场景；
- 下注尺度过小的场景；
- 面对跟注站和紧弱玩家的差异。

不能只根据实际摊牌结果判断下注是否正确。

---

# 5. Phase 4：Solver 统计语义修正（不扩大 Solver 覆盖）

优先级：P1

涉及：
- `battle/strategy-evaluator.js`
- `battle/river-policy.js`
- `battle/store.js`
- `tools/measure-battle-worker.cjs`
- 对应测试

R1 报告明确：
- 普通仿真 Solver 命中 0 次；
- 普通河牌决策使用启发式；
- 受控正例 Solver 测试通过；
- Solver 必须严格匹配研究预设。

## 5.1 统计字段必须区分

当前统计不能把“没有请求 Solver”算作“Solver 未命中”或“启发式回退”。

改为清晰字段：
- `solverNotRequested`：该节点没有研究预设请求；
- `solverAttempted`：确实尝试匹配；
- `solverHit`：模型完全匹配并采用；
- `solverRejected`：尝试后因指纹、范围、下注树、质量或可达性不匹配而拒绝；
- `heuristicDefault`：正常使用启发式；
- `heuristicFallback`：Solver 或计算过程异常后安全回退。

每个字段都必须有明确触发条件。

## 5.2 保持 Solver 边界

本轮不增加 Solver 覆盖率目标，不为了让命中次数大于零而放宽匹配条件。

继续严格要求：
- 双人局面；
- 完整公共牌；
- 相同有效筹码；
- 无抽水；
- 兼容范围；
- 兼容下注树；
- 匹配模型指纹；
- 通过收敛质量；
- 当前状态可达。

不匹配就使用启发式，不能标记为 GTO。

---

# 6. Phase 5：R2 策略与版本路由隔离

优先级：P0

## 6.1 版本约定

- V2.1：正式默认，保持不变。
- V2.2 R1：现有实验入口 `?aiQuality=v22`，行为与 R1 冻结版本保持一致。
- V2.2 R2：新增独立实验入口，建议 `?aiQuality=v22r2`；如现有路由不支持该值，Codex 可设计兼容的独立 key，但必须在报告中明确。
- 无参数：继续使用 V2.1。
- 不允许 R2 覆盖 R1 的 `v22` 路由。

## 6.2 入口一致性

验证：
- 根目录首页；
- battle 页面；
- Node session；
- 浏览器主线程；
- Blob Worker；
- Android appassets。

同一个 quality key 在所有入口必须选择同一策略版本。

必须验证：
- 默认空参数 = V2.1；
- `stable` = 稳定回退；
- `v21` = V2.1；
- `v22` = R1；
- `v22r2` = R2 候选；
- 未知参数 = 安全回退到 V2.1，并记录可诊断原因。

## 6.3 确定性与信息隔离

同一公开 view/profile/seed/options 必须得到一致的 action、rngState 和 basis。

不得读取：
- 对手未公开底牌；
- 牌堆顺序；
- burn cards；
- 未来公共牌；
- 发牌 RNG；
- 未公开的研究真值。

统计、诊断、复盘和 UI 动画不得消耗发牌 RNG 或决策 RNG。

---

# 7. Phase 6：独立实验设计与 R2 验收

优先级：P0

## 7.1 三套数据域

必须分离：
- exploration；
- development；
- confirmation。

R1 已使用并封存：
- 诊断域 `0x1c73a109`；
- 开发域 `0x28b4f33d`；
- 正式确认域 `0x39d583e7`；
- 预留域 `0x0de6ba77`。

这些域以及所有已记录的前缀、派生发牌键和历史种子均不得重复使用。

Codex 必须扫描：
- R1 experiment-design；
- R1 hashes-after；
- 历史 V2/V2.1/V2.2 reports；
- 仿真 blocks 和 receipts；
- 所有已运行的种子域。

然后选择新的互斥域，写入 R2 experiment-design，并在正式确认前冻结。

## 7.2 实验阶段

### Exploration
用于找出抓诈唬和薄价值下注问题，不用于发布结论。

### Development
用于调参和比较候选。允许修改代码，但每次修改必须更新候选指纹。

### Confirmation
- 确认前冻结所有输入和哈希；
- 确认开始后不得调参；
- 确认集只能用于评估；
- 如果修改任何策略输入，必须重新生成独立确认域。

## 7.3 配对仿真规模

桌型/筹码深度：
- 6 人 × 18 BB；
- 6 人 × 40 BB；
- 6 人 × 100 BB；
- 6 人 × 160 BB；
- 9 人 × 18 BB；
- 9 人 × 40 BB；
- 9 人 × 100 BB；
- 9 人 × 160 BB。

至少：
- Smoke：每格 200 对；
- Standard：每格 20,000 对；
- Extended：每格 100,000 对，总计至少 800,000 对。

若目标子组样本不足，应另做固定节点实验，不能用整体 80 万对代替一对抓诈唬的充分样本。

必须支持断点续跑、区块哈希复核和重复运行一致性。

## 7.4 配对公平性

- R1 与 R2 使用相同开局和庄位。
- 相同发牌种子。
- 相同角色与能力配置。
- 相同对手群体配置。
- 分离 deal RNG、decision RNG 和 sampling RNG。
- 每个座位决策随机流独立。
- 分臂维护公开画像，禁止跨臂泄漏。
- 画像只根据已发生的公开动作更新。
- 同节点反事实单独报告，不与完整路线收益混为一谈。

## 7.5 必须报告的指标

### 整体
- BB/100；
- 配对收益差；
- 95% CI；
- 按桌型、筹码、位置、角色、能力分层。

### 河牌价值
- 首注机会；
- Value Bet EV；
- Thin Value EV；
- 下注改过牌机会；
- 过牌改下注机会；
- 各下注尺度；
- 更弱牌支付率；
- 更强牌支付率；
- 面对再加注比例。

### 河牌抓诈唬
- 一对/两对/三条及以上；
- 顶对强踢脚/弱踢脚；
- 下注尺度；
- 对手角色；
- 画像置信等级；
- Fold/Call/ Raise 次数；
- 预测 EV；
- 反事实实际回报；
- Brier Score；
- Log Loss；
- 校准曲线；
- 平均绝对误差和有符号偏差。

### 正确性和性能
- 非法动作；
- 边池错误；
- 退款错误；
- 筹码守恒错误；
- 隐藏信息泄漏；
- Worker fallback；
- Worker P50/P95/P99；
- 采样次数；
- 缓存命中；
- Solver 各状态计数。

## 7.6 发布门槛

R2 只有同时满足以下要求，才能标记 PASS：

### 正确性
- 全量旧测试通过；
- 新增测试通过；
- 0 非法动作；
- 0 边池、退款和筹码守恒错误；
- 0 隐藏信息泄漏；
- 0 未完成牌局；
- Node/主线程/Worker 策略路由一致；
- R1 冻结文件哈希未被修改。

### 整体策略
- R2 相对 R1 的整体配对 BB/100 点估计不得为负；
- 95% CI 下界不得低于 -0.25 BB/100；
- 不得出现新的显著负向主要分组；
- 不得通过提高全下频率获取收益；
- 不得以减少所有跟注来掩盖抓诈唬预测错误。

### 抓诈唬
- 一对与两对分别报告，不得只报合并结果；
- 预测概率必须在独立确认集上评估；
- 低样本分组标记不确定；
- 一对跟注的校准误差应相对 R1 有明确改善，且不能显著恶化整体收益；
- 不要求每次跟注盈利，不以单次摊牌结果作为决策正确性判断。

### 薄价值
- 对下注转过牌组进行预注册确认；
- 固定节点比较必须有足够样本；
- 不得只凭事后筛选的 2,517 个机会调参；
- 不得显著损害其他河牌价值下注分组。

若策略质量未通过：
- R2 标记 FAIL；
- 保留 R1 实验入口；
- 默认仍为 V2.1；
- 报告失败分组和原因。

若样本不足：
- 标记 CONDITIONAL PASS；
- 不得切换默认版本。

---

# 8. Phase 7：Android Release APK 与真机验证

优先级：P1；只有 R2 策略候选通过仿真门槛后才进行 R2 Release 构建。

报告目录：
`reports/android-ai-v22-r2/`

## 8.1 构建前审计

检查：
- 当前 Android applicationId；
- versionCode；
- versionName；
- 签名配置；
- Release 构建类型；
- appassets 资源清单；
- Worker 脚本加载顺序；
- CSP；
- APK 体积；
- 依赖是否离线可用。

不得覆盖当前正式 APK 或签名文件。

输出构建前清单和源文件哈希。

## 8.2 APK 构建

只有用户明确要求交付 R2 时，才将 R2 策略作为 APK 实验版本构建。

优先产出：
- Debug APK；
- Release APK；
- APK SHA-256；
- build log；
- version metadata；
- asset audit。

如果默认策略仍是 V2.1，R2 必须作为独立实验版本或测试构建，不得悄悄把默认切换到 R2。

## 8.3 真机验证

在用户指定的 Android 真机上验证；如果没有可用真机，明确报告未完成，不得将模拟器结果写成真机结果。

必须覆盖：
1. 全新安装；
2. 覆盖安装（仅在用户授权的测试设备上）；
3. 旧版用户存档保留；
4. 6 人桌；
5. 9 人桌；
6. 玩家 Check；
7. 玩家 Fold；
8. AI Check/Fold/Call/Raise/All-in；
9. 主池和边池；
10. 退款；
11. 摊牌；
12. 重新开局；
13. 连续对局；
14. 切后台再恢复；
15. 杀进程后恢复；
16. 离线启动；
17. Worker 初始化；
18. Worker 超时安全回退；
19. 低内存和长时间运行。

安装/覆盖现有正式应用前必须获得用户明确授权。未经授权，只生成 APK 并进行不影响现有用户数据的测试。

## 8.4 Android 性能

至少测量：
- 冷启动；
- 首次进入牌桌；
- Worker 初始化；
- 决策 P50/P95/P99；
- 连续 100 手耗时；
- 内存峰值；
- 后台恢复；
- 低内存下是否崩溃。

记录设备型号、Android 版本、WebView 版本、CPU 架构、测试温度/负载条件（可获取时）。

Edge 离线 Worker 测试不能替代 Android 真机性能测试。

---

# 9. 测试文件与回归命令

建议新增：
- `tests/battle-made-hand-semantics.test.cjs`
- `tests/battle-river-catch-calibration.test.cjs`
- `tests/battle-river-thin-value-v22-r2.test.cjs`
- `tests/battle-solver-telemetry.test.cjs`
- `tests/battle-v22-r2-routing.test.cjs`
- `tests/battle-v22-r2-determinism.test.cjs`

如果已有测试覆盖相同功能，扩展原文件，不重复创建测试框架。

必须运行：
```powershell
node --test tests/battle*.test.cjs
node --test tests/*.test.cjs
```

运行仿真和构建前，先检查对应脚本的 `--help` 或读取实际参数定义。不得假设脚本支持不存在的参数。

所有长任务必须保存：
- 完整命令；
- 退出码；
- 日志；
- 输入指纹；
- 运行时间；
- 输出文件哈希。

不得隐藏、跳过或删除失败测试。

---

# 10. 最终交付物

## 10.1 代码

只修改完成 R2 必须修改的文件。

可能涉及：
- `battle/postflop-policy.js`
- `battle/strategy-evaluator.js`
- `battle/board-texture.js`
- `battle/opponent-model.js`
- `battle/response-model.js)
- `battle/river-policy.js)
- `battle/value-release.js)
- Worker 脚本组装相关文件

如某个模块不需要修改，不要为了对齐清单而改动。

## 10.2 工具

新增或扩展：
- `tools/calibrate-river-response-v22-r2.cjs`
- `tools/river-first-divergence-v22-r2.cjs)
- 固定节点反事实重放工具；
- 统计校准工具；
- R2 release gate 工具。

## 10.3 报告

写入：
`reports/ai-quality-v22-r2/`

必须包括：
1. `README.md`
2. `status-before.txt`
3. `status-after.txt`
4. `hashes-before.json)
5. `hashes-after.json)
6. `made-hand-callsite-audit.md)
7. `made-hand-reference-results.json)
8. `river-catch-calibration.md)
9. `river-catch-calibration.json)
10. `river-thin-value-analysis.md)
11. `first-divergence.json)
12. `counterfactual-results.json)
13. `simulation-summary.json)
14. `simulation-summary.csv)
15. `performance.json)
16. `test-results.log)
17. `release-gate.json)
18. `final-acceptance.md)

## 10.4 Android 报告

写入：
`reports/android-ai-v22-r2/`

包括：
- build-before.json；
- build-after.json；
- APK SHA-256；
- asset audit；
- install log；
- device metadata；
- 6 人桌和 9 人桌测试；
- Check/Fold/结算截图；
- 连续对局性能；
- 后台恢复；
- 最终 Android acceptance。

如果没有真机或用户授权，必须明确标注未完成，不得伪造。

---

# 11. Codex 执行阶段顺序

必须严格执行：

### Phase 0：保护基线
冻结 R1、V2.1、历史报告和工作区。

### Phase 1：牌力语义审计
先梳理 `made` 的所有调用点，建立独立参考测试。通过后才允许修改策略语义。

### Phase 2：抓诈唬校准
先构建独立节点数据和概率校准工具，再进行小范围参数调整。

### Phase 3：薄价值首次分歧分析
重放固定河牌状态，确认下注转过牌的真实原因，不根据事后分组盲目增加下注。

### Phase 4：Solver 统计语义修正
区分未请求、尝试、命中、拒绝、正常启发式和异常回退。不扩大 Solver 覆盖。

### Phase 5：R2 版本隔离
新增独立实验路由，确保 R1、V2.1 和默认入口不受影响。

### Phase 6：开发仿真
使用 exploration/development 域调试和校准。

### Phase 7：冻结独立确认
冻结代码和参数，使用新的 confirmation 域完成正式配对仿真。

### Phase 8：完整回归
运行 Node、浏览器、Worker、Android appassets 测试。

### Phase 9：Android Release 与真机
策略验收通过后构建 R2 APK，并在授权的真机上测试。

### Phase 10：最终交付
给出 PASS / CONDITIONAL PASS / FAIL，明确是否建议进入发布讨论。不得自行替换正式默认策略。

---

# 12. 明确禁止事项

1. 不得把 V2.2 R1 的河牌价值下注退化当作尚未修复的问题重新开发。
2. 不得覆盖或修改 R1 冻结基线。
3. 不得改变 V2.1 正式默认策略。
4. 不得让 R2 覆盖现有 `?aiQuality=v22` 路由。
5. 不得把 29 次一对跟注当作足够样本，直接大幅放宽抓诈唬。
6. 不得把 aggression 直接等同于 bluff frequency。
7. 不得把一对、两对和公共牌成牌混为一个类别。
8. 不得简单将 `category >= 4` 改为 `category >= 3` 而不审计调用语义。
9. 不得根据事后 2,517 个机会直接提高所有河牌下注频率。
10. 不得把完整路线差异全部归因于河牌动作。
11. 不得在确认集上调参。
12. 不得重复使用 R1 或历史实验的随机种子域。
13. 不得将 Solver 未请求统计成 Solver 失败。
14. 不得将启发式结果称为 GTO。
15. 不得将模拟器验收写成真机验收。
16. 不得未经用户授权覆盖安装现有正式 Android 应用。
17. 不得删除历史测试、报告、仿真 blocks 或用户数据。
18. 不得使用无差别 `git add .`。
19. 不得在发布门槛失败时宣称 PASS。
20. 不得擅自切换正式默认策略。

---

# 13. 最终验收必须回答的问题

1. `made` 相关字段是否已经拆分为清晰语义？
2. 公共牌三条加私人高 kicker 是否被正确识别？
3. 公共牌对子、双对子、顺子、同花和共享牌面是否通过独立参考验证？
4. 一对和两对抓诈唬是否分别校准？
5. 是否区分对手进攻频率与真实摊牌诈唬频率？
6. Brier Score、Log Loss 和校准曲线是否在独立确认集上改善？
7. R1 的 2,517 个下注转过牌机会是否已通过无选择偏差的固定节点实验重新评估？
8. R2 是否保留了 R1 的河牌价值下注收益？
9. R2 相对 R1 的整体 BB/100 差值和 95% CI 是多少？
10. 哪些角色、位置、筹码深度和牌力类别改善或退化？
11. Solver 统计是否区分未请求、命中、拒绝和回退？
12. Worker P50/P95/P99 是否在预算内？
13. Node、主线程和 Worker 的 R2 决策是否一致？
14. Android Release APK 是否构建成功？
15. 是否完成真实 Android 设备测试？设备和系统版本是什么？
16. 用户存档是否保留？
17. 最终结果是 PASS、CONDITIONAL PASS 还是 FAIL？
18. 是否建议进入正式发布讨论？默认策略是否仍为 V2.1？

---

# 14. 最终原则

R1 已经通过独立实验，河牌价值下注的主要收益退化已经修复。本轮不得重复推翻已经验证的工作。

R2 的目标是把剩余的边界问题做精细：
- 正确区分私牌成牌、公共牌改善和真实摊牌价值；
- 让一对、两对抓诈唬依据对手范围而不是粗糙标签；
- 找到薄价值下注与过牌的合理边界；
- 让统计指标真实反映 Solver 使用情况；
- 将策略候选安全地交付到 Android。

**最终要求：保留 R1 的实证成果，只修复有证据支持的问题；每一项策略变化都必须通过独立样本、固定节点反事实和真实引擎完整牌局验证。**
