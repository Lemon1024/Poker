# 德扑训练营文档

| 我想做什么 | 从这里开始 |
| --- | --- |
| 安装应用、练第一手、查看反馈 | [图文用户手册](USER_GUIDE.md) |
| 了解带入、下注、结算与复盘 | [人机对战手册](BATTLE_GUIDE.md) |
| 查功能、数据边界、评分和验收条件 | [产品规格与平台差异](SPECIFICATION.md) |
| 确认某个翻前局面是否有数值策略 | [策略数据范围](GTO_DATA.md) |
| 核对旧导入文件（v11 教学页无导入入口） | [策略导入说明](STRATEGY_DATA_IMPORT.md) · [数据格式](schemas/) |
| 解释河牌模型的 EV 和质量 | [单挑河牌模型](LOCAL_RIVER.md) |
| 复核运算或定位一道特训题的来源 | [题库覆盖](../reports/scenario-training/COVERAGE.md) · [数学核验](../reports/scenario-training/MATH.md) · [重算与转移](../reports/scenario-training/IMPLEMENTATION.md) |
| 运行、测试或构建 | [开发指南](DEVELOPMENT.md) · [测试策略](POKER_TESTING_STRATEGY.md) · [V2.5 UI V2 与训练体验升级规格](V2.5_UI_V2_TRAINING_EXPERIENCE_CODEX_SPEC.md) · [V2.4 发布闭环 Codex 规格](V2.4_RELEASE_CLOSURE_CODEX_SPEC.md) · [Android v11.3](../reports/android-ai-v21/VALIDATION.md) · [桌面包 v11.2](../reports/v11.2/VALIDATION.md) |
| 了解对战策略和实测范围 | [AI V2.1 验收](../reports/ai-quality-v21/final-acceptance.md) · [动作反馈和公开信息画像](../reports/humanization-v1/README.md) |
| 清理临时文件、还原仿真数据 | [手动清理和还原](DEVELOPMENT.md#项目清理与仿真归档) · [本次维护报告](../reports/MAINTENANCE_V11_3.md) |

Android 候选 [V2.5 Release](../dist/poker-strategy-android-v16-release.apk) · 11.5 / 16 · 默认 AI V2.1。仅供验收，真机未测。

[V2.5 验收、测试证据和回滚](../reports/product-v25/final-acceptance.md) · [历史 V2.4 release-3](../dist/poker-strategy-android-v15-release-3.apk)

历史候选 [V2.4 阶段 8](../dist/poker-strategy-android-v15-release-2.apk) 仅供复核。APK 只保存在验收机。

[本次验收摘要](../reports/product-v24/final-acceptance.md)列出固化结果。Android 构建以[发布清单](../reports/product-v24/release-manifest.json)为准。以下历史审计目录只在验收机保留（local-only）。V2.4 的[历史阶段 8 审计](../reports/product-v24/phase8/)、[首轮构建审计](../reports/product-v24/phase3/)和[备份测试](V2.4_BACKUP_TESTS.md)分别记录。旧 v11.3 验收仅适用于当时的 APK。桌面交付包仍为 v11.2。请按使用的平台选择安装文件和验收记录。

Git 包含运行源码、测试、手册配图和关键验收摘要。历史报告还列出原验收环境中的安装包、批量截图、日志及仿真数据，这些附件仅保留在本机，单独检出仓库时不一定可用。

[AI 与动作反馈专项规格](AI_HUMANIZATION_AND_ACTION_FEEDBACK_CODEX_SPEC_V1.0.md)保留最初的验收要求。[AI V2.2 执行规格](AI_DECISION_ARCHITECTURE_AND_POSTFLOP_COVERAGE_CODEX_SPEC_V2.2.md)描述后续计划，当前发布基线仍是 V2.1。

## 历史资料

[版本摘要](../reports/HISTORY.md)和 [v10 整理报告](../reports/MAINTENANCE_V10.md)记录历史结论。下列方案保留当时的目标，当前行为以[产品规格](SPECIFICATION.md)和实际交付版本为准。

- [最初交付方案与校验样例](archive/poker_mobile_codex_plan/README.md) · [总体设计](archive/poker_mobile_codex_plan/CODEX_EXECUTION_PLAN.md)
- [R1 增量方案与样例](archive/poker_next_iteration/README.md)
- [v7 迭代计划](archive/plans/ITERATION_V7.md) · [对战实施规格](archive/plans/POKER_BATTLE_CODEX_SPEC.md)

两套归档包中的 fixtures 仍用于自动化回归。更改路径时需同步更新 tests 和 tools 中的引用。
