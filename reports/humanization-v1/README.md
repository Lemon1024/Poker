# 德扑训练营 · 动作反馈与 AI 策略验收

2026-12-09，依据 [v1.0 规格](../../docs/AI_HUMANIZATION_AND_ACTION_FEEDBACK_CODEX_SPEC_V1.0.md)。先做 Phase 0 保护，再按 Phase 1 至 6 实施。所有对照以本轮开工时 D 盘工作区为准。

## 验收结论

- 原有 202 项 Node 测试通过。最终对战 99/99，全量 219/219，无失败、取消或跳过。[基线](node-before.log) · [对战测试](node-battle.log) · [完整回归](node-all.log)
- Edge 离线反馈专项覆盖 8 组桌型和宽度，逐条对照 72 条已提交主动行动的 history index、seat、type，未见重复、漏播或错位。包含快速双击、故意提交旧版本、取消、快进、减少动态效果和隐藏恢复。另有第二手追加动作截图。控制台错误、页面异常及外部请求均为 0。[专项结果](feedback.json)
- 10,368 个配对局面中，当前策略非法动作、fallback、预算回退均为 0。强牌基准 2,592/2,592 保留加注。所有场景平均净收益由 7.300 降至 7.068 BB，主要差异在翻牌组合听牌。当前结果不能证明整体胜率提升。
- 真实 Blob Worker 使用 Edge 的 Android appassets 路由离线测试，943 个同输入样本的中位数 0.60 ms，p95 1.20 ms，p99 1.70 ms。未安装、签名或发布 APK，未测试真机。
- 专项验证包括换掉其他玩家底牌、burn 和未来公共牌后重算，决策及 RNG 保持一致。挑战模式没有向 UI 投影画像或 bot basis。以上是测试覆盖内的结论。

## 反馈与截图

`db.execute` 成功后，`ui.send` 把前后视图传给 `BattleMotion.derive`。校验会话、手牌及版本，按新增 history 生成步骤。座位条暂时显示动作，操作区上方显示行动者和金额，另有独立 polite 播报。过牌不产生 transfer，最后一次过牌排在归池、发公共牌之前。弃牌仅移动牌到 discard，随后清空牌位并显示已弃牌，退款与派奖分开。下表中每组均有玩家与机器人两类截图。

|桌型和宽度|玩家过牌|玩家弃牌|机器人过牌|机器人弃牌|跟注|
|---|---|---|---|---|---|
|6 人 · 320px|[查看](6-320-check.png)|[查看](6-320-fold.png)|[查看](6-320-bot-check.png)|[查看](6-320-bot-fold.png)|[查看](6-320-call.png)|
|6 人 · 390px|[查看](6-390-check.png)|[查看](6-390-fold.png)|[查看](6-390-bot-check.png)|[查看](6-390-bot-fold.png)|[查看](6-390-call.png)|
|6 人 · 768px|[查看](6-768-check.png)|[查看](6-768-fold.png)|[查看](6-768-bot-check.png)|[查看](6-768-bot-fold.png)|[查看](6-768-call.png)|
|6 人 · 1366px|[查看](6-1366-check.png)|[查看](6-1366-fold.png)|[查看](6-1366-bot-check.png)|[查看](6-1366-bot-fold.png)|[查看](6-1366-call.png)|
|9 人 · 320px|[查看](9-320-check.png)|[查看](9-320-fold.png)|[查看](9-320-bot-check.png)|[查看](9-320-bot-fold.png)|[查看](9-320-call.png)|
|9 人 · 390px|[查看](9-390-check.png)|[查看](9-390-fold.png)|[查看](9-390-bot-check.png)|[查看](9-390-bot-fold.png)|[查看](9-390-call.png)|
|9 人 · 768px|[查看](9-768-check.png)|[查看](9-768-fold.png)|[查看](9-768-bot-check.png)|[查看](9-768-bot-fold.png)|[查看](9-768-call.png)|
|9 人 · 1366px|[查看](9-1366-check.png)|[查看](9-1366-fold.png)|[查看](9-1366-bot-check.png)|[查看](9-1366-bot-fold.png)|[查看](9-1366-call.png)|

