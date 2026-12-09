# 德扑训练营 v11.2 验收报告

2026-12-08 · Windows 11 x64 · Node.js 24.16.0 · Edge 158.0.4370.61 · Android 15 API 35

**已通过本轮离线交付检查。** 发布版本为 11.2，构建编号为 13。桌面版完整解压后打开 index.html，Android 安装 release 包。升级请保留原浏览器配置及目录，或在 Android 上同签名覆盖安装。卸载会清除本机数据。

[安装与使用](../../docs/USER_GUIDE.md) · [逐文件清单和脚本日志](IMPLEMENTATION.md) · [前后截图](SCREENSHOTS.md) · [交付包校验](artifacts.json)

## 1　变更范围

起点为 main 分支 af13d6021ee4271979651d338eb3decc3af3435a，已有 135 条未提交状态。保留原有修改，未提交、切换分支或重置。使用 [Git 状态](baseline-git.txt)和 [244 个文件的工作区摘要](baseline-files.json)核对，未用 HEAD 代替用户已有内容。

共涉及 49 个源码、测试、工具及文档文件，其中新增 4 个。与 v11.1 桌面包逐文件比较，129 个 Web 资源中 13 个展示层文件变化，116 个保持相同。牌局引擎、AI、账本与存储、翻前教学表、题库、评分、权益计算、河牌求解器、独立评估器、解读计算和缓存均未改动。Android 修改版本声明，沿用包名、证书与原生存储。[变更前后 SHA-256](changes.json)

## 2　任务实施

| 顺序 | 完成内容 | 验证依据 |
|---|---|---|
| T0 | 审计工作区、运行原版测试、校验 v11.1 桌面包并保存 9 张原图和两套实际求解摘要 | [基线](baseline.log) · [原始数据](before/result.json) |
| T1 | 桌心及读屏只保留一个总底池，明细独立。翻前按 BB 或已有加注倍数，翻后按池比例。滑块、输入和投入预览联动，全下保持确认 | [金额与引擎](t1.log) · [四条街与明细](supplement/ui-v2-battle/acceptance.json) |
| T2 | 特训按翻前教学、单次加注池、3Bet 池分类，逐层选择章节、视角、街道和练习方式。无题街道禁用 | [单元明细](delivery/v112-map/coverage.json) |
| T3 | 大厅仅有一个首要操作。两类轮次按开始时间排序，次要一轮保留为文字链接。压缩进度，保留错题、记录、收藏、弱项和河牌入口 | [双轮恢复](delivery/v112-hub/log.txt) · [跨窗口恢复](delivery/ui-v2-training-resume/resume-cross-window.json) |
| T4 | 去掉教学条件长文和对应 DOM 写入，保留边界提示、中文位置、位置图、矩阵、理由和练习入口 | [逐格核验](delivery/preflop-library-browser/log.txt) · [来源及假设](../../docs/GTO_DATA.md) |
| T5 | 默认显示两种模型、牌面、底池、筹码和开始计算。范围、下注树与预算合并。技术数值和详细范围折叠，明确区分最高 EV 与最高频率 | [河牌浏览器记录](delivery/river-v11-browser/research.json) |
| T6 | 运行全套回归、两版桌面升级、WebView 交互与正式包冷启动，核对三个离线包及文档 | [桌面记录](desktop-checks.json) · [设备记录](device-checks.json) |

v11 的 T0～T7 历史实施和验收另存于 [v11 实施记录](../v11/IMPLEMENTATION.md)和 [v11 验收](../v11/VALIDATION.md)。本轮直接基于工作区已存在的 v11.1 继续，保留其对战、复盘与本地头像行为。

## 3　界面对比

[全部对照及五种尺寸](SCREENSHOTS.md)包含 9 张原版截图、66 张新版截图和 18 张 Android 截图。对战截图以隔离环境中的跟注、过牌脚本进入所需街道。真实引擎负责发牌、合法动作及结算。截图的随机发牌不用于判断策略是否一致。

