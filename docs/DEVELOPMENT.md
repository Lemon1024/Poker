# 开发与构建指南

Android 候选 [V2.5 Release](../dist/poker-strategy-android-v16-release.apk) · 11.5 / 16 · 默认 AI V2.1。仅供验收，真机未测。

历史候选 [V2.4 阶段 8](../dist/poker-strategy-android-v15-release-2.apk) 仅供复核。APK 只保存在验收机。

从项目根目录运行 `python -B tools/verify_release.py --manifest reports/product-v25/release-manifest.json`，只读核对候选包、签名、资源、验收凭据和文档。源码变化后需重新验证。发布门禁见[测试策略](POKER_TESTING_STRATEGY.md)和[V2.5 规格](V2.5_UI_V2_TRAINING_EXPERIENCE_CODEX_SPEC.md)。历史桌面 v11.2 构建 13 保留其 129 项资源。

V2.5 专项使用 `node --test tests/training-analytics.test.cjs tests/battle-replay.test.cjs` 和 `python -B -m unittest discover -s tests -p "release_*_test.py"`。断网 Edge 每次使用新的 `POKER_REPORT_DIR`。检查 `node tests/training-analytics-browser.cjs`、`node tests/ui-v25-training-loop.cjs`、`node tests/ui-v25-replay.cjs`、`node tests/ui-v25-states.cjs` 和 `node tests/ui-v25-accessibility.cjs <keyboard|ax|hits|narrow|wide|landscape>`。系统软键盘证据使用专用 AVD，桌面视口模拟用于补充布局检查。

## 历史 V2.4 复核

从项目根目录运行 `node tools/strategy-catalog.cjs` 检查题库与来源登记，在保留原始区块的本机运行 `python -B tools/verify_c1.py`。该命令核对 35 项冻结输入，在 `.work` 下从原提交建立隔离副本，执行 `node research/v24/experiment.cjs check`。区块、种子、测试截图和完整构建记录均为 local-only。研究代码不打入 APK。[候选的配对收益和护栏](../reports/ai-quality-v24/final-acceptance.md)未满足晋级条件。正式策略仍为 V2.1。

[版本清单](../reports/product-v24/release-manifest.json)中的 `sourceCommit` 指向源码提交 A（`a5dbe4cf4876781fd6a275b5a8fa9f94c1d52c8e`）。从 A 检出后按仓库换行规则核对 [160 项构建输入](../reports/product-v24/closure/fresh-checkout.json)，使用 JDK 17、Android SDK 35 和既有签名材料构建。发布证据提交 B 只更新文档和验收元数据，保留 A 的构建输入和校验器。验证时要求 A 是 HEAD 的祖先，构建报告也指向 A。

[门禁索引](../reports/product-v24/closure/gates.json)记录七类回执。APK、完整构建报告、原始日志和设备导出仅存验收机（local-only）。单独检出 Git 可核对输入和运行源码测试，离线复核原包还需要清单和回执列出的本机文件。

## 先定位模块

| 需求 | 入口与数据流 |
| --- | --- |
| 修改首页和导航 | `index.html`、`web/home.js` 负责入口，`web/navigation.js` 提供跨页导航，`profile/` 展示本地用户和战绩。 |
| 排查牌局 | `battle/engine.js` 处理合法动作和结算，`session.js` 编排对局，`store.js` 负责持久化及离线 Worker，`review.js` 生成复盘。策略入口是 `value-release.js`，默认 [V2.1](../reports/ai-quality-v21/final-acceptance.md)。历史 V2 与稳定版 B 只用于显式对照。 |
| 排查教学与旧数据 | `preflop/` 提供教学范围和数值策略，`training/session.js` 管理翻前答题。导入样例、单位和完整性要求见[导入说明](STRATEGY_DATA_IMPORT.md)。 |
| 排查特训 | `training/scenarios.js` 定义课程，`strategy-provider.js` 按索引加载题块，`grading.js` 评分，`scenario-state.js` 保存题目快照和首答。 |
| 复核数值 | `equity.html` 调用 `web/` 的权益引擎。`strategy/` 拆分河牌求解、独立评估、交互和本地缓存。参考[外部求解器对照](../reports/RIVER_REFERENCE.md)。 |
| 处理平台差异 | `android/` 是 WebView 宿主，负责本地资产、原生历史记录及文件选择。桌面版使用浏览器存储。备份边界见[规格](SPECIFICATION.md)。 |

## 回归测试

核心测试使用 Node.js 24，无需安装 npm 依赖。完整 Git 检出包括 13 个回归所需的历史 JavaScript 文件，位于 `.work/ai-quality-v2-baseline/` 和 `.work/ai-quality-v21-baseline/`。不要删除这些文件或用当前源码覆盖它们。重做更早的校准实验时，还需另备当时的 `.work/humanization-base/` 等本机资料。