|桌型和宽度|盲注|下注|加注|全下|退回|获池|
|---|---|---|---|---|---|---|
|6 人 · 390px|[查看](6-390-blinds.png)|[查看](6-390-bet.png)|[查看](6-390-raise.png)|[查看](6-390-all-in.png)|[查看](6-390-refund.png)|[查看](6-390-award.png)|
|6 人 · 1366px|[查看](6-1366-blinds.png)|[查看](6-1366-bet.png)|[查看](6-1366-raise.png)|[查看](6-1366-all-in.png)|[查看](6-1366-refund.png)|[查看](6-1366-award.png)|
|9 人 · 390px|[查看](9-390-blinds.png)|[查看](9-390-bet.png)|[查看](9-390-raise.png)|[查看](9-390-all-in.png)|[查看](9-390-refund.png)|[查看](9-390-award.png)|
|9 人 · 1366px|[查看](9-1366-blinds.png)|[查看](9-1366-bet.png)|[查看](9-1366-raise.png)|[查看](9-1366-all-in.png)|[查看](9-1366-refund.png)|[查看](9-1366-award.png)|

浏览器脚本使用一次性浏览器上下文，反馈专项只指定机器人的合法动作，其余经过实际引擎和 IndexedDB。另跑过 [整桌流程](battle-final.log)、[下注操作](battle-action.log)、[60 组布局](battle-layout.log)、[访问与复盘](battle-access.log)、[结算与隐藏](battle-settlement.log)、[现金流与快进](battle-cashflow.log)、[河牌研究](battle-river.log)、[Worker 并发与幂等](battle-worker-final.log)。

## 策略调用链

```mermaid
flowchart TD
  Session[Session.botView Acting seat only] --> Entry[Store.decide / Bots.decide]
  History[Settled public history] --> O[OpponentModel.update / read]
  O --> Session
  Entry --> W[Android Blob Worker]
  W --> R{Verified river preset}
  R -->|hit| Policy[Restricted cached policy]
  R -->|miss| C[Context / BoardTexture]
  Entry -->|Desktop| C
  C --> Pre[PreflopPolicy / chart]
  C --> P[BluffPolicy / line and stop rules]
  C --> M[Range sampling / eligible layers]
  P --> EV[Fold call raise / EV and exposure]
  M --> EV
  Pre --> EV
  EV --> Mix[Role mix / legal validation]
  Policy --> Out[Action + RNG + basis]
  Mix --> Out
  Out --> Commit[Session.apply / Engine.act / atomic commit]
  Commit --> History
  Commit --> Motion[Motion.derive / TableView.feedback]
  Commit --> Review[Training review of shown seats]
```

- 上下文记录街道、位置、有效深度、SPR、可争池、行动线、全下锁定席位、阻断和预算。牌面和对手响应是启发式估计。计数 outs 按实际牌去重，对公共牌配对、脏 outs 和多人折减。诊断与抽样不消费决策随机流，动作使用一次独立 LCG 推进。
- 价值下注比较不下注或跟注的收益、被跟注的条件权益、可从更弱组合获得的跟注和再加注风险。权益拒绝带来的收益与价值来源分列。边池按引擎资格及退款计算。主动下注的付费分支以高压力覆盖者加锁定玩家近似，多人弃牌分支有共同牌面和跟注价格折减，没有枚举全部多人子树。
- 偷盲仅在 CO、BTN 或 SB 未开池、有完整盲注、深度合适且无人锁定的局面考虑。100 BB 教学节点保留首选和允许的低频动作，禁止把 avoid 动作随机升级。范围外的偷盲和画像促成的新增候选经过 EV、尺度和风险过滤。对强防守盲位收紧可调范围。
- 半诈唬计入听牌潜力与权益兑现。纯诈唬独立比较风险和相对 check/call 的收益，不受价值下注最低权益阈值直接排除。每种尺度区分弃牌、跟注、再加注，拒绝大额暴露、无正增益、误差过大和无依据全下。角色只在通过筛选的候选中混合。
- 根据各街进攻者、过牌顺序和牌面变化区分持续下注、延迟持续下注、Probe、过牌加注、转牌继续与河牌第三枪。每街重新判断。危险四连张或四同花、阻断对手错失听牌、强对抗、可靠跟注站读数和锁定筹码会阻止诈唬。纯诈唬限单挑，三人池仅开放有较多干净 outs 的半诈唬。
- 训练复盘只为已公开摊牌的机器人显示简化中文原因，沿用原有未摊牌保护。basis 仅保存策略分类、行动线、牌面类别、估计、置信度或回退原因等轻量字段。挑战模式不保存供复盘显示的机器人原因。

## 画像和存档

