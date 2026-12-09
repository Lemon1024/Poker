# 德扑训练营 V2.3 验收

**产品功能 PASS，正式策略保持 V2.1。** 按用户指定，以 V2.2 R2 完成时的实际工作区为基准。R1 仍由 aiQuality=v22 显式进入，R2 仍保留研究结论。本轮没有追加参数调优、确认集仿真或策略晋级。

- [最终验收与 20 项答复](final-acceptance.md)
- [基线审计](baseline-audit.md) · [开工指纹](hashes-before.json) · [完工指纹](hashes-after.json)
- [训练付费看牌](reveal-all-design.md) · [河牌编辑](river-hand-editor.md) · [音效与台词](audio-design.md)
- [操作栏实测与截图](settlement-dock-visual-audit.md) · [Android 包内资源](android-offline-audit.json)
- [测试索引](test-index.json) · [完整日志](test-results.log) · [分次原始输出](runs)
- [独立 Debug 包](../../dist/poker-strategy-android-v14-debug-4.apk) · [构建记录](../android-build-strategy-v14-debug-4.json)

## 如何复核

在仓库根目录使用 PowerShell 和 Node 22 以上版本。浏览器测试需要 Playwright 及本机 Chromium 内核浏览器。设置 POKER_PLAYWRIGHT 为 Playwright 模块路径，POKER_BROWSER 为 Edge 或 Chrome 可执行文件路径。单次示例如下，每次运行创建独立时间戳目录。

```powershell
node tools/run-product-v23.cjs battle-node node --test 'tests/battle*.test.cjs'
node tools/run-product-v23.cjs full-node node --test 'tests/*.test.cjs'
$env:POKER_BATTLE_DB_BROWSER='1'
node tools/run-product-v23.cjs idb node --test tests/battle-session.test.cjs
Remove-Item Env:POKER_BATTLE_DB_BROWSER
$index = Get-Content reports/product-v23/test-index.json -Raw | ConvertFrom-Json
foreach ($test in $index.browser) {
  $env:POKER_AI_QUALITY = if ($test -eq 'battle-worker-r1') {'v22'} else {''}
  $name = if ($test -eq 'battle-worker-r1') {'battle-worker'} else {$test}
  node tools/run-product-v23.cjs $test node "tests/$name-browser.cjs"
  if ($LASTEXITCODE) { throw $test }
}
python -B tools/audit-product-v23.py dist/poker-strategy-android-v14-debug-4.apk
```

每次运行的 run.json 保存命令、起止时间、退出码、数量和执行时所有资源哈希。test-index.json 关联视口、浏览器版本和原始目录。浏览器按脚本套数计，Node 按用例计，专题和全量有重叠。collect.cjs 读取现有回执、核验日志和最终资源版本并生成索引。保留了初始红灯、环境超时、修正和重跑记录。

Android 使用项目自带 SDK、JDK 和已有开发签名，仅构建 debug。新建 AVD RiverNotes_ProductV23_1209，序列号 emulator-5664。安装前脚本核对 QEMU、名称和系统默认网络。实际启动、构建、安装及离线测试的命令在测试索引 emulator-start、emulator-resume、build-debug、android-runtime 中。测试结束关闭该 AVD。没有在个人手机安装。

## 版本和历史复现

V2.1 的 15 个冻结输入全部直接匹配。R1 的 43 个、R2 的 73 个输入中，五个产品宿主随本次功能改变，开工原件在 baseline 中按原路径附加 .txt 保存。验证分别比对历史原件、当前宿主和所有仍在运行的冻结策略文件。要重新执行旧仿真的原始冻结流程，请在独立副本恢复这五个原件，勿覆盖当前产品工作树。旧报告、分块、种子、门槛没有改写。[只读复核记录](r1-recheck.json) 属于已有 R1 批次，不能当作新实验。
