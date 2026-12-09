# AI V2.1 · Android 11.3 回归验收

2026-12-09，包名 `org.rivernotes.poker`，versionCode 14。使用本机既有开发签名。推荐安装 **[poker-strategy-android-v14-release-2.apk](../../dist/poker-strategy-android-v14-release-2.apk)**，1,036,948 字节。

```text
SHA-256  20bb4281219b76895e295c87e6eca6d281c44d5207c7ae51d9d0c79a62173b49
```

[Release 清单](../android-build-strategy-v14-release-2.json) · [Debug 清单](../android-build-strategy-v14-debug-2.json) · [APK 复核](apk-audit-final.json) · [回归汇总](summary.json) · [全部尝试和退出码](exits.txt)

两个 `-2` 包的 137 项离线资源逐字节一致。签名和 ZIP 对齐已验证，签名证书与 v13 相同。无后缀的 v14 是首次构建，缺少本轮慢帧修复，已保留。未上传应用商店，未操作用户手机。

## 六阶段和默认策略

[规格](../../docs/AI_HUMANIZATION_AND_ACTION_FEEDBACK_CODEX_SPEC_V1.0.md) 中的 Phase 0 保护和 Phase 1–6 已按顺序实施。[六阶段记录](../humanization-v1/README.md) 包含动作截图、调用链、画像和存档、校准、性能及文件清单。Phase 1 先处理事务成功后的 Check/Fold，随后依次加入牌面与局面上下文、诈唬和偷盲候选、公开信息画像、受限河牌求解器、仿真校准。求解器只接管模型指纹、可达性、质量和预算均满足的节点。

本轮复核 [V2.1 验收](../ai-quality-v21/final-acceptance.md) 的 [12 项门槛](../ai-quality-v21/gate.json) 和 [15 个冻结输入](frozen-final.log)。APK 默认入口为 `BattleValueEnabled=true`、`BattleUseCandidate=false`。既有 800,000 对整手仿真中，V2.1 相对稳定版 B 为 **+6.72 BB/100**，95% 区间 [5.96, 7.53]，18 BB 和 40 BB 分别为 +2.22 和 +5.72。本轮比对了冻结指纹与打包内容，未重复运行这 80 万对仿真。模拟器样本用于检验实际执行路径和一致性，无法据此推断对真人的胜率。

## 本轮修复与保护

- [MainActivity.java](../../android/src/org/rivernotes/poker/MainActivity.java) 增加 8 个原先会被本地资源白名单拦截的策略脚本，保留逐项放行和原有网络限制。[复现](native-red.log) · [通过](native-green.log)
- [motion.js](../../battle/motion.js) 在首个渲染帧开始计算提示停留时间，取消时清理待执行帧。慢速 WebView 在第一版 APK 上曾经写入气泡后还未到首帧就清空。修复保留原有时长和提交顺序。[复现](frame-red.log) · [通过](frame-green.log)
- 另修改 [AndroidManifest.xml](../../android/AndroidManifest.xml) 的版本字段、[展示测试](../../tests/battle-presentation.test.cjs)、[模拟器入口](../../tests/android-emulator.cjs) 和 [升级套件](../../tests/android-v11.cjs)。新增 [资源检查](../../tests/battle-android-assets.test.cjs)、[实战检查](../../tests/android-ai21.cjs) 和 [原生 Release 检查](../../tests/android-ai21-release.cjs)。没有调整已验收的 AI 权重、发牌或结算规则。
- 以开工时工作区为基线，375 个源文件快照完整，184 条原有 Git 状态记录均保留，未删除源文件。25 个旧 APK 逐个比对 SHA-256 一致。[变更核对](preservation.json) · [原始 APK 摘要](apk-before.json) · [原始状态](status-before.txt) · [复核状态](status-after.txt)。未提交、切换分支或回退工作区。

## Check/Fold 反馈

[对战测试 134/134](battle-final.log)，[全量 Node 254/254](all-final.log)，无跳过或取消。Edge 离线覆盖 320、390、768、1366 px 下的 6 人和 9 人桌，逐条对照 [72 次主动行动](browser-final/feedback.json)。[Worker 专项](browser-worker.log) 同时验证过期操作、重打和人为超时回退。浏览器未记录外部请求或页面错误。

在 Android 15 / API 35 / x86_64 上，使用相同离线资源的 Debug 包采集 history、Worker 消息、视口和帧信息。固定两手的三项初始种子，通过触摸执行关键动作，机器人由包内真实 Worker 决策。两轮都逐条比对了 34 条提示的索引、座位和动作。每条提示在视口内并保留到下一渲染帧，字幕与无障碍播报一致。过牌没有筹码和移牌，弃牌只产生弃牌动画。免费弃牌确认前无写入、无提前反馈，过期提交未重播，结算后无残留。

|桌型|过牌|弃牌|可复核画面|
|---|---:|---:|---|
|6 人训练|9|4|[玩家过牌](final/play-ai21-1796797199320/6-check.png) · [弃牌后状态](final/play-ai21-1796797199320/6-fold.png) · [整手复盘](final/play-ai21-1796797199320/training-review.png)|
|9 人挑战|17|4|[玩家过牌](final/play-ai21-1796797199320/9-check.png) · [玩家弃牌](final/play-ai21-1796797199320/9-fold.png) · [AI 过牌](final/play-ai21-1796797199320/9-bot-check.png) · [AI 弃牌](final/play-ai21-1796797199320/9-bot-fold.png)|

