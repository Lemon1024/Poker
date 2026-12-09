# 德扑训练营：AI 真人化策略与牌桌动作反馈升级
## Codex 执行规格 v1.0

- 项目：`D:\Agent project\Poker`
- 基线：当前工作区（不是 Git HEAD）
- 目标：升级机器人策略，使其具备有依据的价值下注、偷盲、半诈唬、纯诈唬、连续施压和对手适应能力；同时补齐玩家与机器人动作的即时视觉反馈。
- 本规格只要求 Codex 在本地项目实施，不要求网页端操作。

---

## 0. 执行约束与项目保护

### 0.1 当前工作区保护（最高优先级）

当前工作区存在大量已修改和未跟踪文件，Git HEAD 仍为旧提交 `af13d60 Poker v10.0`，而实际源码、测试和交付文档已包含 v11.x/v11.2 之后的增量。

Codex 必须：

1. 开始前执行 `git status --short`、`git diff --stat`、`git diff -- battle/bots.js battle/motion.js battle/ui.js battle/table-view.js battle/style.css`，并保存本轮基线摘要。
2. 以当前工作区文件内容为唯一实现基线。不得 checkout、reset、clean、stash、rebase、切换分支或恢复旧版文件。
3. 不得删除、覆盖或重建无关文件；不得清理 `.work`、`dist`、`reports`、用户数据、Android 签名或构建缓存。
4. 不得整文件重写已有模块。采取小范围、可审查的增量修改。
5. 不得将旧计划或历史报告中的版本号当作当前源码版本。先核对实际代码和调用链。
6. 每个阶段完成后再次检查 Git diff，确保没有意外修改。
7. 未经用户明确要求，不执行 Android 正式发布、签名、安装或覆盖用户设备。

### 0.2 必须保留的既有能力

- `battle/engine.js` 的规则、合法动作、下注权、短码全下、边池、退款、奇数筹码和资金守恒。
- `battle/session.js` 的事务、版本锁、幂等、会话恢复和结算机制。
- AI 仅接收当前行动席的公开视图；不得读取其他玩家底牌、牌堆、burn cards、未来公共牌、发牌 RNG 或隐藏会话数据。
- 发牌随机流与 AI 决策随机流分离；分析、复盘和 UI 动画不能改变实际牌局随机序列。
- 现有 Worker 执行策略、采样预算、缓存上限和安全回退。不可因加入诈唬而让主线程承担高成本计算。
- 现有六种角色、六档能力、6 人/9 人桌、训练/挑战模式、翻前教学、河牌求解、复盘和已有 UI 设计。
- 现有下注组件：翻后 1/3 池、1/2 池、满池、滑块、整数输入、全下确认和合法金额约束。

---

## 1. 当前代码基线与问题定位

已检查的主要文件：

| 文件 | 当前职责 | 本轮方向 |
|---|---|---|
| `battle/bots.js` | 机器人候选、范围估算、EV、动作混合 | 拆分策略职责，保留统一调度与风控 |
| `battle/preflop-policy.js` | 翻前教学节点 | 增加基于位置与盲注行为的偷盲候选 |
| `battle/showdown-policy.js` | 封闭行动时的摊牌范围估算 | 保留，明确与主动诈唬决策的边界 |
| `battle/session.js` | 对局状态、机器人行动和持久化 | 增加跨手公开行为统计的最小持久化 |
| `battle/motion.js` | 已提交动作的动画序列 | 增加无筹码移动动作的反馈步骤 |
| `battle/table-view.js` | 桌面、座位、牌面、底池渲染 | 增加座位动作提示锚点与状态呈现 |
| `battle/ui.js` | 牌桌 UI 与事务提交 | 将动作事件传入反馈/动画层 |
| `battle/action-panel.js` | 玩家动作控件 | 保留现有操作和确认逻辑，不将 UI 点击等同于已提交动作 |
| `battle/style.css` | 牌桌视觉样式 | 增加提示气泡、弃牌状态、无障碍状态 |
| `battle/review.js` | 训练手复盘 | 记录并解释机器人动作类型和依据 |
| `tests/battle*.test.cjs` | 核心规则、AI、UI 回归 | 新增诈唬质量与动作反馈专项测试 |

当前已观察到的 AI 限制：