| 界面 | 修改前 | 修改后 |
|---|---|---|
| 翻后下注 | [原页](before/flop-raise-390.png) | [三种尺度](verified-screens/flop-raise-390.png) |
| 特训地图 | [原页](before/map-390.png) | [分类](verified-screens/map-390.png) · [练习方式](verified-screens/unit-390.png) |
| 练习首页 | [原页](before/hub-390.png) | [新用户](verified-screens/hub-390.png) · [双轮](delivery/v112-hub/scenario-latest.png) |
| 翻前教学 | [原页](before/matrix-390.png) | [矩阵](verified-screens/matrix-390.png) · [详情](verified-screens/matrix-bottom-390.png) |
| 河牌研究 | [输入](before/river-input-390.png) · [结果](before/river-result-390.png) | [输入](verified-screens/river-input-390.png) · [结果](verified-screens/river-result-390.png) · [详细分析](verified-screens/river-details-390.png) |

## 4　底池、加注及资金

翻后跟注后底池为 `view.pot + legal.callAmount`。本街目标为 `currentBet + round(跟注后底池 × 比例)`，取整用整数运算，半筹码向上取整。将目标夹在合法最小与最大值之间并去重。实际追加为目标减去自己本街已投，剩余筹码再扣这次追加。精确输入只接受合法整数。

- 底池 100、当前最高投入 20、自己已投 5、待跟 15 时，基数是 115。三档分别到 58、78、135。半池追加 73，原剩 195 变为 122。上下限改为 80 和 110 时仅保留两个金额。唯一可全下到 32 时只显示一档。大盲 2 的首次开池对应 4、5、6、8。
- 滑块拖动和键盘步长按合法区间约 200 个刻度调整，输入框能保留刻度外精确值。拖至最大后也须点击动作并确认。验证过连续修改、失效确认、取消、无加注权及全下跟注。[操作日志](delivery/battle-action-browser/log.txt)
- 六人训练桌和九人挑战桌的半池操作核对了正式账本。六人桌翻牌底池 22、待跟 2、目标 14。九人桌底池 34、待跟 2、目标 20。六人和九人桌的四条街均打开明细核对过中央金额与读屏标签。
- 200、50、120 三方全下，总投入 370。主池 150，边池 140，未跟注退款 80，合计 370。背景切换未重复派彩。原引擎的 2,000 局随机种子测试及独立三池测试通过。[分池与退款](settlement/battle-settlement-browser.json) · [实图](settlement/side-pot-6-settlement-details.png)

## 5　题库、教学和原记录

特训保留翻前 1 章、单次加注池 6 章、3Bet 池 5 章。11 个翻后章节 × 2 个视角 × 3 条街共 66 个单元，逐层进入后读取 3,403 道不同题目。按原题库口径，2,621 道可按 EV 评分，782 道仅供参考。翻后仍为受限双人模型，未构造六人或九人标准翻后来源。[覆盖清单](../scenario-training/COVERAGE.md) · [去重及边界测试](supplement/scenario-cases-browser/cases.json)

GTO 页保留六人 35 个、九人 80 个教学局面，合计 115 × 169 = 19,435 格。定性分档不提供求解频率或 EV。九人桌支持查表，原六人练习范围不变。[逐节点来源和边界牌](../preflop-v11/TEACHING_COVERAGE.md)

桌面使用隔离配置，分别从 [v10](upgrade-v10/upgrade.json) 和 [v11.1](upgrade/upgrade.json) 在同一目录升级到本次 ZIP。姓名、账户与活动牌局、牌局历史、翻前进度、场景进度和收藏、权益记录、检查点、旧导入共 8 组摘要逐项相等。旧版没有头像时回退默认，已有 ace 头像保留。v11.1 的两轮已答反馈可分别恢复，升级前暂停的河牌计算续算达标。账本样本与导入测试数据均为隔离测试资料。

## 6　河牌前后核对

