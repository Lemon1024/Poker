# 德扑训练营测试策略规范

- 文档版本：1.0
- 适用范围：Poker / 德扑训练营的 Web、桌面离线包、Android WebView、AI 决策与策略数据
- 生效原则：自动化测试为主、Android 模拟器为标准平台验收、真实手机按风险抽样
- 关联文档：[开发指南](DEVELOPMENT.md)、[V2.4 备份测试说明](V2.4_BACKUP_TESTS.md)、[V2.4 发布闭环执行规格](V2.4_RELEASE_CLOSURE_CODEX_SPEC.md)

---

## 1. 测试策略决策

本项目不把真实 Android 手机设为每次开发或每次发布的强制测试条件。

采用三级测试体系：

1. **自动化测试**：每次代码变更按影响范围执行；合并/发布前执行完整回归。
2. **Android 模拟器**：每个正式版本的标准 Android 验收环境，覆盖安装、升级、离线、存储、SAF、WebView、屏幕尺寸和系统生命周期。
3. **真实 Android 手机**：重要版本、风险较高的 Android 改动进行抽样验证；不是每次修改的默认门槛。

模拟器不是“临时代替真机”的低等级测试。对规则、账本、IndexedDB、备份算法、策略数据、WebView 资源、APK 安装升级和大多数系统 API 交互，隔离模拟器能够提供可重复、可自动化、可记录的测试环境。

真实手机主要用于发现模拟器无法充分代表的硬件、厂商系统和实际用户体验差异。

## 2. 测试层级与执行频率

### 2.1 一级：自动化测试

**每次相关代码修改**

按变更模块执行专项测试；跨模块、合并前和发布前执行完整回归。

| 变更类型 | 最低测试要求 |
|---|---|
| 德州扑克规则、底池、边池、账本 | 对应 Node 单元/集成测试；资金守恒和历史回归 |
| AI 策略、范围推断、诈唬、响应模型 | AI 单元测试、确定性、合法动作、范围/概率不变量；涉及收益结论时必须执行独立仿真实验 |
| 策略数据、题库、来源元数据 | Schema 校验、数据 hash、覆盖矩阵、旧题库原值与评分兼容 |
| 页面、交互、布局 | 对应浏览器自动化、关键视口截图、键盘与焦点测试 |
| IndexedDB、localStorage、备份恢复 | 旧数据兼容、事务失败、重复导入、进程/页面中断、回滚测试 |
| Android Java、Manifest、资源白名单 | Python 发布策略测试、APK 资源审计、Android 模拟器专项测试 |
| 音频、语音降级 | Web Audio / SpeechSynthesis 缺失场景、字幕降级、牌局不中断 |
| 发布脚本、签名、资源清单 | 发布策略测试、只读发布验证、签名和资源哈希检查 |

**发布前固定命令（从项目根目录运行）：**

```powershell
node --test tests/*.test.cjs
python -B tests/release_v24_test.py
python -B tools/verify_release.py
```

- Node 全量测试是主要业务回归入口。V2.4 阶段8记录为 331/331 通过；未来测试数量变化时以当次 TAP 报告为准，不把 331 写死为永久数量。
- Python 发布策略测试当前为 4 项；以当次退出码和报告为准。
- `tools/verify_release.py` 是只读门禁，不构建、不安装、不签名、不修改 APK。源码或发布文档变化后必须重新执行。
- 策略目录变化时执行 `node tools/strategy-catalog.cjs`。
- AI 实验资料变化时在冻结提交执行 `node research/v24/experiment.cjs check`，提交前移后由 `python -B tools/verify_c1.py` 从本地历史建立隔离副本执行同一检查；该命令只复算已冻结证据，不得在原确认域上追加数据或调参。
- 专项浏览器脚本按变更范围执行；完整备份的固定命令见 [V2.4_BACKUP_TESTS.md](V2.4_BACKUP_TESTS.md)。

### 2.2 浏览器自动化

浏览器测试使用 Playwright 和隔离的 Edge/Chromium 配置，不使用用户日常浏览器 Profile。