`session.opponents` 是 schema 1 的可选字段。以会话 ID、稳定 seat 和机器人别名绑定，真人用 hero。每手结算一次，使用公开行动、公共牌张数和公开摊牌席位。每项记录 numerator、denominator、lastUpdated。计数到 2048 后折半，旧档缺失、新版本不识别、身份变化或非法计数回退。复用原事务，未迁移数据库。

|先验|VPIP|PFR|3Bet|弃盲|弃翻牌持续注|弃转牌续注|弃河牌下注|WTSD|过牌加注|翻后主动率|
|---|---|---|---|---|---|---|---|---|---|---|
|基础均值|27%|19%|8%|55%|42%|43%|46%|30%|9%|33%|

后验均值为 `(命中数 + 12 × 先验) / (机会数 + 12)`。训练模式按公开角色微调弃牌率及 VPIP，挑战模式用通用先验。少于 8 次只使用先验，8 至 31 次逐渐提高权重，32 次起高置信。能力控制适应幅度，可靠的极端跟注倾向是所有档位的停止条件。

## 校准

[全部分层和区间](calibration.json) · [原始摘要](calibration.log) · [Worker 耗时](worker-ms.json)

每组固定输入在开工时副本和当前策略上分别计算。6/9 人桌 × 18/40/100/160 BB × 2/3/4 人在池 × 四街 × 三类对手 × 六档能力 × 六种性格，共 10,368 个决策。翻前以 K6s 和 AA/KK 为主，翻牌及转牌用组合听牌和暗三条，河牌用空气牌和暗三条。对手按独立脚本结合成牌、画像类型和种子响应，后续无人下注时过牌到底。净收益从当前决策起算，含可争的既有底池。示例高度集中于特定牌型，不能换算为长期 BB/100 或真人胜率。

|动作|尝试 / 机会|全弃成功|平均净收益 BB|近似 95% 区间|遭防守时 BB|
|---|---:|---:|---:|---:|---:|
|纯诈唬|183 / 428|53.0%|6.68|5.26 至 8.11|−1.01|
|半诈唬|472 / 1736|52.1%|5.57|4.95 至 6.20|3.07|
|偷盲|410 / 1701|51.7%|0.95|0.75 至 1.15|0.36|

机会按策略可考虑的节点计，成功指所有对手弃牌。区间采用样本均值 ± 1.96 个标准误，只反映该脚本下的样本离散。遭防守包括跟注及反加。价值或薄价值共 2,625 次，占 25.3%。按各街 2,592 个固定节点计算，翻牌持续下注 892 次、转牌继续下注 876 次、第三枪 837 次，包含价值线。各街独立造局，不表示同一手牌连续打三枪的概率。

|配对对照|基线|当前|
|---|---:|---:|
|加注 / 跟注 / 过牌 / 弃牌|5224 / 744 / 4016 / 384|3690 / 722 / 5171 / 785|
|强牌加注|2592 / 2592|2592 / 2592|
|强牌平均净收益 BB|18.576|18.513|
|全部平均净收益 BB|7.300|7.068|
|翻前 / 翻牌 BB|0.960 / 7.889|0.867 / 6.732|
|转牌 / 河牌 BB|9.968 / 10.384|10.141 / 10.531|

翻牌加注由 2452 次降至 892 次，限制集中在多人、跟注站和风险较高的听牌。转牌和河牌均值增加，未抵消翻前和翻牌的下降。强牌均值下降约 0.34%。旧版缺少策略分类，JSON 的旧版分类零值表示没有标签，旧版对照应看动作和强牌样本。

|每行 1728 个节点|纯诈唬|半诈唬|偷盲|全部加注|
|---|---:|---:|---:|---:|
|standard|32|82|61|607|
|tag|24|68|68|592|
|lag|54|125|84|701|
|careful|15|29|56|532|
|caller|4|20|52|508|
|maniac|54|148|89|750|
|能力 1|23|49|63|576|
|能力 2|26|54|69|587|
|能力 3|32|83|71|621|
|能力 4|39|96|62|635|
|能力 5|31|97|69|635|
|能力 6|32|93|76|636|

各画像每项给定 64 次模拟机会。紧弱、平衡、跟注站的弃盲后验分别为 85.0%、56.1%、25.8%，弃翻牌持续下注后验为 69.8%、43.5%、22.4%，WTSD 为 17.9%、29.7%、57.4%。对应纯诈唬次数 96 / 87 / 0，半诈唬 294 / 178 / 0，偷盲 170 / 132 / 108。教学范围内明确开池的动作仍保留。单挑、三人、四人池纯诈唬分别为 183 / 0 / 0，半诈唬为 366 / 106 / 0。高能力使用更多观察权重，能力与诈唬次数没有固定单调关系。