- `proposal()` 的现有 `goodBluff/bluff` 逻辑要求翻后、当前街无加注、对手不超过两人，并且实际触发仍依赖 draw；这不是完整纯诈唬。
- `decide()` 的候选筛选包含基于摊牌权益的门槛，弱牌诈唬容易被价值牌权益阈值排除。
- 弃牌概率使用统一的近似公式，没有足够细致地按玩家类型、街道、行动线、尺度和历史行为校准。
- 现有六种角色主要由 looseness/aggression 等参数调节，缺少真正跨手的对手画像。
- `strategy/` 已有受限双人河牌 DCFR 求解器和价值/诈唬/阻断模型，但它不是通用多人翻后求解器，不能不加条件直接用于所有对战节点。

当前动作反馈限制：

- `battle/action-panel.js` 中玩家选择 check 会提交 `{type:"check"}`，没有对应的筹码动画或动作提示步骤。
- fold 在 `battle/motion.js` 中只有从手牌锚点到 discard 的牌移动，缺少清晰的 FOLD/弃牌提示。
- `battle/table-view.js` 已有每个座位、底牌、弃牌区等锚点，适合增加座位局部提示。
- `battle/ui.js` 在事务成功后才调用 `BattleMotion.derive()` 和 `motion.play()`。新反馈必须继续遵循“提交成功后显示”，不得在点击瞬间假定成功。
- 目前牌桌状态可显示“已弃牌”，但缺少动作发生瞬间的可读反馈和动作历史一致性。

---

## 2. 总体目标与非目标

### 2.1 必须达成

A. AI：
1. 保留价值下注能力，不因增加诈唬而削弱强牌价值线。
2. 能在合理节点选择翻前偷盲、翻后半诈唬、河牌纯诈唬。
3. 能形成有条件的 Flop C-Bet、Turn Barrel、River Triple Barrel、Delayed C-Bet、Probe Bet、Check-Raise Bluff。
4. 能识别牌面结构、范围优势、坚果优势和阻断牌。
5. 能基于对手公开历史统计调整偷盲、诈唬、薄价值下注和防守。
6. 诈唬频率受位置、人数、底池、尺度、有效筹码、行动线和对手画像影响。
7. 六种性格和六档能力形成不同且可解释的策略差异。

B. 动作反馈：
1. 玩家和机器人每次已提交动作都显示动作类型和行动者。
2. Check 显示明确的“过牌 / CHECK”提示，不要求筹码移动。
3. Fold 显示明确的“弃牌 / FOLD”提示，同时表现底牌被弃置、座位进入弃牌状态。
4. Call、Bet、Raise、All-in、Blind、Refund、Collect、Showdown、Award 反馈风格统一。
5. 反馈与真实提交后的 history 对齐，不能重复、漏播、错位或显示未提交动作。
6. 桌面空间有限时提示不能遮挡公共牌、底池、玩家底牌和主要操作区。
7. 快进、减少动态效果、页面隐藏、切换会话和旧动作取消时不残留提示。

### 2.2 非目标

- 本轮不训练神经网络，不引入在线服务或云端 LLM 决策。
- 不宣称启发式策略等于 GTO。
- 不将双人河牌模型扩展解释成多人翻牌/转牌 solver。
- 不为了“像真人”而增加无依据随机下注、随机全下或无约束 3-bet/4-bet。
- 不在挑战模式向玩家泄露机器人隐藏策略诊断、角色内部参数或未公开底牌。
- 不改造资金规则、发牌算法、牌型评价器或对局结算模型。

---

## 3. AI 策略架构

### 3.1 建议模块

新增模块优先采用纯函数、无 DOM、无存储副作用的 CommonJS/浏览器双环境写法，与现有模块一致：

| 新文件 | 职责 |
|---|---|
| `battle/board-texture.js` | 公共牌结构、听牌完成、配对牌面、同花/顺子动态、范围/坚果优势特征 |
| `battle/bluff-policy.js` | 纯诈唬、半诈唬、持续下注与诈唬组合筛选 |
| `battle/opponent-model.js` | 公开行动统计、平滑频率、对手类型推断和响应倾向 |
| `battle/strategy-evaluator.js`（可选） | 统一动作 EV、下注尺度和响应分支计算；只有确有必要才拆分，避免过度抽象 |