`.gitattributes` 保留随包资源和策略冻结输入的换行格式。核对发布指纹可运行 `node reports/ai-quality-v21/check-freeze.cjs`。

```powershell
node --test tests/scenario-data.test.cjs tests/scenario-state.test.cjs
node --test tests/*.test.cjs
```

浏览器检查需要 Playwright 和 Chromium 内核浏览器。下面使用本机的 Codex 运行时和 Edge，换机器时将两个变量改成已安装的实际路径。使用独立测试配置，不加载个人浏览器资料。

```powershell
$env:POKER_PLAYWRIGHT = Join-Path $HOME '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:POKER_BROWSER = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
foreach ($suite in 'scenario-browser','play-learn-browser','battle-browser','preflop-library-browser','local-river-browser','learning-backup-browser','battle-feedback-browser') {
    $env:POKER_REPORT_DIR = Join-Path $PWD ".work/checks/$suite"
    node "tests/$suite.cjs"
    if ($LASTEXITCODE) { throw $suite }
}
```

其他专项检查包括  `tests/preflop-library-browser.cjs`、`tests/river-v11-browser.cjs`、`tests/v11-avatar-browser.cjs`。三者都接受 `POKER_ENTRY` 指向解压后的 index.html。用 `node tools/preflop-coverage.cjs` 重建教学审查表。新增资产须同步维护 `tools/android_release.py` 和 `MainActivity.java` 的本地资源白名单。完整备份与旧格式回归的命令、隔离要求和故障矩阵见[备份验收说明](V2.4_BACKUP_TESTS.md)。备份测试写入 POKER_REPORT_DIR。部分额外脚本会直接更新验收记录，例如未指定输出目录时 `scenario-cases-browser.cjs` 写入 `reports/scenario-training/ui/`。复测前核对输出位置，避免覆盖发布时的证据。

v11.2 的[验收记录](../reports/v11.2/VALIDATION.md)列出精简前后比对和复测结果。将 `POKER_ENTRY` 指向解压目录的 `index.html`，每个测试单独设置 `POKER_REPORT_DIR`。运行 `tests/v112-map.cjs` 遍历 66 个单元、`tests/v112-hub.cjs` 验证两个继续入口的先后顺序。用 `tests/v112-screens.cjs --before` 在 v11.1 生成 before 目录，再去掉参数在同级新目录记录当前包的截图与求解摘要。请用新的目录进行复测，保留原始证据。

### 归档样例

两套计划包仍是权益、河牌和基准回归的输入。初版校验器依赖 Python 的 jsonschema，增量校验器会更新包内的验证摘要。使用项目虚拟环境安装依赖。

```powershell
python -m venv .work/validation-env
$py = '.work/validation-env/Scripts/python.exe'
& $py -m pip install -r docs/archive/poker_mobile_codex_plan/tools/requirements-validation.txt
& $py docs/archive/poker_mobile_codex_plan/tools/check_plan_bundle.py
& $py docs/archive/poker_next_iteration/tools/verify_incremental_fixtures.py
```

这两项检查只验证计划、格式和参考运算。产品行为仍由核心和浏览器测试验证。

## 打包与核对

桌面版和 Android 策略版共用 [资产清单](../tools/android_release.py)。清单从 `data/training/index.js` 收集题块。新增页面、脚本或图片时要更新清单，以免源码可用而安装包缺文件。

### 桌面版

已交付的桌面 ZIP 版本为 v11.2（构建 13）。打包器读取当前 Android 清单，从本次源码运行将按 Manifest 的版本码生成构建 15 的新桌面包。以下命令假设 `python` 可运行 Python 3.10 或更新版本。如果 Windows 把 `python` 指向应用商店别名，改用已安装解释器的完整路径。脚本会回读 ZIP 并核对全部资源。完整解压后断网打开根目录的 index.html，进入场景特训并开始一手，确认题块可读。

```powershell
python tools/scenario_desktop.py
```

### Android

准备 JDK 17、Android Platform 35 和 Build Tools 35.0.0。可设置 `JAVA_HOME`、`ANDROID_HOME` 或传入下面的路径。版本来自 [AndroidManifest.xml](../android/AndroidManifest.xml)。调试时将 release 换为 debug。

```powershell
python tools/build_android.py --edition strategy --mode release --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
```

签名默认复用本机 `.work/android-build/development-signing/`。外部保管时使用 `POKER_KEYSTORE`、`POKER_PASSWORD_FILE` 和 `POKER_KEY_ALIAS` 指定已有材料。不要提交密钥或密码。证书不匹配时先核对签名，卸载会清除设备上的本地数据。

release 构建会运行核心测试，并校验签名、调试标志和包内资产。两种打包器将新文件写入 `dist/`，同批次清单写入 `reports/`，重复构建会追加序号。交付前用 `Get-FileHash -Algorithm SHA256` 比对清单，另核对 APK 和 ZIP 的 assets。历史 Android 交付包为 `poker-strategy-android-v14-release-2.apk`，无序号的首版缺少慢帧提示修复。

