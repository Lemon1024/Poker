# V2.5 阶段 0 · 基线审计

审计时间 2026-12-10T11:17:46+08:00。**基线校验通过，允许进入专项测试。V2.5 的 44 项运行验收均待执行。**

## 版本、范围与保护

- `main` 和本机远程跟踪引用 `origin/main` 同为 `e2396300000ef8a11af225aa72e63b1f7558ff8b`，左右独有提交均为 0。本次未拉取、重置或推送。暂存区为空，`git diff --check` 通过。唯一原有跟踪改动是 `docs/README.md` 的 V2.5 规格入口，须原样保留。未跟踪 5,875 项，较 V2.4 收尾增加 V2.5 规格一项。已把含空格路径按 Git NUL 分隔记录交叉核对。
- [原始清单](baseline/files.json)记录 Git 命令、退出码、路径、大小和摘要，含 6,785 个普通文件，排除 .git、.work 和本次新报告。另对 63,392 个历史实验区块逐文件比对路径、大小、修改时间，分组摘要引用上轮复核。56 个 V2.4 区块包含于普通文件，未运行仿真。设计包和 V2.5 规格为授权设计输入，其余历史资料留在本机。
- [V2.4 只读校验](logs/0/verify.log)返回 verified，来源 `a5dbe4cf4876781fd6a275b5a8fa9f94c1d52c8e`，workingTreeBuild=false，包名 org.rivernotes.poker，Android 11.4 / 15，API 28～35，未启用调试，无网络权限。未使用个人设备。
- `dist/poker-strategy-android-v15-release-3.apk` 的 SHA-256 为 `65e6cb3f760af5310d1f906c83ac751da650d6e690ea24bd5c5857c3585956a3`，同一签名证书 `9dfd897a34aa6e9247393a5e961d31b26179143edba8967c842a731bf29dbdf9`，资源清单 `5f497f1a2e1e57fc39ee2dc8cbc80937316be0c29c8e28812a0033e7f0b9c7a5`。149 项资源和 11 项原生及构建文件逐项一致。保留旧 APK、桌面 ZIP、所有历史证据和原有存档。
- [资源明细](baseline/resources.json)覆盖 341 项源码与测试、20 个设计资料、197 个旧 UI 报告文件、6 个 UI 脚本。设计清单的 19 个条目核对成功，另有清单自身。已查看 7 张参考板，96 项 CSS 声明与当前 .poker-app 作用域一致，无需重复注入。参考板禁止打包。
- v10.0 当时的 118 项资源中 71 项相同、47 项已变，V2.4 新增 31 项。旧报告 35 项通过、9 项未完整执行。P02 已转为教学库，旧版导入管理入口已移除，按现有验证模块及备份路径复核，不凭旧图认定通过。

## 页面与验收缺口

[15 页与 30 组件映射](page-component-map.json)列出入口、文件、适用项与 C19 缺失。P11 的两套桌型共用一个页面，P13 同源策略与 P12 回放分开。详见[44 项逐项基线](ui-acceptance-baseline.json)。

| 编号 | 当前观察与复核要求 |
| --- | --- |
| UI-AC-02 | 旧状态表只列组件名称，需从可交互控件、只读组件和异步分支重新取证。 |
| UI-AC-04 | 个人页历史文字放大未覆盖训练来源、负 EV、长金额和固定栏。 |
| UI-AC-05 | 现有矩阵有方向键，P02 缺同页搜索与大目标选择器。需全程键盘重测。 |
| UI-AC-06 | watchPractice 可分辨读失败，答前名称、播报、弹层及卡牌还要检查实际可访问树。 |
| UI-AC-09 | 小矩阵的等效选择器在当前教学页缺失，旧测试已改为直接触摸小格，需恢复 C19。 |
| UI-AC-32 | 题库加载失败将缺失和版本错误合并，需验证缺包、故障、超时与另一题源恢复。 |
| UI-AC-33 | 已有河牌编辑及冲突判断。需覆盖准确花色、换街、换行动方、撤销和快照不变。 |
| UI-AC-41 | 结算有按街动作与资金明细，缺少完整只读逐步金额对照和按原局大盲切换。 |
| UI-AC-42 | 已有原生 dialog 与内联金额编辑。需实测回焦、焦点循环、背景、键盘及零提交。 |

## 数据正确性

1. P03 在 `profile/ui.js` 中把两套 events 长度相加，含复习和重复记录。`web/navigation.js` 已有独立读取和取消过期请求。保留原账户口径，分别派生翻前教学、场景动作、场景频率。任一读取失败仅该模块显示不可读。
2. 翻前用 `river-notes.training.v1`，schema 2。按 rangeVersion 与 questionKey 取最早非 review 记录。先跨全部时间去重再筛选 30 天。high、low、avoid 为教学分档。P04 已支持双轮续练、开始时间排序和错误状态，补最近更新、真实可用量和禁用理由。P05 已调用 TrainingMap.progress，保留 35 节点、20 次尝试、最近 10 次至少 8 次可接受的规则。
3. 场景使用 IndexedDB `river-notes.scenario.v1` 版本 1 的 progress/state。key 和 unit 在 `training/scenario-state.js` 中尚未导出。unit 本身未含 datasetVersion、modelHash、模式和评分版本。新增分析须复用这两个函数并补齐分组条件。原 progress 中 Map 后写覆盖前写，不能用它代替最早首答。过滤 review、hinted、repeated，先排重再做时间窗，旧记录隔离。参考频率不进入动作评分分母。只在同模型、版本、规则、单位及完整误差界下汇总 EV。
4. P14 场景已有批次分类，但缺 reference 单列、无可评分说明、来源及空值保护。翻前总结按当前表重算，优先改读同轮记录，避免覆盖旧判断。P15 已有原题和相近入口，需验证版本、来源及物理牌身份，防止换 ID 刷首答。已知 3,403 道自定义双人题中 2,621 道可按 EV 评分，782 道仅供频率参考。六人与九人标准桌翻后覆盖仍为 0/60、0/6。
5. 不同事件类别不共用总分。相同条件首答不足 10 只说明样本不足，10～29 仅初步观察，30 起才允许诊断。统计不落库，不补写旧事件。AI 固定 V2.1，C1 为 INSUFFICIENT。

## 实施与验证顺序

阶段 1 按上表顺序先写隔离测试，按失败局部修复 preflop、training、profile、battle 展示层及其局部样式。阶段 2 先写 `tests/training-analytics.test.cjs` 再实现 `training/analytics.js`。阶段 3 接入 profile/index.html 和 ui.js。阶段 4 接入 training/ui.js 与 scenario-ui.js。阶段 5 整合回放。阶段 6 跑完整回归。阶段 7 审核 Android 11.5 / 16、桌面包、白名单和发布校验。引擎、AI、账本、训练阈值、题库、备份和存储结构均不改。

- `node --test tests/*.test.cjs`、`python -B tests/release_v24_test.py`、`python -B tools/verify_release.py`、`node tools/strategy-catalog.cjs`。
- 现有 `node tests/ui-v2-shell.cjs`、study、training、training-resume、battle 与 `node tests/ui-v25-accessibility.cjs`、`node tests/training-analytics-browser.cjs`。加跑规格 9.2 和测试策略 2.2 的相关 Edge 脚本，每次独立 POKER_REPORT_DIR。
- 专用离线 Debug AVD 深测，user AVD 从 release-3 原位升级后核对合成存档及 SAF。只记录实际执行结果。报告按阶段放在本目录 ui-v2、training-analytics、tests 及发布清单中，原始日志和截图仅保留本机。
