# 训练分析数据字典

P03 通过现有读取入口使用翻前教学快照和场景特训快照。分析与 P14 总结不存储派生结果。打开分析页不回写旧版翻前存档。

| 数据 | 原字段 | 显示口径 |
| --- | --- | --- |
| 翻前首答 | TrainingSession.events，rangeVersion，questionKey，time，source，tier | 每个范围版本与局面首次非复习事件。显示首选、备选、不建议。 |
| 场景首答 | ScenarioState.events，key，unit，题源和模型字段，review，hinted，repeated | 按模式取该条件下首个未复习、未提示且未重复的事件。精确牌面与节点可以识别仅替换 ID 的同一道题。 |
| 动作评分 | grade.kind，loss，lower，upper，question.actions 的 evBB 与 deltaBB | 策略内、接近等价、可确认损失进入可评分分母。仅供参考单列。缺可靠 EV 或误差界的整组均值为未知。 |
| 频率评分 | grade.similarity，grade.matched | 相同条件下的有效已保存频率评分均值及匹配数。参照用户输入精度。 |
| 待复练 | TrainingSession.reviewQueue，ScenarioState.reviewEntries | 当前队列长度，独立于首答日期筛选。 |
| 收藏 | ScenarioState.favorites | 保存的题目 ID 数。 |
| 最近练习 | event.time | 最近一次有有效时刻的作答，含复习。 |
| 本轮汇总 | 当前轮的已保存事件 | 按模式、模型、题源及评分条件分别展示。翻前读取该轮已有教学档位。 |

事件 ID 排重之后才计算独特首答。时间已知的事件按升序处理，时间缺失的事件仅在全部时间考虑。最近 30 天包含两端。缺少来源、版本、时间或完整单位的首答单列为旧记录，保留原始数据。

可比较条件包含数据集、版本、题源、桌型、课程、街道、英雄视角、模型、结果、动作分组版本和评分规则。题包 ID 与当前可用题不一致时可回看原记录。相近新题需要匹配同一模型、节点、公共牌和历史行动线，并核对手牌级身份。

累计作答次数与对局 BB/100 各自保留原含义。三种训练指标不参与对局账本。