常用专项包括：

```powershell
node tests/product-browser.cjs
node tests/full-backup-browser.cjs
node tests/full-migration-browser.cjs
node tests/full-restart-browser.cjs
node tests/learning-backup-browser.cjs
node tests/provenance-browser.cjs
node tests/battle-reveal-all-browser.cjs
node tests/battle-river-hand-editor-browser.cjs
node tests/battle-settlement-dock-browser.cjs
node tests/battle-audio-browser.cjs
node tests/scenario-cases-browser.cjs
node tests/safe-area-v24.cjs
node tests/audio-fallback-v24.cjs
```

执行要求：

1. 只运行本次改动相关的专项；正式发布前执行完整发布矩阵。
2. 设置独立的 `POKER_REPORT_DIR` 和临时浏览器目录，禁止覆盖历史验收证据。
3. 测试中使用合成账户、合成牌局和合成备份，不导入用户真实钱包或牌局数据。
4. 记录命令、退出码、浏览器版本、视口、报告目录和失败截图。
5. 浏览器通过不等于 Android WebView 通过；涉及 WebView/原生桥接时还必须执行 Android 模拟器测试。

### 2.3 二级：Android 模拟器

**每个正式版本**

模拟器是本项目 Android 版本的标准验收平台。正式候选包至少完成：

**A. Debug / 开发模拟器**

- 使用专用、可识别名称的 AVD；V2.4 示例为 `RiverNotes_V24_1210`。
- 验证 Android WebView、本地资源白名单、SAF、SQLite/原生桥接、完整备份和恢复故障注入。
- 验证六人桌、九人桌、购买看牌、河牌手牌编辑、音效降级、键盘、安全区和后台恢复。
- 允许使用调试接口和合成数据；不得将 Debug 测试结果作为 Release 的签名或用户构建证明。

**B. Release / user 系统模拟器**

- 使用 user 类型、非 debuggable 的系统镜像；V2.4 示例为 `RiverNotes_V24_User_1210`。
- 安装正式签名 Release APK，验证包名、versionCode、签名、权限、离线启动和 WebView 调试关闭。
- 使用与旧正式包相同的签名和包名，执行原位覆盖升级；不得通过卸载或清除数据模拟升级。
- 对升级前后的钱包、手数、历史、偏好及训练数据摘要进行比对。
- 使用真实系统 DocumentsUI/SAF 进行文件往返；检查导出文件 hash 和恢复后的数据摘要。

**C. 设备与视口矩阵**

| 维度 | 标准覆盖 |
|---|---|
| Android API | 每版本使用当前稳定目标 API；最低支持 API（当前 minSdk 28）在系统镜像可用时做兼容抽查 |
| 构建类型 | Debug 用于深度联调；Release user 镜像用于正式包安装、签名和离线验收 |
| 屏幕 | 320×640、360×740、390×844、412×915；至少覆盖一组横屏 |
| 网络 | 断网冷启动、断网使用、无外部请求 |
| 生命周期 | 前后台切换、Activity 重建、进程终止后冷启动 |
| 存储 | IndexedDB、SQLite、SharedPreferences、SAF 导入导出、恢复 journal |
| 交互 | 系统键盘、系统文件选择器、导航栏、安全区、音频 API 降级 |

**隔离要求**

- AVD 必须是专用测试设备，使用合成数据。
- 不使用保存个人资料或真实牌局的 AVD。
- 不执行 `pm clear`、卸载、降级安装或清理数据作为普通回归步骤。
- 升级测试先确认 AVD 名称、序列号、当前 APK 和存档基线，再执行覆盖安装。
- 测试结束正常关闭专用 AVD；保留报告、截图、APK hash 和退出码。
- 不能确认设备身份或存档归属时立即停止，不得猜测后继续操作。

V2.4 已完成两台 API 35 隔离模拟器验收：Debug AVD 覆盖完整备份、SAF、故障回滚、键盘和生命周期；Release user AVD 覆盖 V14 Release 到 V15 Release 的原位升级、离线启动和调试关闭。未来不需要无差别重复全部场景，只需按变更风险和发布矩阵执行。

