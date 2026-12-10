# 德扑训练营

在 Android 手机或桌面浏览器上离线练习德州扑克。应用提供虚拟筹码人机对战、分场景练习、策略查询和单挑权益复盘。牌局和学习记录保存在本机。

[图文用户手册](docs/USER_GUIDE.md) · [产品规格](docs/SPECIFICATION.md) · [全部文档](docs/README.md) · [开发指南](docs/DEVELOPMENT.md)

## 开始使用

| 使用方式 | 当前版本 | 安装或打开 |
| --- | --- | --- |
| Android 9 及以上 | 候选构建 | Android 候选 [V2.5 Release](dist/poker-strategy-android-v16-release.apk) · 11.5 / 16 · 默认 AI V2.1。仅供验收，真机未测。 |
| 桌面离线包 | V2.5 · 构建 16 | 完整解压 [桌面 ZIP](dist/poker-scenario-desktop-v16.zip)，打开其中的 `index.html`。 |

[V2.5 验收与回滚](reports/product-v25/final-acceptance.md) · [历史 V2.4 APK](dist/poker-strategy-android-v15-release-3.apk) · [历史 v11.2 桌面 ZIP](dist/poker-scenario-desktop-v13.zip)
| 源码 | 离线 Web | 打开[项目首页](index.html)，无需启动服务。 |

[发布清单](reports/product-v24/release-manifest.json)记录候选包及签名。[验收摘要](reports/product-v24/final-acceptance.md)列出自动化和模拟器结果。V2.3 已购训练手牌可在对战大厅回看，普通复盘限当前训练手。桌面 v11.2 保留原策略和界面。

V2.4 新增[完整应用备份](docs/USER_GUIDE.md#完整应用备份)。换设备前请先完成本手并退桌。

历史候选 [V2.4 阶段 8](dist/poker-strategy-android-v15-release-2.apk) 仅供复核。APK 只保存在验收机。

历史候选 [V2.4 阶段 3](dist/poker-strategy-android-v15-release.apk) 未整合后续来源与复盘改动，仅供复核。

历史验收对应 [V2.3 Debug 4](dist/poker-strategy-android-v14-debug-4.apk)。历史测试包 [V2.3 Debug 5](dist/poker-strategy-android-v14-debug-5.apk) 仅供复核。历史版本 [v14-release-2.apk](dist/poker-strategy-android-v14-release-2.apk) 与[转发 ZIP](dist/poker-strategy-android-v14-release-2.zip) 仅供追溯，不包含全部 V2.3 功能。

更新 Android 时选择同签名覆盖安装。卸载会清除本机记录，更新前请查看[备份范围](docs/USER_GUIDE.md#我的与备份)。

发布包保存在本机 `dist/`，不随 Git 分发。只有源码时可按[开发指南](docs/DEVELOPMENT.md#打包与核对)构建。

应用、浏览器和模拟器分别保存本机数据，进度不会自动同步。

## 选择练习方式

| 入口 | 可以做什么 |
| --- | --- |
| 玩 | 选择 6 人或 9 人桌、训练或挑战模式，带入虚拟筹码，训练模式结算后查看[本手复盘](docs/BATTLE_GUIDE.md)。 |
| 练 | 点「开始快速练习 · 10 题」或「继续练习」。也可进「场景特训」选择底池类型、章节、视角和街道。 |
| 学 | 在 13×13 矩阵查[六人和九人翻前教学](docs/GTO_DATA.md)。115 个局面提供定性首选和可选动作，无求解频率或 EV。 |
| 策略研究 | 翻前求解只计算两手牌摊牌权益。进入[河牌策略研究](docs/LOCAL_RIVER.md)可查看频率、行动 EV 差及条件回应。 |
| 权益复盘 | 输入手牌、公共牌和对手范围，查看胜、平、负概率与权益。 |
| 我的 | 修改用户名和本机头像，查看钱包、桌上筹码、战绩和学习记录，继续未结束的牌局。 |

特训地图共 12 章。翻后部分采用起始 20 BB 的自定义双人受限模型，66 个单元有 3,403 道题，其中 2,621 道可按 EV 评分，782 道仅供参考。标准六人、九人翻后来源暂缺。翻前教学分档与公开数值案例分别展示，详见[题库覆盖](reports/scenario-training/COVERAGE.md)。

## 开发与验证

在项目根目录运行。核心回归使用 Node.js 24，Git 中已包含所需的历史测试样例。桌面打包需要 Python 3.10 或更新版本。

```powershell
node --test tests/*.test.cjs
python tools/scenario_desktop.py
```

业务源码按功能分目录。`data/` 保存随包题库，`tests/` 和 `tools/` 提供回归与构建工具，`reports/` 保存验收证据，`.work/` 含工具链、签名、设备存档及开发缓存。请用[维护工具](docs/DEVELOPMENT.md#项目清理与仿真归档)预览可清理内容，避免直接删除整个工作目录。

[本次维护报告](reports/MAINTENANCE_V11_3.md) · [历史版本摘要](reports/HISTORY.md) · [旧计划与校验样例](docs/archive/)
