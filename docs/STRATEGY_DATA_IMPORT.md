# 翻前策略数据来源与 JSON 导入格式

本文归档 v10 的导入格式和旧界面操作。v11 的「学」只显示内置定性教学，已移除导入与查询入口。既有数据仍保存在原库中。场景特训题包和自定义河牌模型分别使用[特训离线转移流程](../reports/scenario-training/IMPLEMENTATION.md)和[河牌模型输入](LOCAL_RIVER.md)，不能在这里导入。

## 三类来源

- **内置教学参考**：原 `ranges.js` / `library.js` 的首选、备选与不建议分档。没有动作频率或 EV，数值栏显示 `—`。教学范围与训练答案未改写。
- **公开案例**：`preflop/public-examples.js` 仅收录 Poker Academy 原文明确公布的五个手牌案例。默认展示六人 BB 面对 BTN 的 KQs；未公布的手牌、其他位置和九人节点保持未知，不补成零频或猜测值。
- **导入策略**：本格式完整描述特定节点。导入检查验证结构、条件、权重及数值口径，不证明数据来自某个求解器，也不独立证明求解质量。请使用有权保存和使用的数据。

公开案例的来源为 [Poker Academy 的 What Is GTO in Poker?](https://poker.academy/blog/post/what-is-gto-in-poker)，完整案例清单见[策略库数据清单](GTO_DATA.md#公开数值案例)。

原文更新日期 2026-09-17，读取日期 2026-12-03。原模型为 GGPoker NL200、六人、100BB；开池与大盲再加注尺度仅在折叠来源中保留。原文没有详列抽水比例与封顶，不应把这些案例解释为本项目无抽水模型。EV 单位 BB，以弃牌为 0，沿用原文显示精度。六人 LJ 映射为项目的 UTG。

## 导入与保存

从首页点「学 → 导入策略数据」，选择本机 UTF-8 JSON。每个文件最多 8 MB、最多 32 个节点。较大的数据集按节点拆分为不同 `id` 的文件。导入后在「策略来源」中选择数据集，核对桌型、位置和「具体节点」，再查看手牌。

**请保留原始 JSON。**「离线备份与恢复」不包含导入策略。要移除数据集，先核对「策略来源」，再展开「导入与管理策略数据」，点「移除所选导入数据」。操作直接移除所选本机数据集，内置教学与公开案例仍可使用。

文件完整校验后，才在独立 IndexedDB 数据库 `poker_strategy_imports_v1` 中提交。数据库使用 `datasets` 对象仓库，主键是数据集 `id`。相同 `id` 的有效导入会原子替换该数据集。解析、校验、容量或事务失败时，原有数据保留。读取失败不会清空数据库。

该数据库与钱包、对战会话及训练进度分离。重新打开页面会加载保存的数据集。页面选择保存于页面历史状态。不同位置、人数或行动场景不会借用其他节点的数据；筹码深度、抽水等条件改变时需要选择相应节点。

## 顶层字段

所有列出的字段均为必填。当前版本拒绝未知字段，避免把未支持的模型条件静默忽略。

| 字段 | 类型与含义 |
|---|---|
| `schemaVersion` | 数字 `1` |
| `id` | 1～80 个字母、数字、点、横线或下划线；首字符为字母或数字 |
| `label` | 数据集显示名称，最多 100 字符 |
| `source` | 下表所列来源对象 |
| `evDefinition` | 固定为 `{"unit":"bb","reference":"decision_incremental"}` |
| `nodes` | 1～32 个节点 |

`source` 必须包含：`name`、`solver`、`solverVersion`、`origin`、`license`、`generatedAt`。前五项是非空文本；`origin` 与 `license` 最多 500 字符，其余最多 160 字符。`generatedAt` 是 ISO 日期时间，如 `2026-12-03T00:00:00Z`。来源与许可只作为文本呈现，不执行其中的 HTML，也不自动打开链接。

## 节点及条件

每个节点包含 `id`、`label`、`context`、`actions`、`combos`。节点 `id` 在文件内唯一，限制同顶层 `id`；`label` 最多 120 字符。

`context` 包含下列全部字段：

| 字段 | 当前支持值 |
|---|---|
| `game` | `"NLHE"` |
| `tableSize` | 数值 `6` 或 `9`，不能是字符串 |
| `mode` | `"open"`、`"vsOpen"`、`"vsThreeBet"` |
| `hero` | 当前行动位置 |
| `opponent` | 开池者或 3-bet 者；主动开池时必须为 `null` |
| `effectiveStackBB` | 数值，2～10000 BB |
| `smallBlindBB` / `bigBlindBB` | `0.5` / `1` |
| `anteBB` / `straddleBB` | 均为 `0` |
| `rake` | `{type, percent, capBB, noFlopNoDrop}` |
| `openingPolicy` | `"raise_or_fold"` 或 `"limp_allowed"` |
| `history` | 当前决策前完整、按行动顺序排列的行动线 |

位置顺序：

- 六人：`UTG, HJ, CO, BTN, SB, BB`。
- 九人：`UTG, UTG+1, UTG+2, LJ, HJ, CO, BTN, SB, BB`。

抽水 `type` 为 `"none"` 时，`percent`、`capBB` 必须均为 0；为 `"percentage"` 时，两者均须大于 0。`noFlopNoDrop` 为布尔值。不能以未知抽水参数冒充无抽水。

### 行动线

每项为 `{position, action, toBB}`。本版本仅收录无冷跟的三个场景，因此此前行动只能是 `fold` 或 `raise`；弃牌的 `toBB` 必须为 `null`，加注使用本街累计 BB 数。

- `open`：记录所有在 hero 前面的弃牌。BB 前面全部弃牌后不需要再开池，不能创建此节点。
- `vsOpen`：记录直到 hero 行动之前的完整前缀；仅 opponent 加注，其余已行动位置弃牌。
- `vsThreeBet`：按固定位置顺序记录一整轮；hero 开池，opponent 再加注，其余位置弃牌，行动回到 hero。

例如六人 BTN 面对 UTG 开池：

```json
[
  {"position":"UTG","action":"raise","toBB":2.5},
  {"position":"HJ","action":"fold","toBB":null},
  {"position":"CO","action":"fold","toBB":null}
]
```

校验会复核行动顺序、对手位置、最小加注增量和有效筹码。全下可使用不足一个完整加注增量的合法累计额。当前不支持冷跟、挤压、前注、straddle 或其他扩展行动树；这些场景应使用新的明确 schema，不能省略差异后导入。

### 当前行动树

`actions` 每项为 `{id, kind, toBB}`，总计 2～12 项。

- `kind:"fold"`：必须且只能有一个，`toBB:null`。
- `kind:"call"`：面对下注时必须且只能有一个，`toBB` 等于当前最高累计下注。
- `kind:"raise"`：可有多个尺寸，`toBB` 为对应累计 BB 数；不能重复尺度或超过有效筹码。
- 对手已全下且没有剩余加注空间时，行动树仅包含 Fold / Call。
- `open` 配合 `raise_or_fold` 表示该模型不包含 limp，因此 Call 显示“当前不可选”。这不是声称扑克规则禁止 limp。需要 limp 策略时使用 `limp_allowed` 并显式包含 Call。

界面将所有加注尺寸汇总为 **Raise**。动作面板只显示 Fold / Call / Raise，不显示具体加注筹码。尺寸属于数据模型条件，保留在折叠来源中。

## 物理组合

每个节点的 `combos` 必须包含全部 **1326 个无序、不重复的两张牌组合**，包括到达权重为 0 的组合。缺组合会拒绝导入，不能把缺失当成零权重。

牌名格式：点数 `2`～`9`、`T J Q K A`，花色 `c d h s`，如 `Ac`、`Td`。`["Ac","Kd"]` 与 `["Kd","Ac"]` 是同一个组合，不能同时出现。

每项格式：

```text
{
  cards: [第一张牌, 第二张牌],
  reachWeight: 该物理组合到达当前节点的条件权重（0～1）,
  actions: [
    {id: 对应行动树动作标识, frequency: 0～1, ev: 有限数字或null},
    ...每个行动树动作恰好一项
  ]
}
```

以上是结构说明，不是可导入的求解数据。不能用示例或随机数填满未取得的数据。

- `reachWeight > 0` 的组合，其全部动作频率之和必须为 1，误差容限 `1e-8`；不会静默重新归一化错误输入。
- `reachWeight = 0` 时，频率和可为 0 或 1，但该组合不参与节点统计。
- 每个动作的 `ev` 字段都必须存在；缺失值写 `null`，真实零写 `0`。
- 该格式的 EV 是从当前决策起的增量收益，之前投入属于沉没成本。Fold EV 非空时必须为 0（容差 `1e-8`）。整手净 EV 必须先按正确参考点转换，不能直接套用。
- 节点必须至少有一个正到达权重组合。所有权重都为 0 不是完整可用节点。

## 聚合数学口径

页面从物理组合汇总到 AA、AKs、AKo 等 169 类手牌。只使用当前所选手牌类自己的组合，不把其他手牌的频率或 EV 混入。

令 `wᵢ` 为组合到达权重，`fᵢₐ` 为动作频率，`EVᵢₐ` 为该组合动作 EV。

```text
该手牌动作频率 = Σ(wᵢ × fᵢₐ) / Σwᵢ

存在正动作频率时，动作条件EV
  = Σ(wᵢ × fᵢₐ × EVᵢₐ) / Σ(wᵢ × fᵢₐ)
```

多尺度 Raise 对所有 raise 动作一并求和。这个 EV 表示**按当前策略选择该动作之后的条件收益**，与强制该手牌的全部花色组合都执行同一个动作的 EV 不同；不能据此简单比较三行并自动推荐“最佳动作”。

只要有正 `wᵢ × fᵢₐ` 的贡献项缺 EV，汇总 EV 就为未知，不把缺失项删掉后重新归一化。

当总动作频率为 0 时：

- 单一原始动作若所有正到达权重组合都提供了 EV，可按到达权重保留其反事实 EV。
- 多尺度 Raise 没有唯一的零频混合，汇总 EV 显示 `—`。

整类手牌到达权重为 0 时，三行动频率与 EV 都显示 `—`，状态为未到达此节点。行动树未包含的动作显示“当前不可选”，频率不填 0。真实 `0%`、真实 `0.00 BB` 与缺失值始终区分。

## 验证入口

`preflop/strategy-data.js` 导出：`validateDataset`、`handDetail`、`nodeSummary`、`matchingNodes`、`createRepository`。纯数据测试和浏览器集成测试分别检查组合权重、EV 缺失、零频、节点条件、导入失败不覆盖旧数据、刷新恢复及来源隔离。

`tests/play-learn-fixtures.cjs` 中的数值是独立数学测试夹具，**不是 solver 数据，不应放进生产策略库**。