从原版和新版桌面包的实际运行结果读取策略与独立评估，对所有历史路径下的具体手牌计算解读。两套模型分别逐项比较输入、算法、目标、迭代次数、实际误差、双方根 EV 和策略、评估、解读的完整 JSON 摘要。三个 SHA-256 均逐模型一致，未依靠界面舍入值判断。[原版数据](before/result.json) · [新版数据](verified-screens/result.json)

| 模型 | 迭代 | 误差占起始底池 | OOP / IP 根 EV，筹码 | 信息集 |
|---|---:|---:|---|---:|
| 等权 | 1,024 | 0.09855470% | 61.32895250 / 38.67104750 | 64 |
| 非等权 | 2,048 | 0.06559253% | 62.23847739 / 37.76152261 | 64 |

算法均为 simultaneous-dcfr-v1，目标为 0.1%。验证了行动柱与原始表一致、面对 50 下注时 50 ÷ 200 = 25% 的跟注门槛、条件回应、权重、牌张阻挡、不可达、预算未达标、暂停、取消与刷新续算。不可达手牌不显示推荐，缺值显示「—」。[牌局导入研究](delivery/battle-river-browser/battle-river-browser.json)确认未覆盖正式账本与独立检查点。

## 7　执行结果与复测说明

| 检查 | 最终结果 |
|---|---|
| Node | 变更前 [202/202](baseline.log)，变更后 [202/202](core.log)，无跳过。对战定向 [21 项](t1.log)，翻前定向 [8 项](t4.log) |
| 浏览器与数据库 | [28 个脚本入口](IMPLEMENTATION.md)最终退出码均为 0，含离线截图和 IndexedDB 专项。另做上述 2 次升级。IndexedDB 的 [10 项](database.log)含 9 项已在全量中覆盖的测试，不重复累加 |
| 桌面布局 | [60 组](layout-check/battle-layout-browser/battle-layout-browser.json)覆盖 15 种视口、两种人数和两种模式。320×740、360×800、390×844、470×2047、1366×768 额外检查加注时牌面可见及按钮命中。其他页面记录 56 组宽度检查，5 种视口另测矩阵和更多训练滚动到底后的 10 个入口，均在底栏上方且可点击 |
| 原位覆盖 | [v11.1 样本](android/prepare-v112-1796722103468/runtime.json)保留 15 手累计记录、未完成对局、头像、收藏、权益、旧导入与检查点。原位升级后及交互结束时摘要均相同 |
| WebView | [调试包记录](android/check-v112-1796722291561/runtime.json)覆盖 14 个页面状态和 23 次触控。Android 15 x86_64、API 35、WebView 124.0.6367.219，视口 480×728。系统数字键盘打开后输入框在 y=232～276，可视高度 391，焦点和点击命中正常。原生下拉框只有两种预设。切换非等权后实际迭代 2,048 次，显示 0.0656%，详细区未展开时已生成 169 格和 3 行行动 |
| 正式 APK | [覆盖安装与冷启动](android/release-v112-1796722337345/runtime.json)通过。安装后摘要匹配、无 INTERNET 权限、不可调试、无默认网络。系统无障碍树确认原姓名与两个研究入口。[正式包首页](android/release-v112-1796722337345/release-home.png) |

首轮有四项浏览器脚本失败，保留了全部记录。布局检查最初要求只读牌面接收指针，改为检查可见边界、牌桌区域与相交面积，按钮仍检查实际命中。结算脚本原来假设拖到最大立即弹窗，改为先断言未弹窗，再点击提交。长昵称脚本改为同时核对省略显示、边界、完整 title 和读屏名称。翻前位置断言与已有中文提示对齐，分别核对先行动和有位置后行动。四项复测通过。