`battle/bots.js` 保留统一入口 `decide(view, profile, rngState, options)`，负责：
1. 构建当前 spot context；
2. 生成合法候选；
3. 估算对手响应；
4. 评估动作 EV；
5. 按角色/能力选择混合策略；
6. 做最终合法性校验；
7. 返回现有兼容的 `{action,rngState,basis,diagnostic}` 结构。

不得让新模块直接调用引擎执行动作。不得修改 session 的行动权和事务流程。

### 3.2 Spot Context

新增统一上下文，至少包含：

- street、tableSize、actingSeat、position、effectiveStackBB、SPR；
- pot、eligiblePot、callCost、potOdds、currentBet、legal actions；
- 当前街行动线、此前各街 aggressor、是否为翻前加注者、是否为最后进攻者；
- 仍在底池的对手数、仍可行动对手数、锁定筹码/全下玩家；
- 自己当前手牌类别、相对牌力、摊牌权益估计、听牌 outs/潜力；
- board texture：高牌结构、配对、同花张数、顺子连通性、湿润度、转牌/河牌变化；
- 自己与对手范围优势/坚果优势的启发式估计；
- blocker 特征：阻断强跟注组合、阻断对手弃牌组合，二者必须分开；
- 对手画像的样本量、估计值和置信等级；
- 本节点模型是否受支持、数据来源、估计误差和预算。

禁止把未知信息当作已知事实。没有可靠范围数据的字段要标记为启发式或 unknown。

### 3.3 候选动作生成

候选至少包含：

- check / fold / call；
- 合法的 value bet / value raise；
- semi-bluff bet / raise；
- pure bluff bet / raise；
- steal/open raise；
- continuation bet / delayed c-bet / probe；
- 合法的 check-raise；
- 有明确正当依据的 all-in。

候选生成与候选评估分离。不得让“当前手牌 equity 低”直接删除所有诈唬候选；也不得让角色 aggression 复活已经被规则、风险或模型质量拒绝的候选。

### 3.4 价值下注

价值候选必须判断：
- 有多少更弱的手牌会跟注；
- 有多少更强的手牌会弃牌（这属于保护/拒绝权益，不等同价值来源）；
- 下注是否会被更强范围加注；
- 是否存在更优 check/call 或 check-back；
- 多人底池时各对手范围及边池可争资格。

不能简单以 `strength >= threshold` 作为价值下注唯一条件。薄价值下注需纳入角色和对手画像。

### 3.5 半诈唬

至少识别：
- 同花听牌、两头顺听牌、卡顺；
- 组合听牌；
- 后门同花/顺子潜力；
- 有高牌或阻断牌价值的听牌组合。

评估：
- 当前摊牌权益；
- 被跟注后的 equity realization；
- fold equity；
- 被加注后的应对；
- 有效筹码、SPR 和后续街可继续施压能力。

听牌 outs 必须去重，考虑脏 outs、重复牌、公共牌配对和多人对手。不能将简单 draw 分数当作精确 equity。

### 3.6 纯诈唬

纯诈唬定义：当前手牌在此节点主要依赖对手弃牌获利，摊牌价值较低。纯诈唬不是“弱牌随机下注”。

必须评估：

1. **目标对手**：人数、位置、行动线、可弃牌范围、画像置信度。
2. **牌面逻辑**：牌面是否更有利于进攻者范围；转牌/河牌是否为有利 scare card。
3. **故事一致性**：此前行动线是否能代表当前声称的强牌范围。
4. **阻断牌**：
   - 阻断对手强跟注/加注组合，可能有利；
   - 阻断对手错失听牌、空气牌等弃牌组合，可能不利；
   - 必须同时分析两类阻断，不能只看“持有 A/K”。
5. **下注尺度**：对每个可用尺度估计 fold/call/raise 分支。
6. **多街计划**：当前下注后哪些转牌/河牌继续开火，哪些牌停止。
7. **反向风险**：对手跟注范围强度、被加注成本、剩余筹码和被剥削风险。

简化单挑单街基准公式：
`EV(bluff)=F*P+(1-F)*(E*(P+2B)-B)`
其中 P 为下注前底池，B 为本次下注，F 为对手弃牌概率，E 为被跟注后的条件权益。实际实现必须使用本项目的可争池、边池、退款和实际投入口径，不能将简化式直接套用到所有多人/全下节点。

纯诈唬候选的权益门槛必须与价值下注门槛分离。不得再用统一 `minShare` 把弱牌诈唬一概挡掉。保留风险上限和正 EV/模型置信约束。

