# 开发与构建指南

以下命令从项目根目录运行。日常查看界面无需打包，直接打开 [index.html](../index.html)。正式交付及其摘要见 [v10 验收](../reports/scenario-training/VALIDATION.md)。

## 先定位模块

| 需求 | 入口与数据流 |
| --- | --- |
| 修改首页和导航 | `index.html`、`web/home.js` 负责入口，`web/navigation.js` 提供跨页导航，`profile/` 展示本地用户和战绩。 |
| 排查牌局 | `battle/engine.js` 处理合法动作、底池和结算，`session.js` 编排对局，`store.js` 持久化，`review.js` 生成复盘。机器人校准见[校准记录](../reports/BATTLE_CALIBRATION.md)。 |
| 排查教学与导入 | `preflop/` 提供教学范围和数值策略，`training/session.js` 管理翻前答题。导入样例、单位和完整性要求见[导入说明](STRATEGY_DATA_IMPORT.md)。 |
| 排查特训 | `training/scenarios.js` 定义课程，`strategy-provider.js` 按索引加载题块，`grading.js` 评分，`scenario-state.js` 保存题目快照和首答。 |
| 复核数值 | `equity.html` 调用 `web/` 的权益引擎。`strategy/` 拆分河牌求解、独立评估、交互和本地缓存。参考[外部求解器对照](../reports/RIVER_REFERENCE.md)。 |
| 处理平台差异 | `android/` 是 WebView 宿主，负责本地资产、原生历史记录及文件选择。桌面版使用浏览器存储。备份边界见[规格](SPECIFICATION.md)。 |

## 回归测试

本项目使用 Node.js 24 运行核心测试，无需安装 npm 依赖。建议先运行改动相关的测试，再运行全套。

```powershell
node --test tests/scenario-data.test.cjs tests/scenario-state.test.cjs
node --test tests/*.test.cjs
```

浏览器检查需要 Playwright 和 Chromium 内核浏览器。下面使用本机的 Codex 运行时和 Edge，换机器时将两个变量改成已安装的实际路径。使用独立测试配置，不加载个人浏览器资料。

```powershell
$env:POKER_PLAYWRIGHT = Join-Path $HOME '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
$env:POKER_BROWSER = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
foreach ($suite in 'scenario-browser','play-learn-browser','battle-browser','local-river-browser','learning-backup-browser') {
    $env:POKER_REPORT_DIR = Join-Path $PWD ".work/checks/$suite"
    node "tests/$suite.cjs"
    if ($LASTEXITCODE) { throw $suite }
}
```

备份测试使用自己的临时目录。部分额外脚本会直接更新验收记录，例如 `scenario-cases-browser.cjs` 写入 `reports/scenario-training/ui/`。复测前核对输出位置，避免覆盖发布时的证据。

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

使用 Python 3.10 或更新版本运行以下命令。脚本回读 ZIP，逐项检查文件名和内容。完整解压后断网打开根目录的 index.html，进入特训并开始一手，确认题块可读。

```powershell
python tools/scenario_desktop.py
```

### Android

准备 JDK 17、Android Platform 35 和 Build Tools 35.0.0。可设置 `JAVA_HOME`、`ANDROID_HOME` 或传入下面的路径。版本来自 [AndroidManifest.xml](../android/AndroidManifest.xml)。调试时将 release 换为 debug。

```powershell
python tools/build_android.py --edition strategy --mode release --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
```

签名默认复用本机 `.work/android-build/development-signing/`。外部保管时使用 `POKER_KEYSTORE`、`POKER_PASSWORD_FILE` 和 `POKER_KEY_ALIAS` 指定已有材料。不要提交密钥或密码。证书不匹配时先核对签名，卸载会清除设备上的本地数据。

release 构建会运行核心测试，并校验签名、调试标志和包内资产。两种打包器在 `dist/` 生成新文件，在 `reports/` 写入同批次清单。重复构建会追加序号。交付前用 `Get-FileHash -Algorithm SHA256` 比对清单，核对 APK 和 ZIP 的 assets 字段，再更新[交付索引](../reports/scenario-training/VALIDATION.md)。

### 设备与升级

[本机启动器](../Start-Poker-Android.cmd) 用于测试模拟器。v10 的设备脚本依赖专用 AVD、指定序列号和对应包名，命令见[设备验收](../reports/scenario-training/VALIDATION.md)。先确认目标设备和包版本。脚本会安装应用、强制停止并更新验收文件，勿连接个人设备执行。

旧版本升级样本不随 Git 分发。本机 v7～v9 的样本在 `tests/fixtures/upgrades/`。v1～v6 的 6 个 APK 因文件访问受限仍在 `dist/`，未验证其可读性，不能作为当前版分发。按 `node tests/android-emulator.cjs --help` 列出的版本组合提供参数。涉及两次启动的测试必须在同一隔离设备依次准备和验证，不能混用其他设备的检查点。v10 的 debug 覆盖为 release 仅能验证同版续练。

## 维护离线题库

日常开发直接使用已发布题块。调整模型、重算或转移题库前先阅读[实施记录](../reports/scenario-training/IMPLEMENTATION.md)和[数学依据](../reports/scenario-training/MATH.md)。生成脚本会写入数据、索引和质量报告，重算缓存位于 `.work/`。按记录顺序执行，核对覆盖及误差后再打包。

保留 `reports/scenario-training/` 中的 coverage、quality 和 syllabus 数据，以及 `reports/local-river/` 的计算依据。清理构建残留时应保留签名、AVD、工具链、外部对照文件和模型检查点。
