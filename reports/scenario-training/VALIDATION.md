# 德扑训练营 v10 场景验收 · 2026-12-04

## 实际范围

首页「练 → 进入特训」可用。翻前教学保留 35 节点，5 个公开案例单列。翻后题是 134 个自定义双人受限模型的平均策略，起始 20 BB。所有模型都通过完整支持上的最佳应对检查，最大可利用度 0.019474217 BB/手。未验证标准六人或九人来源，标准来源 0/66。课程关系与来源桌型独立。25 个主题在全库均有数据，具体分布见 [逐格覆盖](COVERAGE.md)。

| 街道 | 单元 | 独特题 | 可评 EV | 单元最少题 | 最少类别 | 最少纹理 |
|---|---:|---:|---:|---:|---:|---:|
| 翻牌 | 22 | 1,245 | 965 | 42 | 4 | 8 |
| 转牌 | 22 | 901 | 532 | 22 | 3 | 6 |
| 河牌 | 22 | 1,257 | 1,124 | 39 | 5 | 4 |
| 全部 | 66 | 3,403 | 2,621 | 22 | 3 | 4 |

782 题仅作频率及参考价值对照，局部质量不足时不判错。固定后续策略 Q 的舍入误差与均衡误差分别处理。全部 7,176 个原始动作已由整数算术复核。见 [数学依据](MATH.md)、[复算摘要](fixed-policy-audit.json)、[输入和质量](quality.json)。

## 产物和运行证据