ADB 截图有采集延时，部分画面已进入下一步。逐条断言记录在 [第一轮](play-ai21-1796796675215/runtime.json) 和 [第二轮](final/play-ai21-1796797199320/runtime.json) 的 `tables[].shown`。渲染帧检查与抽样截图互为补充。

## AI 实战

每轮 86 手含 2 手触摸操作、12 手使用真实账户事务和新随机种子的连续对局、72 手独立完整牌局。后者覆盖 6 / 9 人、18 / 40 BB、六档房间，每组 3 手。两轮重复使用相同固定样本。自动化玩家以过牌、限额跟注或弃牌为主。连续对局核对钱包、历史与净额，独立牌局核对终局合法性、筹码守恒和存档隔离。另核对训练重打不改原记录、挑战模式不泄露画像和决策依据。

|模拟器|Worker 决策|与稳定版 B 动作不同|p50|p95|p99|最大值|
|---|---:|---:|---:|---:|---:|---:|
|5656|1,307|12|1.1 ms|5.7 ms|28.5 ms|96.1 ms|
|5658|1,322|10|1.2 ms|11.1 ms|275.7 ms|2,162 ms|

2,629 次采样的动作、RNG 状态和策略依据均与同输入的 Node V2.1 一致，主线程代算和 Worker 回退均为 0。第二轮翻前、翻牌、转牌、河牌各 623、349、220、130 次。10 次差异包含 4 次纯诈唬下注、4 次保护下注、2 次由跟注改为弃牌。第二轮与其他模拟器启动有重叠，出现明显长尾，最长耗时低于 8 秒超时线。这里记录 Worker 自报耗时，真机延迟仍待实测。

## 覆盖升级和原生 Release

在专用模拟器 5658 上，[v13 建档](final/prepare-ai21-1796796686135/runtime.json) 后直接 [覆盖安装 v14 Debug](final/check-ai21-1796796799837/runtime.json)。应用数据未清除。昵称、头像、账户、历史、在途手牌、训练收藏、权益记录、河牌检查点和模拟导入均与 [升级前样本](final/v13-sample.json) 一致。[完整复测](final/check-ai21-1796796941251/runtime.json) 核对数字键盘、底池、快捷下注、训练地图、169 手牌矩阵和河牌求解。河牌求解 2,048 次迭代，误差 0.0656%。还验证了后台及冷启动后的状态一致性。

两台 AOSP 模拟器均以 Release 覆盖 Debug。安装字节与交付包 SHA-256 一致，应用未设置 `DEBUGGABLE` 标志，也未请求 `INTERNET` 权限。Release 测试仅使用 Android 可访问性树和原生输入，确认保留昵称、进入牌桌、机器人行动、玩家弃牌和结算。两台 AOSP 系统均为 `userdebug`，系统属性 `ro.debuggable=1`，可见应用进程对应的 WebView 套接字。原生检查没有连接该套接字。[5656](release-ai21-1796796887429/runtime.json) · [5658](final/release-ai21-1796797345117/runtime.json) · [牌桌](final/release-ai21-1796797345117/release-table.png) · [结算](final/release-ai21-1796797345117/release-settled.png)

第三台专用模拟器 5660 使用 Android 15 `user` 镜像，`ro.debuggable=0`。在未安装过该应用的系统上离线安装同一 Release，确认 **未发现该进程的 WebView 调试套接字**，并从默认昵称、带入 200 开始，完成发牌、AI 行动、玩家弃牌和结算。系统首次启动时 [System UI 弹窗](user-install-inspect.png) 曾遮挡页面，选择等待后继续，未改动应用数据。[原始记录](user/release-ai21-1796798117793/runtime.json) · [首页](user/release-ai21-1796798117793/release-home.png) · [牌桌](user/release-ai21-1796798117793/release-table.png) · [结算](user/release-ai21-1796798117793/release-settled.png)

## 复测与边界

首次点击脚本强制把所有控件移到屏幕中心，造成九人桌顶部滚出视口。改为对局内就近滚动后，发现大厅的固定导航会遮住入桌按钮。现在大厅入桌时将按钮居中，桌内仅按需滚动，触摸前检查实际命中元素。可见性断言仍然执行。另有一次 [System UI 无响应](ime-timeout.png) 阻挡数字键盘，等待系统恢复后通过。一次九人桌调试连接超时，重新执行完整实战套件后通过。失败记录均保留在 [执行日志](exits.txt)。

以下为验收时使用的完整复核命令。2026-12-09 项目整理前已有 16 个旧 APK 不在[原清单](apk-before.json)所列位置。冻结指纹仍可单独核对，后两步需先恢复缺失的原包。当前交付物的独立校验见[维护报告](../MAINTENANCE_V11_3.md)。

```powershell
node reports/ai-quality-v21/check-freeze.cjs
python -B reports/android-ai-v21/verify-apks.py
node reports/android-ai-v21/rollup.cjs
```

原始回归按 `--prepare-ai21`、`--check-ai21`、`--play-ai21`、`--release-ai21` 分段，命令、专用 AVD 和安装包路径见 [执行日志](exits.txt)。建档阶段只适用于新的隔离样本，已存在的升级样本受保护。所有结论限于这些自动化用例和模拟器环境。
