# V2.5 验收结论

V2.5 候选状态为 **verified**。发布校验绑定源码提交、APK、桌面资源和运行证据，结果无错误。

| 项目 | 结果 |
| --- | --- |
| 项目基线 | [审计报告](baseline.md)及[文件保护复核](baseline/final-preservation.json) |
| 训练分析 | [独立统计口径](training-analytics/data-dictionary.md)及[专项浏览器证据](training-analytics/browser-tests.json) |
| Node 和 Python | [344 项 Node 测试通过](logs/suite/node-v25-rerun.log)及[14 项 Python 测试通过](logs/suite/python-v25-rerun.log) |
| Edge 离线与 UI V2 | [36 轮浏览器测试](tests/browser.json)，[44 项逐项验收](ui-v2/acceptance.md)均通过 |
| 候选构建 | [Release APK](../../dist/poker-strategy-android-v16-release.apk)与[桌面 ZIP](../../dist/poker-scenario-desktop-v16.zip) |
| 候选发布校验 | [版本 11.5 / 16、签名、资源和权限](logs/suite/verified-preflight.json)及[发布清单](release-manifest.json) |
| 桌面 ZIP | [实际解压后的离线验证](tests/desktop.json) |
| Android Debug | [15 页主要路径、五项系统键盘、两种桌型及只读回放](tests/debug-avd.json) |
| Android Release user | [同签名原位升级、六节数据一致、SAF 恢复及离线场景答题](tests/release-avd.json) |
| 回滚 | [保留存档及使用旧功能构建的说明](rollback.md) |

可安装源码来自提交 `2b7c6be6e975f7a8a64e3f636fce0e54a0c4aeef`。Debug 使用 11.4 / 15 测试封装，151 项网页资源与 Release 逐字节一致。最终 Debug 脚本增加真实滚动、已保存轮次保护及实际房间入口定位。首轮系统弹窗和脚本失败的原始证据保留在本机。

验收范围为 Android 模拟器。真机与人工读屏均未测试。发布清单、静态检查和运行证据均指向同一 Release APK。
