# 德扑训练营 v11 验收报告

2026-12-07 · [实施记录](IMPLEMENTATION.md) · [截图索引](SCREENSHOTS.md) · [教学覆盖与边界牌](../preflop-v11/TEACHING_COVERAGE.md) · [用户手册](../../docs/USER_GUIDE.md)

## 发布文件

当时交付的是 **-3 修订包**。首批 v11 在 Android 头像保存后立即强制停止时发生过一次选择丢失，首批证据仅作诊断对照。下表保留历史文件名和校验值，本机已无这三个交付包。现行安装入口见[项目首页](../../README.md#开始使用)。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| Android release `poker-strategy-android-v11-release-3.apk` | 991289 | `6549efb89a24dac61391e78877a309d8710d6f1add72f0819c2351789c778a16` |
| Android debug `poker-strategy-android-v11-debug-3.apk` | 991289 | `b8a5cfa27e6b871416d4f842bc71c4cdedd12eb84aa74684c58c2c3e39f0fa02` |
| 桌面 ZIP `poker-scenario-desktop-v11-3.zip` | 931853 | `f484e59058153055273813777905f7ed70b2032fd879e6eedff491bdf499ba19` |

两个 APK 均为 org.rivernotes.poker 11.0，versionCode 11，minSdk 28，targetSdk 35。release 不可调试，debug 可调试。使用原有本机证书，证书 SHA-256 与 v10-debug-3 相同，为 `9dfd897a34aa6e9247393a5e961d31b26179143edba8967c842a731bf29dbdf9`。构建工具校验包名、版本、签名、调试标记和资源。另行读取三个压缩包，逐项比较 129 个 Web 资源与源码、清单和 Android 白名单，全部一致。首批到 -2 增加 Android 原生头像同步提交。-2 到 -3 仅变更 battle/style.css，解决 480×728 WebView 的操作区首屏显示。

[文件复核](artifacts.json) · [release 清单](../android-build-strategy-v11-release-3.json) · [debug 清单](../android-build-strategy-v11-debug-3.json) · [ZIP 清单](../desktop-scenario-v11-3.json) · [签名日志](release-build-3.log)

## 基线与单元结果

| 检查 | 实测 | 证据 |
|---|---|---|
| T0 当前工作区 | main 有未提交改动。Node 24.16.0 基线 187 通过，0 失败，0 跳过 | [Git](baseline-git.txt) · [测试](baseline-tests.txt) · [五页截图](baseline/) |
| T1 翻前数据 | 30 项定向检查通过。原六人 35、九人 9 节点的元数据、尺度和 44×169 个逐牌结果与开始前的摘要一致 | [原始摘要](preflop-v10.json) · [测试](teaching-tests.txt) |
| T1 全量覆盖 | 六人 5+15+15，九人 8+36+36。共 115×169＝19,435 条，含未开池。每节点以 1,326 个物理组合核对 | [覆盖报告](../preflop-v11/TEACHING_COVERAGE.md) |
| T3 对战 | 74 项定向测试通过。盲注、买入、补码、各模式、资金、底池、机器人与复盘 | [对战测试](battle-unit.log) |
| T5 河牌 | 27 项定向测试通过。覆盖阻挡、权重、零到达、缺值、近似并列、真实多尺度频率和 EV 基准 | [河牌测试](river/core.txt) |
| T7 最终全套 | **194 通过，0 失败，0 跳过**。包含头像存储、原生提交失败与旧姓名精确契约。release 构建再执行一遍 | [全套日志](core.log) · [构建门禁](../android-build-strategy-v11-release-3.json) |

各定向集合存在交集，不累加为总数。教学为定性规则，未做外部专家或专业 solver 验证。九人练习未开放。

## 离线 Edge 浏览器

Edge 158.0.4370.61，Playwright 独立配置，离线上下文。完整解压最终 ZIP 到 .work/v11-ui/verified，从 file:// 打开。以下八组均返回 0，详见[退出码](verified/exits.txt)。主要验收尺寸为 320×640、360×780、390×844、430×932、1366×768，另有更短和更宽视口。各套件实际尺寸见对应日志。

| 最终 ZIP 测试 | 核验内容 | 证据 |
|---|---|---|
| product-browser | 首页两张研究卡直达权益与河牌，固定模式，玩练学、底栏、用户名、双窗口过期交易、短买入、备份直达 | [结果](verified/product-browser/product-browser.json) |
| preflop-library-browser | 五尺寸、两种桌型完整矩阵，位置触区无重叠，方向键和 Enter，AA、AKs、AKo、72o、22、A2s。遍历 115 局面所有格子与教学库比对，旧链接降级 | [结果](verified/preflop-library-browser/result.log) |
| battle-layout-browser | 12 个视口 × 2 种桌型 × 2 种模式，含 480×728，首屏、控件点击、下注对齐和防重复交易 | [布局](verified/battle-layout-browser/battle-layout-browser.json) |
| battle-browser | 两桌型弃牌，首次结算读取故意返回空，保留桌面、禁止下一手、重试不重复记账，公开牌与记录一致。重打含自选头像，历史与正式筹码不变 | [结果](verified/battle-browser/battle-browser.json) |
| battle-settlement-browser | 真实命令与隔离筹码样本。主池 150、边池 140、退款 80，分配后手中余额 0，桌面显示已分配 290。动画与后台切换、整手复盘、重载 | [结果](verified/battle-settlement-browser/battle-settlement-browser.json) |
| river-v11-browser | 6 个场景。预设、花色阻挡、条件回应、过期输入、预算、暂停、取消、恢复与重启，频率条与原表逐行一致。起始 100、下注 50、跟注 50 的门槛实测 25% | [结果](verified/river-v11-browser/research.json) |
| v11-avatar-browser | 6/9 两种活跃桌。九张图解码、取消、Escape 与焦点、写失败重试、三页面同步、原牌桌节点与机器人不变、关闭浏览器再打开、恢复默认 | [结果](verified/v11-avatar-browser/result.log) |
| v11-upgrade-browser | v10-3 ZIP → 最终 v11-3 ZIP，同一隔离配置关闭再打开。姓名、账户及九人活动局、已结算历史、翻前进度、场景及收藏、权益、64 轮检查点、原导入库 8 组 SHA-256 一致。默认头像与场次映射正确 | [前后摘要](verified/v11-upgrade-browser/upgrade.json) |

在 -2 包上另做的故障注入测试通过。拒绝 IndexedDB 与个人偏好读取后，两张研究卡仍可导航。损坏图片退回可解码的 hero。[日志](final/fallback.log)

### 补充回归

下列检查在工作区或首批 ZIP 执行，分别保留证据。最终包另跑上表八组。机器人固定策略、模拟低余额、存储故障与合成导入数据只用于隔离测试。

- [矩阵触控与旧导入库](study/study.json)覆盖 320 px 下全部 169 格触控，保留原公共案例与导入语义。[玩练学](play-learn-final/play-learn-browser.json)通过 15 项交互与 15 组布局，含十题提交、练习续接与错题复练。
- [布局](verified/battle-layout-browser/battle-layout-browser.json)覆盖 48 个尺寸、模式和桌型组合，含加注编辑和旧窗口确认。[几何检查](ui-v2-battle/acceptance.json)另有 8 组坐标及 7 组 DOM，最小实测间距 6 px。[操作](offline/battle-action-browser/battle-action-browser.json)通过 6 个场景。[资金](offline/battle-cashflow-browser/battle-cashflow-browser.json)核对补码、重新买入和退桌。
- [本机河牌专题](river/local-river-browser.json)通过 8 项检查，含三个模型、真实 worker、缓存中断、练习、未达标预算与取消。研究页以河牌起点筹码为基准，学习页按当前增量换算 BB。整体误差不当作逐动作置信区间。
- [场景存储](scenario-storage-browser/storage-browser.json)核对旧标签页、回滚与重启。[备份恢复](learning-backup-browser/validation.log)通过实际 JSON 下载、干净档恢复、重复和损坏文件、2,400 条本机局面检索。旧脚本导航和下载等待超时已调整后重跑，未改备份 schema。

## Android

使用专用 RiverNotes_V11_1207，emulator-5632，Android 15 API 35 x86_64，WebView Chrome 124.0.6367.219。系统报告无默认网络。真实安装使用 adb install -r，不卸载、不清数据。

1. [v10 取样](android/prepare-v11-1796650529238/runtime.json)在隔离模拟器写入用户名、账户和未结束的第二手、第一手历史、已答并收藏的场景、已保存权益、6 轮真实河牌检查点及显式标记的合成导入样本。[样本摘要](android/v10-sample.json)
2. [首次覆盖记录](android/v11-1796650675816/runtime.json)中，v10-debug-3 → 首批 v11 debug 的 7 组摘要一致，首页默认头像正确，九人选择、翻前权益和检查点续算通过。之后立即强停出现头像未恢复，故该轮整体失败。[原包诊断复跑](android/v11-1796650812798/runtime.json)首次读回 hero，重选 ace 后停留 2 秒再强停可恢复，六人训练、九人挑战与复盘通过。
3. 修订版改为原生独立偏好同步提交。设备沿用上述应用数据，首次到 -2 的两步升级与桌面 ZIP 的直接升级分开记录。[首次 -2 强停复核](android/v11-recheck-1796651312124/runtime.json)的 moon、crown 和 hero 保存后均立即强停且冷启动匹配。该轮及[第二次 -2 复核](android/v11-recheck-1796651407095/runtime.json)随后均在河牌页调用 BattleStore 时报测试错误。测试脚本现已改为先导航回首页再读取对战数据。
4. [最终 debug-3 设备复验](android/v11-recheck-1796652739243/runtime.json) **9 项通过，0 失败**，包含设备身份检查。已安装 APK 摘要与交付文件一致。WebView 未记录外部请求或脚本异常。点击保存后不加等待即请求强停，moon、crown 和默认 hero 的原生值、重启读值与首页图片均一致，账户和活动局不变。三次强停命令耗时分别为 279、22,509、1,091 ms，不能据此推断毫秒级掉电保障。Android 返回键取消、保存 ace、恢复原桌和机器人头像核对通过。
5. 同轮切换六人与九人矩阵并查看不可达手牌，读取历史权益并完成计算。河牌实算 1,024 轮，页面显示已达标，误差 0.0986%，范围 169 格。480×728 WebView 在滚动位置 0 时，[六人训练](android/v11-recheck-1796652739243/active-6.png)和[九人挑战](android/v11-recheck-1796652739243/active-9.png)操作按钮底边分别为 609、709 px。两桌结算均只新增一条历史，最终牌桌保留，详情下置，可进入复盘并返回。
6. [最终 release-3 复验](android/release-v11-1796653097885/runtime.json) **2 项通过，0 失败**，包含离线设备身份检查。从 debug-3 原位更新，安装后 APK 的 SHA-256 与正式包一致，未启用调试。强停后冷启动，通过 UIAutomator 读取到旧用户名和两个研究入口。[正式版首页](android/release-v11-1796653097885/release-home.png)

本次 Android 路径为 v10-debug-3 → 首批 v11 debug → debug-2 → debug-3 → release-3。未另测 v10 直接安装 release-3。交互回归在 debug WebView 完成，正式包仅做上述安装与启动检查。

## 复验命令

在项目根目录使用开发指南所列本机 Playwright、Edge、JDK 17 和 SDK 35。运行时本机 Python 通过 Codex 配套解释器调用。打包器遇到同名文件会自动追加序号，复核脚本固定指向本次交付文件。

```powershell
node --test tests/*.test.cjs
node tools/preflop-coverage.cjs
python tools/scenario_desktop.py
python tools/build_android.py --edition strategy --mode debug --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
python tools/build_android.py --edition strategy --mode release --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
python reports/v11/verify_packages.py
$env:POKER_ENTRY = "$PWD/.work/v11-ui/verified/index.html"
foreach ($suite in "battle-layout-browser","v11-avatar-browser","product-browser","preflop-library-browser","battle-browser","battle-settlement-browser","river-v11-browser","v11-fallback-browser") {
    $env:POKER_REPORT_DIR = "$PWD/.work/retest/$suite"
    node "tests/$suite.cjs"
    if ($LASTEXITCODE) { throw $suite }
}
$env:POKER_REPORT_DIR = "$PWD/.work/retest/upgrade"
node tests/v11-upgrade-browser.cjs both dist/poker-scenario-desktop-v11-3.zip
```

复现 Android 需要项目专用的隔离测试机与新样本目录。脚本校验名称、序列号和启动标记。原样本记录不可重复覆盖。首批 v11 APK 留作升级过程的验证输入。

```powershell
$deviceArgs = @('--serial','emulator-5632','--avd','RiverNotes_V11_1207','--adb','.work/toolchain/android-sdk/platform-tools/adb.exe')
node tests/android-emulator.cjs --prepare-v11 --apk dist/poker-strategy-android-v10-debug-3.apk @deviceArgs
node tests/android-emulator.cjs --v11 --apk dist/poker-strategy-android-v11-debug.apk @deviceArgs
node tests/android-emulator.cjs --v11-recheck --apk dist/poker-strategy-android-v11-debug-3.apk @deviceArgs
node tests/android-emulator.cjs --release-v11 --apk dist/poker-strategy-android-v11-release-3.apk @deviceArgs
```

## 范围与限制

测试使用隔离样本，从未接触个人浏览器资料、真实玩家数据库或物理手机。Android 9 / API 28 仅核对 minSdk，未实机验证。未验证其他 Android 系统、厂商 WebView 及其他桌面浏览器。未做 P1 本机图片导入。备份不含用户名、头像、对战账本、场景收藏、旧导入和本机河牌缓存。