### 3.7 偷盲

偷盲是翻前开池/加注候选，不等于任意后位弱牌开池。

考虑：
- BTN、CO、SB 等位置；
- 前面是否全部弃牌；
- SB/BB 的筹码、是否全下；
- 对手 Fold to Steal、3-bet、defend/call 统计；
- 盲注玩家数量及其画像；
- 有效筹码、场次结构和现有翻前教学范围。

先以现有六人/九人翻前教学范围为基线。只有在偏离教学节点或对手画像有充分样本时，才进行有限、可解释的动态偏移。不能将教学范围中标记为 avoid 的手牌因随机数直接升级为 raise。

### 3.8 连续进攻与停止条件

实现行动线状态，不允许仅按“上一街下注过”无脑 barrel。

- Flop C-Bet：结合翻前 aggressor、牌面优势、人数、对手范围。
- Turn Barrel：转牌是否改变双方范围和坚果优势。
- River Triple Barrel：河牌是否完成/错失听牌、是否适合代表强牌、是否有可用 blocker。
- Delayed C-Bet：此前双方过牌后评估下注机会。
- Probe Bet：对手此前有机会下注却选择过牌后，判断其范围是否受限。
- Check-Raise Bluff：只在合法且有合适范围、牌面、阻断和对手下注范围依据时生成。

明确停止条件：
- 多人底池且没有足够 fold equity；
- 对手画像显示明显跟注站倾向；
- 转牌/河牌明显改善对手范围；
- 对手已展示强烈进攻线；
- 下注尺度导致风险过高；
- 关键 blocker 实际阻断了大量弃牌组合；
- 预算不足、模型不支持或不确定性过高。

### 3.9 对手画像与跨手统计

新增 `battle/opponent-model.js`，只使用公开动作和结果。

建议统计：
- VPIP、PFR、3Bet；
- Fold to Steal；
- Fold to Flop C-Bet、Turn Barrel、River Bet；
- WTSD；
- Check-Raise；
- Bet/Raise Aggression；
- showdown 结果只在对手主动公开摊牌时使用。

实现要求：
1. 每项统计保存 numerator、denominator、lastUpdated/hand count，不只保存裸百分比。
2. 使用 Beta-Binomial 或等价先验平滑，输出 posterior mean 和样本置信等级。
3. 样本不足时回退到角色先验，不允许 1 次弃牌就判定为 nit。
4. 统计按对手稳定 seat/profile/session identity 绑定；不能把每手随机座位误认为同一真人。
5. 现有机器人 profile 在同一 session 跨手稳定，优先按稳定 bot identity 聚合。
6. 真人玩家目前只有一个固定座位，跨手统计可以绑定 hero seat 对面的 bot identity；未来多真人时再扩展 identity。
7. 挑战模式不向 UI 暴露隐藏画像细节；训练模式可在复盘中用简洁说明解释。
8. 统计数据必须有 schema version、上限和损坏回退；不能破坏旧存档。
9. 不在决策时访问其他玩家私有 hole cards。摊牌后公开的牌可用于结果统计，但不能回溯影响当时决策。
10. 如果现有存储结构不适合，优先增加可选字段并做向后兼容，不做破坏性数据库迁移。

角色基线：
- standard：相对平衡，按 spot 混合；
- tag：范围较紧、选择性主动；
- lag：范围较宽、位置性施压更积极；
- careful：降低高风险纯诈唬和薄价值；
- caller：减少诈唬、增加对跟注站的价值下注；
- maniac：提高主动频率，但保留负 EV/风险过滤，不允许任意乱推。

能力与性格分离：
- 角色决定倾向；
- ability 决定范围估算、牌面判断、对手适应和策略选择质量；
- 低能力可以出现可控误判，但不能违反规则、读到隐藏信息或产生非法动作。

### 3.10 EV、混合频率与随机流

