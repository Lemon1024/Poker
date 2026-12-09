# 对战实测截图

[验收记录](../BATTLE_AI_V11_1_VALIDATION.md) · [行为统计](CALIBRATION.md)

下表左列来自 v11-3 离线包，右列来自 v11.1 最终 ZIP。前后部分视口与发牌不同，用于核对信息结构。新版权限专项测试固定机器人为过牌或跟注，以稳定复现庄位轮转、摊牌和并发操作。真实 AI 行为见独立校准数据。

| 页面 | v11 | v11.1 |
|---|---|---|
| 训练大厅 | [原大厅](before/lobby-6.png) | [训练](access-delivery/training-lobby.png) |
| 挑战大厅 | [原大厅](before/lobby-9.png) | [挑战](access-delivery/challenge-lobby.png) |
| 六人训练 | [位置标识](before/table-6.png) | [昵称和筹码](access-delivery/training-table.png) · [轮转后](access-delivery/training-rotated.png) |
| 九人挑战 | [位置标识](before/table-9.png) | [昵称和筹码](access-delivery/challenge-table.png) · [轮转后](access-delivery/challenge-rotated.png) |
| 训练结算 | [旧结算](before/settled-fold-6.png) | [结算和本手入口](access-delivery/training-settled.png) |
| 本手复盘 | [含历史标记](before/review-6.png) | [当前训练手](access-delivery/training-review.png) · [权益证据](delivery/battle-settlement-browser/review-390x844-evidence.png) |
| 挑战结算 | [旧结算](before/settled-fold-9.png) · [曾可复盘](before/review-9.png) | [只显示结算与事实](access-delivery/challenge-settled.png) |
| 头像与昵称 | [个人页](../v11/ui-v2-shell/P03-390.png) | [个人页](access-delivery/training-profile.png) · [选择头像](delivery/v11-avatar-browser/picker-6.png) · [活动桌](delivery/v11-avatar-browser/table-9.png) |

## 九人长昵称与操作区

[320×640](delivery/battle-layout-browser/320x640-9-challenge-table.png) · [360×780](delivery/battle-layout-browser/360x780-9-challenge-table.png) · [390×844](delivery/battle-layout-browser/390x844-9-challenge-table.png) · [430×932](delivery/battle-layout-browser/430x932-9-challenge-table.png) · [桌面](delivery/battle-layout-browser/1366x768-9-challenge-table.png) · [48 组几何与触控记录](delivery/battle-layout-browser/battle-layout-browser.json)

[真实机器人六人结算](delivery/battle-browser/settled-fold-6.png) · [真实机器人九人结算](delivery/battle-browser/settled-fold-9.png) · [主池、边池及退款](delivery/battle-settlement-browser/side-pot-6-settlement-details.png)

## Android 15 断网模拟器

[升级前 v11 牌桌](android/prepare-v111-1796694149203/original-table.png) · [最终正式包首页](android/release-v111-1796696074911/release-home.png) · [安装与冷启动](android/release-v111-1796696074911/runtime.json)

下列截图来自最终 debug-5 原生 WebView，通过 adb 截取系统画面。机器人运行真实本地策略，界面与 release-3 的 Web 资源逐项相同。

| 过程 | 实测画面 |
|---|---|
| 身份与大厅 | [升级后首页](android/replay-v111-1796696010119/home.png) · [离桌后大厅](android/replay-v111-1796696010119/lobby.png) |
| 六人训练 | [玩家回合](android/replay-v111-1796696010119/training-6.png) · [结算首屏](android/replay-v111-1796696010119/training-settled.png) · [本手复盘](android/replay-v111-1796696010119/review.png) · [从起点重打](android/replay-v111-1796696010119/practice.png) |
| 九人挑战 | [玩家回合](android/replay-v111-1796696010119/challenge-9.png) · [规则结算](android/replay-v111-1796696010119/challenge-settled.png) |

[查看设备交互与耗时](android/replay-v111-1796696010119/runtime.json)
