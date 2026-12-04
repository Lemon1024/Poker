# 德扑训练营 v10

在 Android 手机或桌面浏览器上离线练习德州扑克。应用提供虚拟筹码人机对战、分场景练习、策略查询和单挑权益复盘。牌局和学习记录保存在本机。

[图文用户手册](docs/USER_GUIDE.md) · [产品规格](docs/SPECIFICATION.md) · [全部文档](docs/README.md) · [开发指南](docs/DEVELOPMENT.md) · [v10 交付与验收](reports/scenario-training/VALIDATION.md)

## 开始使用

- **Android 9 及以上**。从交付目录取得 `poker-strategy-android-v10-release.apk`，复制到手机后打开安装。已有同签名旧版时选择更新。卸载会清除本地数据，更新前请先了解[备份范围](docs/USER_GUIDE.md)。
- **桌面浏览器**。完整解压 `poker-scenario-desktop-v10.zip`，打开其中的 `index.html`。有源码时也可以直接打开[项目首页](index.html)。
- **只有 Git 检出时**。发布包在本机 `dist/`，不随源码分发。按[开发指南](docs/DEVELOPMENT.md)打包，或使用已有的发布文件，并核对[文件摘要](reports/scenario-training/VALIDATION.md)。

## 选择练习方式

| 入口 | 可以做什么 |
| --- | --- |
| 玩 | 选择 6 人或 9 人桌、训练或挑战模式，带入虚拟筹码，结束后查看[本手复盘](docs/BATTLE_GUIDE.md)。 |
| 练 | 从「开始快练」做一轮翻前题，或点「进入特训」选择章节、视角和街道，练习动作或频率。 |
| 学 | 按位置和手牌查[翻前策略](docs/GTO_DATA.md)，[导入完整节点](docs/STRATEGY_DATA_IMPORT.md)，或研究[单挑河牌模型](docs/LOCAL_RIVER.md)。 |
| 权益复盘 | 输入手牌、公共牌和对手范围，查看胜、平、负概率与权益。 |
| 我的 | 修改用户名，查看钱包、桌上筹码、战绩和学习记录，继续未结束的牌局。 |

特训地图共 12 章。翻后部分采用起始 20 BB 的自定义双人受限模型，66 个单元有 3,403 道题，其中 2,621 道可按 EV 评分，782 道仅供参考。标准六人、九人翻后来源暂缺。翻前教学分档与公开数值案例分别展示，详见[题库覆盖](reports/scenario-training/COVERAGE.md)。

## 开发与验证

在项目根目录运行。核心回归使用 Node.js 24，无需安装 npm 依赖。桌面打包需要 Python 3。

```powershell
node --test tests/*.test.cjs
python tools/scenario_desktop.py
```

Android 构建、浏览器测试、签名和数据重算见[开发指南](docs/DEVELOPMENT.md)。[历史版本摘要](reports/HISTORY.md)保留早期验收结论，旧计划和仍在使用的校验样例统一放在 [docs/archive](docs/archive/)。