- 所有候选比较 check/fold/call/bet/raise 的期望价值，统一使用本项目 chip/pot layer 口径。
- 对手响应应区分 fold/call/raise，并考虑多人相关性；不得简单把所有对手视为完全独立同分布。
- 不得将 `fold equity` 固定在单一通用上限并对所有节点复用。
- 对手画像数据少时降低针对性权重，逐渐从角色先验过渡到观察后验。
- 混合策略频率必须可解释、可重复、受合法候选约束。相同 view/profile/seed/options 必须返回完全相同结果。
- 决策 RNG 继续使用独立 `rngState`；每次决策推进规则保持明确，不可让诊断、复盘、抽样或动画消耗该 RNG。
- 预算不足时返回安全合法动作，并在诊断中注明原因；不允许超时或随机回退导致不确定结果。
- 保留现有候选风险过滤，角色 aggression 不能复活 rejected candidate。

### 3.11 河牌 solver 接入规则

- 仅在 `battle/river.js` / `strategy/local-model.js` 明确支持的双人、五张公共牌、相同有效筹码、无抽水、受限下注树条件下尝试复用 solver。
- 先验证 board、range、stack、pot、betting tree、model fingerprint、质量阈值和可达性。
- 模型未命中、超预算、范围为空或质量未达标时，回退现有启发式策略。
- 不允许把模型外节点插值成“GTO 频率”。
- 不允许在普通 6/9 人桌每次行动同步运行完整 DCFR。
- 优先复用预计算/缓存结果，Worker 内调用，严格限制内存和时间。

---

## 4. 动作反馈与动画系统规格

### 4.1 统一动作反馈模型

新增一个动作反馈映射（可放在 `battle/motion.js`，或单独新增 `battle/action-feedback.js`，由 Codex 根据现有结构决定）：

每条反馈至少包含：
- `handId`
- `handVersion`
- `actionIndex` 或可唯一识别的 history index
- `seat`
- `actionType`
- `label`
- `street`
- `amount`（可选）
- `target`（raiseTo，可选）
- `isHero`
- `source`（hero/bot/blind/settlement）

映射文案建议：

| 动作 | 主文案 | 辅助文案 |
|---|---|---|
| fold | 弃牌 · FOLD | 已放弃本手底池 |
| check | 过牌 · CHECK | 无需追加筹码 |
| call | 跟注 · CALL | 跟注 N |
| bet | 下注 · BET | 投入 N |
| raise | 加注 · RAISE | 加到 N / 本次追加 N |
| all-in call | 全下跟注 · ALL-IN CALL | 投入 N |
| all-in raise | 全下 · ALL-IN | 本街累计 N |
| sb | 小盲 · SB | 投入 N |
| bb | 大盲 · BB | 投入 N |

中文为主要可读信息，英文术语仅作小号辅助，不要只有英文。

### 4.2 Check 反馈（重点）

玩家或机器人选择 check 并且引擎已成功提交后：
1. 在行动者座位附近显示短暂的动作气泡：主文案“过牌”，辅助标签“CHECK”。
2. 气泡要明确对应具体座位，不能只在页面顶部显示模糊文字。
3. 不产生虚假的筹码移动；可使用轻微淡入/上浮/淡出动画。
4. 当连续多个玩家 check 时，每个动作按 history 顺序展示，不能覆盖得看不清；可采用座位气泡短暂显示并在动画步骤间隔内保留。
5. 最后一位 check 后如果进入下一街，先呈现该次 check，再收集本街下注和发出 flop/turn/river。
6. 无动画偏好、快速模式或后台页面时，仍应保证最终状态和行动记录正确；允许跳过装饰动画，但不得丢失可访问状态。

### 4.3 Fold 反馈（重点）

Fold 提交成功后：
1. 牌从座位底牌锚点移向弃牌区，保留现有牌移动。
2. 同步在该座位显示“弃牌 / FOLD”提示。
3. 座位头像/信息区域进入明显但克制的 folded 状态：降低饱和度/透明度，状态文字“已弃牌”。
4. 牌离开后不再显示两张背面牌；现有 `folded` 状态继续控制显示。
5. 不得把 fold 渲染成玩家输掉筹码或直接扣除未投入筹码；fold 不移动筹码。
6. 如果 fold 导致其他玩家立即获池，应先给弃牌反馈，再显示其余动作/结算，顺序与 engine history 一致。
7. 不得把弃牌玩家误标为输家；该玩家只是放弃本手继续争池。

### 4.4 其他动作反馈

