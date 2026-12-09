# v11 界面截图

所有图片来自本机运行的页面或专用 Android 模拟器。桌面取自独立、离线 Edge 用户目录。对战测试包含固定策略的隔离牌局，用于检查动画、资金明细和遮挡，不用于评估机器人胜率。数值研究图来自实际求解。

## 首页与个人资料

| 首页 | 我的 | 本机头像 |
|---|---|---|
| ![首页](ui-v2-shell/P01-390.png) | ![个人资料](ui-v2-shell/P03-390.png) | ![头像选择](verified/v11-avatar-browser/picker-6.png) |

## 翻前教学

| 320 px 九人矩阵 | 展开座位图 | 不可达手牌 |
|---|---|---|
| ![九人矩阵](verified/preflop-library-browser/gto-9-320.png) | ![位置图](study/nine-seat-map-320.png) | ![未开池](study/nine-response-320.png) |

[六人桌 360 px](verified/preflop-library-browser/gto-6-360.png) · [九人桌 390 px](verified/preflop-library-browser/gto-9-390.png) · [六人桌 430 px](verified/preflop-library-browser/gto-6-430.png) · [桌面 1366 px](verified/preflop-library-browser/gto-9-1366.png)

## 牌桌与结算

| 六人桌 | 九人桌 | 摊牌后保留牌桌 |
|---|---|---|
| ![六人桌](verified/v11-avatar-browser/table-6.png) | ![九人桌](verified/v11-avatar-browser/table-9.png) | ![九人结算](ui-v2-battle/P12-9.png) |

[弃牌结算](verified/battle-browser/settled-fold-9.png) · [主池、边池和退款](verified/battle-settlement-browser/side-pot-6-settlement-details.png) · [复盘](verified/battle-settlement-browser/review-390x844-evidence.png)

[480×728 九人挑战首屏](verified/battle-layout-browser/480x728-9-challenge-table.png)

## 策略研究

[翻前权益选牌](verified/river-v11-browser/research-equity-320.png) · [河牌决策与回应](verified/river-v11-browser/research-390.png) · [桌面研究页](verified/river-v11-browser/research-1366.png) · [本地专题](river/study-390.png) · [未达到预算目标](river/river-budget-390.png)

## Android 15 API 35

### 正式 release-3

[覆盖安装后冷启动首页](android/release-v11-1796653097885/release-home.png)

### 最终 debug-3

[九人教学](android/v11-recheck-1796652739243/gto-9.png) · [翻前权益](android/v11-recheck-1796652739243/fixed.png) · [河牌研究](android/v11-recheck-1796652739243/river.png) · [选择头像](android/v11-recheck-1796652739243/avatar-picker.png) · [冷启动首页](android/v11-recheck-1796652739243/avatar-restart.png) · [显示继续对局入口的大厅](android/v11-recheck-1796652739243/resumed-table.png)

保存后立即强停并重启的三次截图分别为 [moon](android/v11-recheck-1796652739243/immediate-moon.png)、[crown](android/v11-recheck-1796652739243/immediate-crown.png) 和 [恢复默认](android/v11-recheck-1796652739243/immediate-hero.png)。

| 桌型 | 操作首屏 | 最终桌面 | 复盘 |
|---|---|---|---|
| 六人训练 | [操作](android/v11-recheck-1796652739243/active-6.png) | [结算](android/v11-recheck-1796652739243/settled-6.png) | [复盘](android/v11-recheck-1796652739243/review-6.png) |
| 九人挑战 | [操作](android/v11-recheck-1796652739243/active-9.png) | [结算](android/v11-recheck-1796652739243/settled-9.png) | [复盘](android/v11-recheck-1796652739243/review-9.png) |

大厅截图采集时设备尚在切换画面。恢复牌局后的头像和账户由 WebView 读取核验，牌桌画面见上表。

### 首批升级对照

[升级首页](android/v11-1796650675816/upgraded-home.png) · [九人教学](android/v11-1796650812798/gto-9.png) · [固定权益](android/v11-1796650812798/fixed.png) · [河牌研究](android/v11-1796650812798/river.png) · [头像选择](android/v11-1796650812798/avatar-picker.png) · [六人桌](android/v11-1796650812798/active-6.png) · [九人结算](android/v11-1796650812798/settled-9.png)

以上为首次升级与首批 debug 界面。最终修订包的现场记录见[验收报告](VALIDATION.md)。

## T0 对照

[首页](baseline/home.png) · [GTO](baseline/preflop.png) · [对战大厅](baseline/battle.png) · [河牌](baseline/strategy.png) · [我的](baseline/profile.png)
