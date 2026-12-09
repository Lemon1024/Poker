# Android R2 验收

**未交付，未完成真机验收。** [策略门槛](../ai-quality-v22-r2/release-gate.json)为 FAIL，按规格停止在 APK 构建之前。没有签名、安装、覆盖、卸载或变更用户存档。没有实际验证升级后存档保留。

- 现有应用为 `org.rivernotes.poker`，versionCode 14、versionName 11.3，minSdk 28、targetSdk 35。本地有 JDK 17、Android 35、aapt2、d8、zipalign 和 apksigner。只检查了本地签名路径和构建分支，未打开密钥，未确认正式签名身份。
- 既有 6 个 APK 已逐项复核大小与 SHA-256，哈希均未变。没有 R2 APK 哈希。[原包清单](apk-before.json) · [哈希](apk-sha256.txt) · [构建前](build-before.json) · [构建后](build-after.json)
- 隔离目录的 143 项离线资源有源文件和生成文件双份哈希。已核对入口脚本先后顺序、四个新增模块的宿主白名单、CSP 的 Blob Worker 限制、无参数首页。Java 宿主在 Android 35 引导类路径编译成功，5 个 class 文件已记录哈希，编译器提示使用过时 API。没有打包或运行 APK。[资源审计](asset-audit.json) · [编译输出哈希](host-classes.json)
- Edge 按 appassets 地址本地拦截、断网并验证策略、超时和失效请求。未知字符串在 JavaScript 中回退 V2.1，Android 宿主继续拒绝白名单外的查询。Web 测试无法证实真机 WebView 和系统生命周期行为。
- 首次 ADB 盘点为空，最后一次仅发现 emulator-5654，未操作该模拟器。没有用户指定的真机。[设备记录](device-metadata.json) · [安装记录](install.log) · [验收矩阵](device-tests.json)

以下均未进行真机验证。全新和覆盖安装、存档兼容、6 人和 9 人桌、Check / Fold 及机器人行动、主边池和退款、摊牌、重开与连续对局、后台切换与进程被杀、离线冷启动、Worker 初始化与超时、低内存稳定性、百手耗时和峰值内存均无设备实测数据。没有生成操作截图。