## 性能与模型边界

|同输入 Worker，毫秒|p50|p95|p99|最大值|回退|
|---|---:|---:|---:|---:|---:|
|基线|0.50|1.20|1.80|3.70|0|
|当前|0.60|1.20|1.70|3.10|0|

Edge 158 的 Worker 计时从接收消息开始，排除通信、事务与动画。保留 8 秒超时和原采样量，默认范围缓存 128 项，配置上限 512。固定局面 Node 校准命中 7688 次，未命中 964 次，命中率 88.9%，结束时 128 项。重复固定输入会抬高命中率。Node 决策 p95 由 0.662 升至 0.681 ms，p99 由 1.066 升至 1.090 ms，增加了牌面窗口、阻断和每席响应计算，复用了翻前匹配与已有范围样本。

- heuristic 使用公开视图启发式，opponent-adjusted 表示读数已进入决策上下文。校准全部给定模拟画像，未强制制造超时。预算不足、采样异常和低样本另有专项测试。
- solver 仅供显式绑定预设和指纹的受限双人河牌 Worker 输入。调用本地模型的 prepare、validRecord、query 校验双方范围、树、有效筹码、无抽水、质量和可达组合。普通桌不会自动绑定教学范围，命中数为 0，精确命中和反例由专项测试覆盖。未运行在线服务或每步同步 DCFR。fallback 选择合法过牌或弃牌。

## 文件清单与基线审查

**修改的已有文件**

- 动作展示与复盘涉及 `battle/motion.js`、`battle/table-view.js`、`battle/ui.js`、`battle/style.css`、`battle/review.js`。
- 策略与持久化涉及 `battle/bots.js`、`battle/preflop-policy.js`、`battle/session.js`、`battle/store.js`、`strategy/local-model.js`。最后一项仅将原模块包装命名，以便 Worker 复用。
- 入口和 Android 资源清单涉及 `battle/index.html`、`index.html`、`profile/index.html`、`tools/android_release.py`。
- 测试扩展 `tests/battle-presentation.test.cjs`，保留原归池、发牌和分池断言。

**新增文件**

- `battle/board-texture.js`、`battle/bluff-policy.js`、`battle/opponent-model.js`、`battle/river-policy.js`。
- `tests/battle-board-texture.test.cjs`、`tests/battle-bluff-policy.test.cjs`、`tests/battle-ai-bluff-quality.test.cjs`、`tests/battle-opponent-model.test.cjs`、`tests/battle-river-policy.test.cjs`、`tests/battle-feedback-browser.cjs`。
- `tools/calibrate-humanization.cjs`、`tools/measure-battle-worker.cjs`，另有本报告目录和本机 `.work/humanization-base` 对照副本。

[开工状态](status-before.txt) · [开工差异统计](stat-before.txt) · [原关键文件差异](key-before.diff) · [文件哈希](hashes-before.json) · [最终状态](status-after.txt) · [最终差异统计](stat-after.txt) · [仅本轮 battle 差异](battle-increment.diff)

基线 `git status --short` 有 84 条 M，`git diff --stat` 显示 83 个有内容差异的文件。状态快照包括输出重定向时新建的本报告目录。原有状态项均保留。开工副本中 19 个 battle 顶层文件与初始 SHA-256 对齐，其中 10 个已有文件在本轮增量修改，另加 4 个新模块。引擎、下注组件、布局坐标及封闭摊牌策略的哈希不变。Phase 2 仅接入诊断时与该副本对跑 48 手，544 个动作与 RNG 一致。没有使用 Git 旧版本、切换分支、暂存、提交或清理工作区。

## 复核

在项目根目录执行。浏览器沿用项目的 POKER_PLAYWRIGHT、POKER_BROWSER、POKER_ENTRY。为新一轮输出指定空的 POKER_REPORT_DIR，避免覆盖证据。对照脚本默认读取本地开工副本，也可用 POKER_BASELINE 指定同一份源码快照。

```powershell
node --test tests/battle*.test.cjs
node --test tests/*.test.cjs
node tests/battle-feedback-browser.cjs
node tools/calibrate-humanization.cjs
node tools/measure-battle-worker.cjs
```