### 设备与升级

[本机启动器](../Start-Poker-Android.cmd)用于测试模拟器。按[设备验收记录](../reports/android-ai-v21/VALIDATION.md)选用专用 AVD、端口和安装包。测试会安装或强制停止应用，部分工具还会更新验收文件。勿连接个人设备执行。

旧版本升级样本不随 Git 分发。本机 v7～v9 样本在 `tests/fixtures/upgrades/`，v13 与 v14 构建在 `dist/`。查看 `node tests/android-emulator.cjs --help` 选择版本组合。同一升级测试必须在同一隔离设备上先建档再验证，避免覆盖已保留的样本。

本轮整理前，[旧 APK 清单](../reports/android-ai-v21/apk-before.json)中的 25 个文件已有 16 个不在原位置，均属构建 10～12。`verify-apks.py` 会先检查全部旧包，当前无法完整重跑。不要删去断言或改写历史摘要。现存包可查 [Android 双包摘要](../reports/android-ai-v21/apk-audit-final.json)和[桌面清单](../reports/desktop-scenario-v13.json)。含原始工作区列表的完整构建清单保留在本机。

## 维护离线题库

日常开发直接使用已发布题块。调整模型、重算或转移题库前先阅读[实施记录](../reports/scenario-training/IMPLEMENTATION.md)和[数学依据](../reports/scenario-training/MATH.md)。生成脚本会写入数据、索引和质量报告，重算缓存位于 `.work/`。按记录顺序执行，核对覆盖及误差后再打包。

保留 `reports/scenario-training/` 的覆盖、质量和课程数据，以及 `reports/local-river/` 的计算依据。题库重算和 AI 对战仿真使用不同的中间数据。

## 项目清理与仿真归档

在 Windows 上使用 PowerShell 7.2 或更高版本（`pwsh`）。[清理工具](../tools/cleanup-project.ps1)只管理本项目。默认预览不写盘。执行前应先结束相关模拟器、测试和仿真进程。工具通过 Windows CIM 查询活动进程，查询失败时停止，不主动结束进程。

| 目录 | 保留内容与处理方式 |
| --- | --- |
| `.work/avd/devices/` | 保存全部设备、用户数据和配置。仅清理闲置设备中单独存在的 `snapshots/default_boot/ram.img`。启动器使用 `-no-snapshot`，下次启动仍可能生成内存文件。 |
| `.work/toolchain/`、`.work/emulator35/` | 保留解压后的工具和系统镜像。安装压缩包须与安装目录关键文件的 SHA-256 一致才清理。需要重装时可能要重新下载。 |
| `.work/android-build/`、实验基线和题库缓存 | 保留开发签名、对照源码、模型和题库重算输入。不要整体删除 `.work/`。 |
| `reports/ai-quality-v2/`、`reports/ai-quality-v21/` | 每代的 `blocks.zip` 包含原始 `blocks/` 树和逐文件 SHA-256 清单 `manifest.json`。ZIP 与还原后的目录均仅存本机。汇总、脚本和验收结论留在原位。 |

```powershell
./tools/cleanup-project.ps1
./tools/cleanup-project.ps1 -Apply
```

需要分批检查时加 `-Scope`，可选 `Avd`、`Downloads`、`Temporary` 或 `Simulation`。前三项分别管理设备缓存及日志、已安装组件的下载件、测试临时目录及 Python 字节码。预览只检查安装件路径和大小，执行才比对内容。仿真分块已经压缩，归档主要减少文件数。

用 `./tests/cleanup-project.ps1` 在隔离目录检查预览、重复执行、归档损坏、路径越界、还原冲突和设备存档保护。它只创建并清除自己的测试样本。

### 还原和复核

先将两个 ZIP 另行备份，再迁移工作区。只读汇总不需要解压。下列还原会先核对全部归档内容，已存在的相同文件会复用，内容冲突会停止。仅需复核当前策略时只还原 `v21`。

```powershell
./tools/cleanup-project.ps1 -RestoreSimulation v2
./tools/cleanup-project.ps1 -RestoreSimulation v21
node reports/ai-quality-v21/check-freeze.cjs
```

按 [V2.1 复算记录](../reports/ai-quality-v21/final-acceptance.md#默认入口与复算)执行逐手核销。原核销命令会重写同目录的审计 JSON，保留原报告时请在独立副本运行。旧 [V2 实验](../reports/ai-quality-v2/README.md)使用当时的代码及基线，不能用当前默认策略替代。新实验将 `POKER_REPORT_DIR` 指向独立空目录。

复核结束后运行 `./tools/cleanup-project.ps1 -Scope Simulation -Apply`。已有 ZIP 不会被替换，只有与归档逐一匹配的散件才会清除。若出现新批次或内容冲突，保留原件并检查差异。维护与实测结果见[本次报告](../reports/MAINTENANCE_V11_3.md)。