- Call：筹码从 stack 到 bet，提示“跟注 N”。
- Bet/Raise：保留筹码移动，同时显示下注/加注及累计目标；不得混淆“本次追加额”和“本街累计额”。
- All-in：使用比普通 raise 更醒目的状态，但不覆盖数额事实；全下跟注与全下加注文案必须区分。
- Blind：开局盲注以 SB/BB 小提示或筹码动画表示，不要显示为玩家主动下注。
- Refund：明确“未跟注筹码退回”，不要显示成赢池。
- Collect：本街筹码归入底池。
- Showdown/Award：保留现有摊牌、主池/边池派奖逻辑，反馈不可篡改金额。

### 4.5 提示位置与视觉设计

优先使用 `battle/table-view.js` 已有 seat anchor，给每个 seat 增加独立的 feedback anchor/element。

设计原则：
- 桌面局部提示，靠近行动者，但不遮挡头像、底牌、下注筹码和公共牌。
- 6 人和 9 人桌都要检查位置；9 人桌空间更紧，允许气泡宽度更窄、文字换行或短文案。
- 玩家本人座位的提示应清晰且不会被底部操作 dock 遮挡。
- 气泡不使用大面积遮罩，不改变当前赌桌整体设计。
- 动作类型用一致的中性色/语义色区分：check 中性、fold 低饱和、call/raise 清晰、all-in 强提示；不能只靠颜色传递含义。
- 字体大小至少可读，支持窄屏 320px、390px、平板和桌面。
- CSS 动画需支持 `prefers-reduced-motion`。
- 动作提示不得捕获鼠标/触摸事件，`pointer-events:none`。
- 需提供合理的 z-index，避免被 felt、seat layer、dialog 或 footer 错误覆盖。

### 4.6 动作顺序与提交正确性

这是动作反馈实现的核心约束：

- 只有 `db.execute()` 成功、状态版本推进且 history 新增动作后，才能产生反馈。
- 不得在按钮点击事件中直接显示“已过牌/已弃牌”后再等待提交。
- 优先从 `BattleMotion.derive({before,after,...})` 产生动作步骤，步骤以引擎新增的 history entry 为依据。
- Check 必须增加一个无 transfer 的 motion step，例如 `check`，并加入 duration map。
- Fold 保留现有 `fold` transfer，同时增加 action metadata。
- 每个 step 建议携带 `action` 元数据，包含 seat/type/label/amount/raiseTo/historyIndex。
- `onChange(active,frame,action)` 可扩展为第三个参数，或将 action 放入 frame/step，但必须检查所有调用者和测试，不得破坏旧接口。
- 不要只比较最后一条 history；当一次引擎动作同时触发街道推进/结算时，需从 `previous.history.length` 到 `hand.history.length` 的新增记录中正确找出行动动作。注意自动推进街道不会生成新的 check/fold history。
- 同一事务最多为同一 history action 播放一次提示。使用 handId + history index/version 做去重。
- Worker 结果过期、STALE、事务失败、页面隐藏、切换手牌、快速模式、跳过动画时，不得播出过期动作。
- 如果 motion 被取消，必须清除浮层、timer、临时 class 和 ARIA 状态。
- 对话框/弹窗打开时，不得让牌桌动作反馈抢焦点。

### 4.7 无障碍与文字反馈

- 动作事件使用独立的 `aria-live="polite"` 区域，避免每帧重复播报。
- 只在动作真正提交后更新一次，如“青竹，过牌”“你，弃牌”。
- 动作气泡自身可设 `aria-hidden=true`，由 live region 负责读屏，避免重复朗读。
- 不能只靠颜色或动画传递 check/fold 状态。
- 最终座位状态仍保留“已弃牌”，动作历史仍保留“弃牌”。

---

## 5. AI 复盘与可解释性

训练模式复盘增加 AI 行动依据分类：
- 价值下注；
- 薄价值下注；
- 半诈唬；
- 纯诈唬；
- 偷盲；
- 持续下注；
- 延迟持续下注；
- Probe；
- Check-Raise；
- 防守跟注；
- 过牌控制底池；
- 确定分池收益；
- 范围加权摊牌估算；
- 安全回退/预算不足。

每次 bot decision 的 `basis` 必须是轻量、可序列化、无隐藏底牌的摘要。建议字段：
- `type`、`version`、`strategyClass`、`reasonCodes`；
- `street`、`position`、`boardTexture` 的有限摘要；
- `foldEquityEstimate`、`callEquityEstimate`、`selectedSize`（只有确实估算时记录）；
- `opponentReadConfidence`；
- `modelSource`（solver/heuristic/fallback）；
- `uncertainty` / `budgetFallback`。