下表为 v10 验收时记录的文件名和摘要，本机已无这三个交付包。清单及原验收证据仍在，现行安装入口见[项目首页](../../README.md#开始使用)。

桌面 ZIP 完整解压，打开 index.html。Android 使用 org.rivernotes.poker，versionCode 10，versionName 10.0。沿用开发证书，release 未启用应用调试。桌面、debug-2 与 release 的 118 项 Web 资产摘要一致，APK 和 ZIP 逐文件回读，含 33 个按对抗和街道加载的题块和索引。

| 文件与清单 | SHA-256 |
|---|---|
| 桌面 ZIP `poker-scenario-desktop-v10.zip` · [清单](../desktop-scenario-v10.json) | `ec487fe7388fbc90b0b82b1cf91b171337de140a73982435f612013894849f5a` |
| Android release `poker-strategy-android-v10-release.apk` · [清单](../android-build-strategy-v10-release.json) | `bd6dbfa04607e7657ff1da7a413a24e991370bc229091522ed43814e55f0f338` |
| 设备测试 debug `poker-strategy-android-v10-debug-2.apk` · [清单](../android-build-strategy-v10-debug-2.json) | `3f237ec3e43b805a349b7a3c23fbcfe337c36d11a5d69cfe6e308561b3c06452` |

- [核心测试](core.tap) 共 187 项，187 通过，0 跳过。release 构建再次运行全套测试。未改动对战策略。
- [Edge 离线点击](ui/browser.json) 在 Edge 158.0.4370.45 使用隔离配置。地图、章节、动作、反馈和频率在 320、390、430、768、1366 五档共 25 个实测点无横向溢出，主控件中心命中且宽高至少 44 CSS 像素。10 次键盘提交到反馈可见为 28～42 ms。[全库加载和边界](ui/cases.json) 遍历 66 单元，单次单元查询最长约 297 ms，含首次加载。缺 EV 仅在测试页模拟。另有 [旧河牌专题回归](local-river-browser.json)。
- [并发与重启](storage-browser.json) 双页面抢答只有一份成功，旧页拒绝。排入写入后主动中止事务，状态未变。关闭再启动浏览器，冻结题目及答案和第 4 题游标一致。真实用户配置未参与测试。
- [Android debug 实测](android/runtime.json) 在新建的离线 Android 15 API 35 x86_64 AVD 执行。首次启动超出四分钟后继续等待。首次截图受模拟器 System UI 无响应弹窗遮挡，见 [初次截图](android/first-system-dialog.png)。选择等待后重新测试，截图前确认无弹窗。三次触控至反馈检测耗时 236、241、230 ms，包含自动化通信。强停再开恢复同一题 ID，未增加答题事件。无外部请求或 WebView 异常。
- [release 覆盖安装](android/release.json) 在同一离线模拟器以 release 覆盖 debug，校验安装后 APK 字节摘要、调试标记和网络权限。用屏幕点击进入并人工核对 [强停恢复](android/resumed.png) 与 [release 续练](android/release-question.png)，均为第 4/10 题，手牌 6♠5♠，公共牌 K♠8♦3♣，待跟 17.5 BB。没有物理真机、其他 Android 版本、不同系统字体缩放或现有用户 v9 原地升级测试。
- [手机地图](ui/map.png) · [章节](ui/chapter.png) · [动作](ui/action.png) · [频率](ui/frequency.png) · [混合反馈](ui/mixed.png) · [加注反馈](ui/raise.png) · [缺范围](ui/missing.png) · [续练](ui/resume.png)

## AC-01～AC-38 逐项结论

下表的通过只限上述配置、声明的模型和测试范围。测试文件位于项目 tests 目录。

| 项 | 结论 | 证据与边界 |
|---|---|---|
| AC-01 | 通过 | scenario-data.test.cjs 断言 1+6+5，离线点击核对 12 章 |
| AC-02 | 通过 | 同上，逐组核对 IP、OOP、开池方与最后主动方 |
| AC-03 | 通过 | 固定清单 60+6，ui/browser.json 核对六人不含 LJ，九人对应 LJ |
| AC-04 | 通过 | ui/action.png、android/question.png 含两手筹码、底池、公共牌、英雄手牌及历史 |
| AC-05 | 通过 | coverage.json、scenario-audit.cjs 逐节点回放，T08、R07 来自补充树 |
| AC-06 | 通过 | ui/cases.json 覆盖无人下注、面对下注、面对全下 |
| AC-07 | 通过 | scenario-browser.cjs 核对方向标签、tooltip、ARIA 和反馈。旧河牌专题按合组 EV 练习 |
| AC-08 | 通过 | ui/raise.png 保留已发生下注与跟注成本，quality.json 保留内部行动树 |
| AC-09 | 通过 | ui/browser.json 单次提交即反馈，不代选尺寸续打 |
| AC-10 | 通过 | battle-engine.test.cjs 短加注、重开、退款，scenario-river.test.cjs 与 ui/cases.json 核对全下仅弃跟 |
| AC-11 | 通过 | 题面无答案、底牌样本或未来牌，按钮同样式。未提供提示功能，事件 hinted 为 false |
| AC-12 | 通过 | scenario-state.test.cjs、ui/case-mixed.png 和 ui/mixed.png 检查混合、零频等价与残余 |
| AC-13 | 通过 | scenario-state.test.cjs 检查加注频率 0.5、条件 EV 2.4、缺值和零权重 |
| AC-14 | 通过 | 同一测试使用两个精确组合的反例，第二组合强制加注损失 5 |
| AC-15 | 通过 | 同上，三等分并列最优，滑条、超额、合计和提交见 ui/browser.json |
| AC-16 | 通过 | grading.js、local-river.test.cjs、ui/case-missing.png 区分缺值、零、未到达、限制与预算 |
| AC-17 | 通过 | scenario-browser.cjs 核对六项身份、反馈表与学习表一致，返回事件不增加 |
| AC-18 | 通过 | scenario-data.test.cjs、local-river.test.cjs。完整模型哈希，查表不接收对手暗牌 |
| AC-19 | 通过 | ui/map.png、ui/mixed.png、IMPLEMENTATION.md 区分教学、公开与受限解。未引入固定对手结果 |
| AC-20 | 通过 | M1 初版 1,245 题，补充后三枪防守加入 12 题。22 单元最少 39 题 |
| AC-21 | 通过 | M2 66 单元 3,403 题。独特性、纹理、类别由 scenario-data.test.cjs 逐格复核 |
| AC-22 | 通过 | scenario-streets.cjs、scenario-lines.cjs、scenario-evaluate.test.cjs、MATH.md |
| AC-23 | 通过 | quality.json 保存迭代、检查点、指纹与终止原因，scenario-river.test.cjs 证明超预算拒绝发布 |
| AC-24 | 通过 | scenario-river.test.cjs 极化博弈，scenario-evaluate.test.cjs 信息集与完整后街，fixed-policy-audit.json |
| AC-25 | 通过 | 逐题固定策略数值界、漂移、到达和残余判定。根误差不作局部界 |
| AC-26 | 通过 | ui/raise.png、ui/frequency-result.png，依据可展开 |
| AC-27 | 通过 | scenario-state.test.cjs 和 storage-browser.json 检查跳过、重复、并发及错误提交 |
| AC-28 | 通过 | storage-browser.json、android/runtime.json、android/release-question.png |
| AC-29 | 通过 | training.test.cjs、learning-backup.test.cjs 和字节不变断言，版本隔离见 scenario-state.test.cjs |
| AC-30 | 通过 | syllabus.json 固定分母，coverage.json 分列来源，动作与频率各自统计 |
| AC-31 | 通过 | scenario-state.test.cjs 复习不改首答，记录保留当时快照，模型失效不重判 |
| AC-32 | 通过（限本地题包） | scenario-exchange.cjs 导出再导入 3,403 题，scenario-data.test.cjs 篡改金额、历史、手牌、频率或引用不改已发布索引。无任意第三方格式导入 |
| AC-33 | 通过 | scenario-data.test.cjs、scenario-evaluate.test.cjs 拒绝第三人和空联合范围。模型记录弃牌者与联合分布假设 |
| AC-34 | 通过 | 断网 Edge、Android debug 完整闭环，release 已验启动和续练 |
| AC-35 | 通过 | ui/browser.json 五档主控件命中、溢出与键盘测试，Android 截图复查。未逐一遍历全部系统辅助功能设置 |
| AC-36 | 通过 | storage-browser.json 对比对战账户、钱包、手数、牌堆及 RNG |
| AC-37 | 通过 | 正式题只由三批求解生成，测试缺值与解析数据独立。复现命令见 IMPLEMENTATION.md |
| AC-38 | 通过 | 上述构建清单含文件级 SHA-256、应用版本、签名和测试范围 |

## 验证及构建命令

在项目根目录运行。实测 Python 3.12.14 使用本机捆绑运行时，系统 python 别名未能启动。浏览器脚本使用独立测试配置。Android 命令仅适用于项目专用模拟器。首次启动超时时可在同一设备仍运行的条件下用 -ResumeScenarioBoot 接续。重复构建递增文件名，按实际构建报告选择对应 APK。

```powershell
node --test --test-reporter=tap tests/*.test.cjs
node tools/scenario-audit.cjs
$env:POKER_PLAYWRIGHT=Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:POKER_BROWSER='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node tests/scenario-browser.cjs
node tests/scenario-cases-browser.cjs
node tests/scenario-storage-browser.cjs
node tests/local-river-browser.cjs
$py=Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
& $py tools/scenario_desktop.py
& $py tools/build_android.py --edition strategy --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk --mode debug
& $py tools/build_android.py --edition strategy --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk --mode release
& ./tests/android-start-emulator.ps1 -AvdName RiverNotes_Scenario_V10 -Port 5612 -BootTimeoutMinutes 6
node tests/android-emulator.cjs --scenario --serial emulator-5612 --avd RiverNotes_Scenario_V10 --apk dist/poker-strategy-android-v10-debug-2.apk --adb .work/toolchain/android-sdk/platform-tools/adb.exe
node tests/scenario-release.cjs
```