### 2.4 三级：真实 Android 手机抽样

**重要版本或风险触发时执行**

真实手机是补充性兼容验证，不是每次开发、每个小版本的硬性门槛。

**建议抽样场景：**

- 大版本或重要 Android 发布；
- 修改 Android Manifest、原生 Java 桥接、文件选择器、SQLite/存储迁移；
- 修改音频、语音、媒体、通知、传感器、蓝牙或厂商 API；
- 模拟器出现无法解释的系统差异；
- 需要对某一厂商/型号作出明确兼容承诺。

**建议的一台设备冒烟清单：**

1. 安装或原位升级，不卸载、不清除真实数据。
2. 断网启动首页、进入六人桌和九人桌。
3. 使用合成测试数据验证备份导出和文件选择器。
4. 在隔离测试设备上验证恢复；不要在唯一真实存档上做覆盖恢复。
5. 测试系统键盘、状态栏/导航栏、安全区。
6. 测试扬声器音效、中文本地语音是否可用及字幕降级。
7. 切换后台、锁屏/恢复，检查牌局状态。
8. 记录设备型号、Android API、厂商系统版本、APK SHA-256、结果和异常。

**不得为了真机验收：**

- 卸载用户已有应用；
- 清除应用数据；
- 覆盖用户真实钱包或牌局；
- 强制降级安装；
- 未经明确授权连接或操作用户个人手机。

若没有可用真机，记录 `physicalValidation=not-tested`、`deviceValidationStatus=emulator-only`，不伪造真机通过结论。只要自动化和模拟器强制门槛全部通过，且没有尚未验证的硬件依赖，版本仍可进入技术验证或发布审批流程。

### 2.5 何时真机必须成为条件门槛

只有满足以下条件之一时，才将真机测试升级为发布阻断项：

- 功能依赖模拟器无法提供的真实硬件或厂商服务；
- 改动涉及无法在模拟器中等价验证的权限、后台策略、媒体/音频路由或硬件接口；
- 模拟器测试发现未解决的设备差异；
- 产品明确承诺支持某一特定厂商/机型，而该承诺尚未在目标设备验证；
- 发生过相关真机数据丢失、文件访问、兼容性或崩溃问题，回归必须在对应设备复现。

若无上述触发条件，真机抽样是推荐项，不是默认阻断项。

## 3. AI 策略测试的特别规则

AI 的质量不能用一次牌局输赢或单纯的模拟器试玩来证明。

任何 AI 决策逻辑变更必须区分：

1. **正确性**：合法动作、概率归一、牌力/范围边界、确定性。
2. **模型质量**：范围估计、响应概率、校准误差、EV 估计误差。
3. **策略收益**：独立确认域上的配对 BB/100、置信区间和关键子组。
4. **运行性能**：Worker P50/P95/P99、超时、回退。
5. **信息边界**：不得读取未公开底牌、未来牌、随机种子或其他玩家私有状态。

实验必须预注册，冻结输入和随机域；探索、开发、确认数据分离。确认域不得用于调参。样本不足时结论为 INSUFFICIENT，不得晋级。

V2.4 C1 当前为 INSUFFICIENT，默认策略仍为 V2.1；R1 仍是实验策略，R2 仍为 FAIL。任何产品版本发布不得自动改变 AI 默认版本。

AI 纯算法变更通常不需要真机测试；只有同时改变 Android Worker、WebView 生命周期、原生桥接或硬件依赖时才增加相应设备测试。

## 4. 发布门禁与状态语义

### 4.1 强制门禁

正式 Release 候选必须满足：

- 相关自动化专项通过；
- Node 全量回归通过；
- Python 发布策略测试通过；
- Edge/浏览器离线关键路径通过；
- Android Debug 模拟器和 Release user 模拟器按发布矩阵通过；
- APK 包名、版本、签名、权限、debuggable、资源白名单和 SHA-256 校验通过；
- 备份恢复、资金账本、隐藏底牌权限、离线能力没有未解决的 P0 缺陷；
- AI 默认路由与验收报告一致；
- 报告明确标注未执行的真机测试。