不得保存其他玩家隐藏底牌、未来牌或可逆推出隐藏牌的内部采样信息。Challenge 模式不显示内部 basis；训练复盘可显示简化中文解释，且只能使用当时公开信息。

---

## 6. 测试与验收

### 6.1 AI 单元测试

新增建议文件：
- `tests/battle-board-texture.test.cjs`
- `tests/battle-bluff-policy.test.cjs`
- `tests/battle-opponent-model.test.cjs`
- `tests/battle-ai-bluff-quality.test.cjs`

必须覆盖：

1. 纯诈唬与半诈唬分离：空气牌没有听牌时，在适合的 HU 河牌节点仍可能生成纯诈唬；听牌在合理节点可生成半诈唬。
2. 负面节点拒绝：多人底池、跟注站、对手强烈加注线、极差牌面、负 EV 或超预算时，不应强行诈唬。
3. 阻断牌：同时构造“阻断强跟注牌”和“阻断弃牌组合”的测试，证明 blocker 评估方向不同。
4. 连续下注：有利 scare card 可继续；不利 river card 能停止；不得机械三枪。
5. 偷盲：BTN/CO 对紧弱盲注增加合理开池；对跟注站或高 3-bet 盲注降低不合适偷盲。
6. 角色差异：caller 纯诈唬低于 lag/maniac；careful 风险更低；standard/tag 仍能有选择地诈唬。
7. 能力差异：高能力的选择质量/对手适应优于低能力，但不是简单让高能力诈唬更多。
8. 对手画像平滑：1 次弃牌不能直接变成 100% fold-to-cbet；样本增加后 posterior 才逐步调整。
9. 多人/边池：各 pot eligible seats 正确；短码玩家不能影响无权争夺的 side pot。
10. 预算：范围估算失败、缓存满、样本不足时安全回退，不产生非法动作。
11. RNG：同 seed 完全可复现；复盘、动画、统计查询不改变后续 deal 或 bot RNG。
12. 隐藏信息隔离：调换对手 hole/deck/burns/未来牌不改变同一公开 view 的决策。
13. 现有价值线：AA/KK/强成牌价值加注、确定分池和强牌面对压力的测试继续通过。
14. 不得只用某个固定诈唬百分比作为通过条件；应使用固定 spot 行为、EV 结果和反事实对照。

### 6.2 AI 校准/仿真

扩展现有 `tools/calibrate_battle.cjs` 或新建专用脚本，保留旧报告，不覆盖历史证据。

至少分层：
- 6 人、9 人；
- 六档能力；
- 六种角色；
- 18/40/100/160 BB 或当前实际支持的深度；
- HU、3-way、multiway；
- preflop/flop/turn/river；
- 面对不同 Fold-to-Steal、Fold-to-CBet、WTSD 类型的对手。

输出：
- bluff attempt / opportunity；
- bluff success rate；
- bluff EV 与置信区间；
- semi-bluff EV；
- steal attempt/success/EV；
- C-Bet/Barrel 频率；
- value bet frequency；
- 对手画像样本量与后验；
- 非法动作、fallback、预算回退；
- 决策耗时 p50/p95/p99；
- 不同角色和能力间的策略差异。

不能把诈唬成功率越高视为越好。需要同时检查 EV、被跟注时损失、对手适应和价值线是否受损。

### 6.3 动作反馈单元测试

扩展 `tests/battle-presentation.test.cjs`：
- check action 产生无筹码 transfer 的反馈步骤；
- fold action 同时包含牌移动和 fold action metadata；
- call/bet/raise/all-in 文案、金额和目标金额正确；
- SB/BB 不误判为普通主动下注；
- 动作 history index 与 seat 对齐；
- 最后一位 check 导致发牌时顺序正确；
- fold 导致 hand 结束时先显示 fold，再进入结算；
- 取消动画后无残留层/状态；
- 相同 action 不重复显示。

扩展 `tests/battle-action-browser.cjs` 或新增 `tests/battle-feedback-browser.cjs`：
- 真实浏览器点击 check/fold 后，等待事务成功并断言动作提示；
- check 不产生筹码移动，但提示可见；
- fold 提示可见、底牌进入 discard、座位显示已弃牌；
- bot check/fold 也有相同反馈；
- 6 人/9 人桌、320/390/768/1366 宽度截图；
- 连续 check 不覆盖或漏掉动作；
- 快进、减少动态效果、页面隐藏/恢复时无残留；
- 快速连点、重复事件和过期事务不会重复提示；
- 检查 console/pageerror 和外部网络请求仍为 0。

