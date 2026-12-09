# 德扑训练营

在 Android 手机或桌面浏览器上离线练习德州扑克。应用提供虚拟筹码人机对战、分场景练习、策略查询和单挑权益复盘。牌局和学习记录保存在本机。

[图文用户手册](docs/USER_GUIDE.md) · [产品规格](docs/SPECIFICATION.md) · [全部文档](docs/README.md) · [开发指南](docs/DEVELOPMENT.md)

## 开始使用

| 使用方式 | 当前版本 | 安装或打开 |
| --- | --- | --- |
| Android 9 及以上 | [v11.3 · 构建 14](reports/android-ai-v21/VALIDATION.md) | 安装 [v14-release-2.apk](dist/poker-strategy-android-v14-release-2.apk)。若拿到[转发 ZIP](dist/poker-strategy-android-v14-release-2.zip)，先解压。 |
| 桌面离线包 | [v11.2 · 构建 13](reports/v11.2/VALIDATION.md) | 完整解压 [桌面 ZIP](dist/poker-scenario-desktop-v13.zip)，打开其中的 `index.html`。 |
| 当前源码 | 与 Android v11.3 共用 Web 资源 | 用浏览器打开[项目首页](index.html)，无需启动服务。 |

Android v11.3 与当前源码默认使用 [AI V2.1](reports/ai-quality-v21/final-acceptance.md)，支持过牌和弃牌提示。桌面 v11.2 保留原策略和界面。两端都只允许在训练桌复盘当前已结算的一手。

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