模拟器冷启动超出首次等待时限，继续等待原实例并确认离线。首次覆盖安装成功并通过数据比对，随后 [Android System UI 无响应](android/check-v112-1796722163663/raise.png)，[键盘检查超时](android/check-v112-1796722163663/runtime.json)。在系统弹窗选择等待后，用同一调试包重新冷启动，全程通过。测试结束后恢复原输入法设置并正常关闭专用模拟器。未连接个人设备。

### 复现

在项目根目录按[开发指南](../../docs/DEVELOPMENT.md)设置 Edge、Playwright、Python 及 Android 工具路径。浏览器套件使用独立配置，存储故障用例单独加载项目模块。报告中的脚本名可在 tests 目录找到。复测用新输出目录，不覆盖已交付证据。

```powershell
node --test tests/battle-engine.test.cjs tests/battle-tables.test.cjs tests/battle-presentation.test.cjs
node --test tests/preflop*.test.cjs
node --test tests/*.test.cjs
python tools/scenario_desktop.py
python tools/build_android.py --edition strategy --mode debug --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
python tools/build_android.py --edition strategy --mode release --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
$env:POKER_ENTRY="$PWD/.work/v112/ship/index.html"
$env:POKER_REPORT_DIR="$PWD/.work/recheck/map"
node tests/v112-map.cjs
$env:POKER_BATTLE_DB_BROWSER="1"
node --test tests/battle-session.test.cjs
python tools/report-v112.py
```

设备测试仅用于持有相应旧版样本的专用模拟器。依次调用 `node tests/android-emulator.cjs`，使用 `--serial emulator-5632 --avd RiverNotes_V11_1207 --adb .work/toolchain/android-sdk/platform-tools/adb.exe`，分别搭配 `--prepare-v112 --apk dist/poker-strategy-android-v12-debug-5.apk`、`--check-v112 --apk dist/poker-strategy-android-v13-debug.apk` 和 `--release-v112 --apk dist/poker-strategy-android-v13-release.apk`。本次已升到 13，重新准备时需另有原始旧版测试环境。

## 8　发布物

目录为 `D:\Agent project\Poker\dist`。包名 org.rivernotes.poker，最低 API 28，目标 API 35。两个 APK 与上版共用证书，证书 SHA-256 为 `9dfd897a34aa6e9247393a5e961d31b26179143edba8967c842a731bf29dbdf9`。分别回读三个包，129 个资源的文件名和每个文件的摘要均与清单和源码一致。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| [Android 正式 APK](../../dist/poker-strategy-android-v13-release.apk) | 995385 | `e9826832337f65074093d6bf93fa07b439e7ed2ae3d1c3ec7c72f1e568fe4f4d` |
| [桌面 ZIP](../../dist/poker-scenario-desktop-v13.zip) | 935706 | `488d3ac655e4bfa55a5a45ab292d6e961294c3e1150b2b06297714d4a4ebed4b` |
| [Android 调试 APK](../../dist/poker-strategy-android-v13-debug.apk) | 995385 | `39c35ba07fd9843799cccc6eaf36399bee3679b3070f808f1cf06a936121de8c` |

[正式包清单](../android-build-strategy-v13-release.json) · [调试包清单](../android-build-strategy-v13-debug.json) · [桌面清单](../desktop-scenario-v13.json) · [签名与构建日志](release.log)

[截图索引](SCREENSHOTS.md)仍可直接查看。历史合集 `poker-v11.2-screenshots.zip` 含索引和 101 张原图，本机已缺少该 ZIP。以下为交付时记录。文件大小为 6,440,106 字节，SHA-256 为 `ab4c18284d148109c5062cfbbc592c0112354652714650a12705defd3192e99d`。

## 9　范围和限制

本轮要求的 T0～T6 均已完成。未测试实体手机、API 28 运行环境、其他厂商 WebView 或其他桌面浏览器。详细交互在同资产的调试 APK 上执行，正式包独立验证安装、权限、摘要和离线冷启动。前后数值逐项比对覆盖两套固定研究预设，不外推至所有自定义模型。头像仍限内置选项，未实施 v11 规格中可选的 T8 本地相册上传。