### 6.4 回归命令

至少执行：

```powershell
node --test tests/battle*.test.cjs
node --test tests/*.test.cjs
```

如新增浏览器脚本，按项目现有 `POKER_ENTRY`、`POKER_REPORT_DIR`、`POKER_BROWSER` 环境变量约定运行。所有失败必须修复或明确列为阻塞项，不能隐藏、跳过或删除旧断言。

### 6.5 验收门槛

- 所有现有核心测试通过。
- 新增 AI、反馈测试全部通过。
- 非法动作 = 0。
- 隐藏信息泄漏 = 0。
- check/fold 提示漏播、错位、重复 = 0。
- 诈唬候选不会绕过负 EV、合法动作和风险过滤。
- 价值下注基准不出现明显退化；需用相同 seeds/fixtures 做前后对照。
- 角色、能力、人数、位置和街道分层结果可解释。
- 桌面和 Android WebView 所用代码保持一致；不得引入在线依赖。
- 性能不超过当前 Worker 的明确预算；如果增加 p95/p99，必须给出测量、原因和缓解。
- 报告清楚区分 solver-derived、heuristic、opponent-adjusted 和 fallback，不得把启发式标注为 GTO。

---

## 7. 推荐实施阶段

### Phase 0：基线与保护
- 记录 Git 状态、关键文件摘要、现有测试基线。
- 确认 worker bundle/脚本加载顺序，新增模块能在 Node 和 file:// 浏览器环境加载。
- 不修改业务逻辑。

### Phase 1：动作反馈修复（先交付）
- 扩展 motion step/action metadata。
- 为 check 增加无 transfer 动画步骤。
- 为 fold 增加座位气泡与状态提示，保留牌移动。
- table-view 增加每座反馈锚点。
- ui.js 仅在事务成功后触发。
- 增加浏览器和单元测试。
- 通过后再进入 AI 阶段。

### Phase 2：牌面与策略上下文
- 实现 board-texture 和统一 spot context。
- 补充确定性 fixture 测试。
- 保留现有 bots 决策行为，先只接入诊断。

### Phase 3：诈唬与偷盲候选
- 实现 semi-bluff、pure-bluff、steal、barrel 候选生成。
- 将价值候选和诈唬候选门槛分离。
- 使用现有 pot-layer、范围抽样和风险控制。
- 先在 HU/低人数受限节点校准，再扩展多人。

### Phase 4：对手画像
- 加入统计、平滑、置信等级和跨手存储。
- 向策略 evaluator 提供对手响应倾向。
- 加入低样本回退和旧存档兼容测试。

### Phase 5：solver 受限接入
- 只在精确支持的河牌模型中接入。
- 校验模型指纹、质量、范围、下注树和预算。
- 其余节点继续使用启发式。

### Phase 6：仿真、校准、交付
- 跑完整 Node 测试、浏览器测试、策略校准。
- 比较基线与新版动作分布和 EV。
- 生成报告、文件清单和截图。
- 不自行发布正式 APK；先向用户汇报结果和未解决问题。

---

## 8. Codex 最终交付物

完成后必须输出：

1. 修改文件清单（新增/修改分开）；
2. AI 新架构图和关键调用链；
3. 价值下注、偷盲、半诈唬、纯诈唬和连续下注的决策说明；
4. 对手画像字段、先验、平滑方法、存储兼容说明；
5. check/fold 以及其他动作反馈的截图（6 人/9 人、桌面/手机）；
6. 新增与既有测试结果；
7. 校准报告：诈唬 EV、成功率、价值线保留情况、角色/能力分层；
8. 性能报告：Worker p50/p95/p99、预算回退、缓存命中；
9. 已知限制，尤其是启发式与 solver 数据边界；
10. Git diff 审查摘要，确认没有覆盖用户已有工作。

**完成标准：AI 不再只是按牌力被动行动，而是会在合适局面有逻辑地进攻、诈唬、偷盲和停止；同时每次 check/fold 等动作都能在提交成功后得到清楚、准确、无重复的牌桌反馈。**
