# 德扑训练营 V2.4 发布候选验收

**2026-12-10 · verified · emulator-only · 真机未测 · 未对外发布**

[候选 APK（local-only）](../../dist/poker-strategy-android-v15-release-3.apk) · [发布清单](release-manifest.json) · [构建核验](closure/evidence/apk-audit.json) · [七项门禁](closure/gates.json) · [测试策略](../../docs/POKER_TESTING_STRATEGY.md)

## 构建来源

源码提交 A 为 `a5dbe4cf4876781fd6a275b5a8fa9f94c1d52c8e`。构建报告的 commit 与 A 一致。独立检出的 [160 项输入](closure/fresh-checkout.json) 均匹配，含 11 项原生与构建文件及 149 项 Web 资源。Web 文件按仓库规定的换行方式检出，包内每项资源与检出字节相同。`workingTreeBuild=false`。后续证据提交 B 仅收录文档和发布元数据，校验器、构建脚本和应用输入保持在 A 的版本。

| 项目 | 核验结果 |
| --- | --- |
| Android | `org.rivernotes.poker`，11.4 / 15，minSdk 28，targetSdk 35。Release 无声明权限，未启用调试，ZIP 对齐通过。 |
| APK SHA-256 | `65e6cb3f760af5310d1f906c83ac751da650d6e690ea24bd5c5857c3585956a3` |
| 签名证书 SHA-256 | `9dfd897a34aa6e9247393a5e961d31b26179143edba8967c842a731bf29dbdf9`，与旧候选一致，验签通过。 |
| 资源清单 SHA-256 | `5f497f1a2e1e57fc39ee2dc8cbc80937316be0c29c8e28812a0033e7f0b9c7a5` |
| 构建报告（local-only） | [原始报告](../../reports/android-build-strategy-v15-release-3.json) · `747f4e620991d6ac16052e7c3c45877a2cce63f5aaeb27edfed050ba39a80e14` |

## 验收结果

| 范围 | 结果与证据 |
| --- | --- |
| 自动化 | [Node](closure/evidence/node.json) 全量 331 项通过，独立检出 A 也通过 331 项。[Python 发布策略](closure/evidence/python.json) 12 项通过。 |
| 浏览器 | [离线 Edge](closure/evidence/browser.json) 13 个脚本通过，覆盖备份与故障恢复、训练、复盘、音频、安全区和 Worker 等路径。 |
| Debug AVD | [Android 15 记录](closure/evidence/debugAvd.json)包含本轮原位升级、六模块摘要、前后台切换、策略与研究一致性、六人和九人桌结算、音频降级及备份页触控。另逐项核对阶段 8 的 6 组日志和运行报告、脚本、APK 输入及环境，复用系统文件选择器、故障回滚、进程中断和键盘等结果。保留早期键盘失败和后续通过记录。 |
| Release user AVD | [Android 15 记录](closure/evidence/releaseAvd.json)覆盖同版本 release-2 到 release-3 原位升级，断网冷启动、安装包哈希、无调试标志及无 WebView 调试套接字均通过。旧包首次启动超时，系统界面曾无响应。保留现场记录，选择等待，关闭已测完的 Debug AVD 后单独复测通过。 |
| 合成存档 | 通过系统文件选择器导入合成样本。升级前、升级后、合并恢复再导出的六模块摘要一致。钱包 200，已结算 1 手，研究历史 1 条，翻前答题 1 次。解码后总摘要为 `2023b8ff6b1f725cc05ac1d84a732e1e15e3bb1177c2a72a941d1a75b097b2d8`。导出时间不同，文件 SHA-256 分别记录。 |
| 真机 | `physicalValidation=not-tested`，风险级别 `device-sensitive`。厂商文件选择器、真实存储与后台回收行为仍待抽样。 |
| 训练与覆盖 | [题库核验](closure/evidence/catalog.json)共 3,403 题，其中 2,621 题可按 EV 评分，782 题仅作频率参考。未重算历史成绩。[标准桌翻后 Solver 覆盖](closure/coverage.md)仍为六人桌 0/60、九人桌 0/6。 |
| AI | 默认 V2.1，R1 仅供实验，R2 为 FAIL。[C1 机器结论](../ai-quality-v24/release-gate.json)仍为 INSUFFICIENT，不晋级。[本轮检查](closure/evidence/c1.json)仅在冻结提交的隔离副本中核验原证据，未运行仿真。 |

## 备份、保留与回退

从「我的 → 离线备份与恢复 → 完整应用备份」导出。**跨设备迁移前先结束当前手并退桌。** 在桌时只导出公开视图，续局依赖原设备安装中的私有快照引用。备份上限 32 MiB，文件未加密。只恢复可信文件，独立资金主线只能选一条，钱包不可相加。详见[操作说明](../../docs/USER_GUIDE.md#完整应用备份)和[测试边界](../../docs/V2.4_BACKUP_TESTS.md)。

Git 收录发布清单、校验摘要和日志指纹。安装包、完整构建报告、原始测试日志、设备样本和历史记录只保留在验收机（local-only）。本机可用 `python -B tools/verify_release.py` 复核签名、来源、资源与证据。历史 [阶段 8 APK](../../dist/poker-strategy-android-v15-release-2.apk)、[原清单](closure/before/release-manifest.json)、[原验收](closure/before/final-acceptance.md)及[阶段 0—8 索引](closure/before/final-acceptance.md#按序验收记录)均保留。桌面包仍为 v11.2。

若需撤回候选，先停止分发并保留安装和备份。在独立检出中核对旧包、签名及存档兼容性。经授权后可按 B、A 的逆序逐个执行 `git revert`，分别撤销元数据和源码变更。Git 回退不会恢复设备数据。避免卸载、清除存储或直接覆盖个人存档。