### 4.2 发布状态

| 状态 | 含义 |
|---|---|
| candidate | 已生成候选包，但强制门禁尚未全部通过或仍待复核 |
| verified | 自动化、浏览器、模拟器和 APK 门禁通过；可为 emulator-only；等待发布决定 |
| released | 用户明确批准发布，发布资产与 manifest 对齐 |
| blocked | 存在门禁失败、签名/资源不一致、数据安全问题或未解决的强制项 |

`released` 不因缺少真机测试自动失败。若设备风险分类为 hardware-dependent，则必须完成对应真机验证；普通业务逻辑和已在模拟器等价验证的功能不要求真机抽样。

发布清单应独立记录：

- `deviceValidationStatus`：not-tested / emulator-only / physical-pass / physical-fail；
- `physicalValidation`：not-tested / pass / fail；
- 设备风险级别及理由；
- 自动化、浏览器、Debug AVD、Release AVD 的证据引用；
- APK SHA-256、签名证书指纹、源代码 commit 和资源 hash。

不得将 emulator-only 写成 physical-pass，也不得因为 physicalValidation 为 not-tested 就隐藏已经通过的模拟器结果。

校验器要求 verified 和 released 提供 `gateReport` 和 `gateReportSha256`。门禁记录绑定源码提交及 APK，逐项核对 Node、Python、策略目录、C1、浏览器、Debug AVD 和 Release user AVD 的回执、退出码和日志摘要。缺证、真机失败、风险与验证状态冲突均阻断。硬件依赖须提供对应真机通过记录。只有用户明确批准后才能设置 `userApproved=true` 并进入 released。

源码提交可为当前 HEAD 的祖先。原生及构建脚本按提交中的原始字节核对，Web 资源按同一提交的显式换行规则检出后与工作区、构建报告和 APK 逐项比较。元数据提交不得改变这些输入或换行规则。

## 5. 证据与报告要求

每次正式验收必须记录：

- 产品版本、源码 commit、AI 默认策略版本；
- Android versionCode/versionName、API、包名、签名证书指纹；
- APK SHA-256 和包内资源清单 hash；
- 测试命令、环境、退出码、通过/失败/跳过数量；
- AVD 名称、API、系统镜像类型、序列号（适用时）；
- 浏览器版本、视口和临时配置路径；
- 真机是否测试；若测试，记录型号和 Android 版本；
- 失败、复跑和降级处理，不得删除首次失败证据；
- 未测试项及其原因。

原始仿真区块、临时浏览器 Profile、截图、AVD 用户镜像和大体积日志可作为本机/独立归档证据保留，不要求全部进入普通 Git 源码提交；必须保留索引、hash 和恢复说明。

## 6. V2.4 当前测试策略落地结论

截至 V2.4 阶段8：

- Node：331/331 通过；
- Python 发布策略：4/4 通过；
- 浏览器：备份恢复、训练、复盘、音频、安全区和主要对战流程通过；
- Android：两台 API 35 隔离模拟器通过；
- Release：V15 / 11.4，非 debuggable、无 INTERNET 权限、149 项资源逐项校验；
- 真机：未测试，明确记录 emulator-only；
- AI C1：INSUFFICIENT，不晋级，默认 V2.1。

按照本规范，**V2.4 不需要为了补一个真机测试而重复所有既有测试**。当前真正的发布闭环工作是将已验证的工作区固化为可追溯 Git commit，从该 commit 重建 Release，并重新执行发布校验。若后续有真实手机，可做推荐抽样，不是默认阻断项。

---

## 7. 变更本规范

- 修改测试层级、强制门禁或状态语义时，必须同步更新 `tools/verify_release.py`、`tests/release_v24_test.py` 和本文件。
- 不得只改文档而保留相反的机器门禁。
- 不得为了让测试通过而降低既有账本、隐私、AI 晋级和 APK 签名要求。
- 新测试必须使用隔离数据和独立报告目录，保留历史证据。
