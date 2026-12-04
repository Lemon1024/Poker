# 德扑训练营文档

| 我想做什么 | 从这里开始 |
| --- | --- |
| 安装应用、练第一手、查看反馈 | [图文用户手册](USER_GUIDE.md) |
| 了解带入、下注、结算与复盘 | [人机对战手册](BATTLE_GUIDE.md) |
| 查功能、数据边界、评分和验收条件 | [v10 产品规格](SPECIFICATION.md) |
| 确认某个翻前局面是否有数值策略 | [策略数据范围](GTO_DATA.md) |
| 准备和检查导入文件 | [策略导入说明](STRATEGY_DATA_IMPORT.md) · [数据格式](schemas/) |
| 解释河牌模型的 EV 和质量 | [单挑河牌模型](LOCAL_RIVER.md) |
| 复核运算或定位一道特训题的来源 | [题库覆盖](../reports/scenario-training/COVERAGE.md) · [数学核验](../reports/scenario-training/MATH.md) · [重算与转移](../reports/scenario-training/IMPLEMENTATION.md) |
| 运行、测试或构建 | [开发指南](DEVELOPMENT.md) · [v10 交付与验收](../reports/scenario-training/VALIDATION.md) |

本次目录迁移、清理范围、实测结果及保留项见 [v10 整理报告](../reports/MAINTENANCE_V10.md)。

## 历史资料

[版本摘要](../reports/HISTORY.md)保留旧版结论。下列方案记录当时的目标，现行行为以 v10 规格和实际界面为准。

- [最初交付方案与校验样例](archive/poker_mobile_codex_plan/README.md) · [总体设计](archive/poker_mobile_codex_plan/CODEX_EXECUTION_PLAN.md)
- [R1 增量方案与样例](archive/poker_next_iteration/README.md)
- [v7 迭代计划](archive/plans/ITERATION_V7.md) · [对战实施规格](archive/plans/POKER_BATTLE_CODEX_SPEC.md)

两套归档包中的 fixtures 仍用于自动化回归。更改路径时需同步更新 tests 和 tools 中的引用。
