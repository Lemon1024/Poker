# 德扑训练营 v11.1 对战体验与 AI 决策验收

2026-12-08 · [截图前后对照](v11.1/SCREENSHOTS.md) · [校准表和区间](v11.1/CALIBRATION.md) · [逐牌型实测](v11.1/probes.json) · [对战指南](../docs/BATTLE_GUIDE.md)

## 交付文件

产品版本 11.1，Android versionCode 12。下表保留当时的交付文件名和校验值，三个文件目前均不在本机交付目录。现行安装入口见[项目首页](../README.md#开始使用)。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| 正式 APK `poker-strategy-android-v12-release-3.apk` | 995385 | `ce5bf6729fc8e117a099c9e2e447de5d3dd17940eaecfdf1825239f1a965a019` |
| 调试 APK `poker-strategy-android-v12-debug-5.apk` | 995385 | `67c0a4d1ccec3fc8337549dd73ae1cfc6918d22c64f0d70d50f4d73f9b207bec` |
| 桌面 ZIP `poker-scenario-desktop-v12-5.zip` | 936686 | `44454aa661f06fd9a5be835db5545d488348a976ee5f2867bce65ed2b07d1c6f` |

包名 org.rivernotes.poker，minSdk 28，targetSdk 35。沿用本机证书，SHA-256 与 v11-release-3 相同，为 `9dfd897a34aa6e9247393a5e961d31b26179143edba8967c842a731bf29dbdf9`。正式包不可调试，调试包可调试。未增加运行时文件，原白名单和打包清单继续使用。逐包解压读取，三个包的 129 个 Web 文件与工作区逐项同哈希。[正式清单](android-build-strategy-v12-release-3.json) · [调试清单](android-build-strategy-v12-debug-5.json) · [ZIP 清单](desktop-scenario-v12-5.json) · [独立校验](v11.1/artifacts.json)

## T0 基线和复现

[Git 起点](v11.1/base.txt)为 main 的 af13d6021ee4271979651d338eb3decc3af3435a，已有未提交 v11、UI 和训练内容。当前工作区基线 [194 项通过](v11.1/baseline.log)。以 [v11-3 ZIP](desktop-scenario-v11-3.json) 作为旧机器人可复用快照。旧版真实交互[复现日志](v11.1/before.log)与[挑战复盘画面](v11.1/before/review-9.png)说明结算入口没有按模式限制。原大厅调用上手摘要与统计，个人页链接至历史及对战复练本。座位主标签直接读取 BattleTableLayout.role，昵称只在详情中可见。

旧版 bots.js 在条件摊牌估算之前即可返回加注，还会在 SPR 小于 1.1 且满足能力、强度阈值时将目标改为有效栈。常规跟注依赖牌力和价格阈值，showdown-policy.js 只有封闭行动且已排除直接加注时才参与。未发现盲注重复算作主动加注、查看他人底牌或牌局引擎重复扣款的证据。保留引擎、牌型评分、随机发牌、筹码规则、原六类角色及教学库。

## T1 与 T2 权限、大厅和牌桌

- [session.js](../battle/session.js) 的 canReviewCurrentHand 同时核对当前账户最后手牌、持久化训练模式、手牌已结束、会话 ID、手牌 ID、手数、记录模式与动作锁。缺字段拒绝。补码或重新买入后引擎清除当前手，复盘随之失效。
- [ui.js](../battle/ui.js) 移除历史页与标记操作。挑战桌没有教学摘要、重打、权益入口或机器人行动依据。保留事实性结算、公开行动和退款。训练桌按结算、继续操作、本手回顾排列。仅当前训练手可重打，使用独立练习状态。路由切换、跨窗口推进和离页取消旧任务。旧 hash 回大厅。[个人页](../profile/index.html) 清理对战链接，场景特训复练独立保留。
- [table-view.js](../battle/table-view.js)、[style.css](../battle/style.css)、[review.js](../battle/review.js) 统一昵称、独立头像、小型「你」标记、筹码及庄家 D。长名一行省略，完整姓名可从座位详情及无障碍标签读取。主池、边池、退款、多赢家、复盘和行动记录均使用昵称。引擎与 GTO 内部位置保留。大厅由配置生成场次，续局时不再次买入。[首页](../web/home.js) 同步模式说明。

## T3 与 T4 决策依据

[机器人实现](../battle/bots.js) 的 range-risk-1.1 是本地启发式模型。输入仅来自引擎对行动席的公开投影、角色及单独策略种子。诊断记录盲注、角色能力、相对位置、公开行动、主动层级、待行动压力、各对手有效投入、可争池、SPR、赔率、候选实付、样本及标准误、拒绝理由和最终动作。会话只延用原有允许的行动依据，不把诊断交给普通用户。

1. 复用原有位置与牌力模型及匹配的翻前教学分档作为候选。常规无人入池、有效深度至少 15 BB、未超过 4 BB 的非全下开池走位置先验。偏离教学条件的局面降低对固定表的依赖。普通加注、近一池和全栈金额在引擎上下限内去重。单次状态转移用于最终混合。
2. 用公开再加注层级、早位程度、尺度、跟注和后续街行动形成压力。先验宽度按 exp(−0.87 × 压力) 收缩，下界 3.2%。从预排序合法组合分层抽取，排除已知牌，翻后按当前公共牌相对牌力重加权。强度系数、区间和防御阈值均为工程近似，未拟合真实玩家。不会向教学矩阵写入频率或 EV。
3. 复用 createBattleAnalysis.estimate、engine.potLayers 和 splitAwards，处理多人、边池、平分及奇数筹码。终局只比较可争分配与本次净成本。尚有后续行动时，按位置、SPR、潜在跟入人数和能力折减实现率，同花牌隐含收益有上限。未行动玩家以弃牌近似并收取后续风险。加注分支假设最有投入意愿的一名可行动对手继续，并保留所有锁定投入。被跟注时收窄范围。该近似忽略部分多人再加注树和对手相互依赖。
4. 早期试算中，假设全桌都跟进会高估深筹全下的价值。最终分别评价风险与收益并折减过大尺度，深筹和弱牌先过滤，风格无法复活已剔除候选。没有采用统一降低激进概率、强制全桌弃牌或预设某个目标频率的方案。
5. 常规抽样 64 + round(32 × 能力)，封闭行动 144，支持配置 32～512 次及最多 512 个缓存状态，默认 128。上下界用于限制单步开销，采样误差另做敏感性检查。无效预算或推断失败时合法过牌或弃牌。随机流与发牌分离，不按训练和挑战调整底层策略。

## T5 对照模拟和限制

[AI-01～13 测试](../tests/battle-ai-decision.test.cjs) 与原引擎、摊牌、教学、公开视图和资金测试合并执行。[首次缺失能力的失败记录](v11.1/red-ai.log) · [复盘权限测试](../tests/battle-current.test.cjs) · [最终测试](v11.1/core-replay.log)

旧、新各 14 个固定桶 × 1,080 次，以及每桌型各 10,080 手自由仿真。新版共 254,529 次自由决策，非法、回退、已剔除动作复活均为 0。第二次运行与首次新版所有动作分桶一致。[完整表格](v11.1/CALIBRATION.md)含各房间、角色、桌型、街道、深度、人数、机会分母与 95% 描述区间。原始数据为 [旧固定](v11.1/base-fixed.json)、[新固定](v11.1/new-fixed-final.json)、[旧仿真](v11.1/base-free.json)、[新仿真](v11.1/new-free-final.json)。

- 面对 100 BB 直接推，混合测试牌的全下跟注在六人桌由 532/1,080 变为 53/1,080，九人桌由 394/1,080 变为 0/1,080。短码面对 3-bet 的主动全下从 281 与 227 次均降到 0。该题集不含 AA、KK、QQ。AA 单列后两桌各 1,080 次均保留价值再加注。
- 九人普通开池的混合桶 234 → 224，短码 224 → 223，区间重叠，无法据此认定总体显著改善。为辨别是否压制价值，另做 [64 个牌型条件的配对实验](v11.1/probes.json)。九人 100 BB 面对开池时 KQo 由 28/216 变为 0/216，KK 从 168/216 到 206/216。九人 18 BB 的 KK 面对 3-bet 仍主动全下 160/216。对紧范围的部分分界牌可能偏保守，不能推断普遍最优或真人胜率。
- P=200、C=100 的单挑终局，受控 20% 权益时增量 −40，0/1,080 跟注，损失 0。50% 权益时增量 +50，1,080/1,080 跟注。同一人工河牌分布穷举 990 个组合，用 200 个种子对照，64/96/144/512 次抽样的均方根误差依次为 5.39/4.72/3.78/1.96 个百分点。这只度量抽样波动，不能覆盖推断范围本身的误差。
- **固定题 p95 未达到原版 1.25 倍的建议目标**。旧 0.0085 ms，新 0.2166 ms。自由仿真 p95 为 1.4853 ms，p99 为 2.4197 ms，最大 89.02 ms，平均每手 8.81 ms。最终测试与模拟器及浏览器并发，存在宿主调度干扰。Node 校准直接调用策略函数。桌面离线版采用有上限的样本与缓存，Android 正式对局和重打均在 Worker 中计算。设备页面长任务另列。

## T6 回归证据

全量 Node 测试 202 通过、0 失败、0 跳过，正式构建再次执行通过。[单元日志](v11.1/core-replay.log) · [对战定向 82 项](v11.1/targeted-replay.log) · [构建与签名](v11.1/release.log)。离线 Edge 158.0.4370.61 主回归 14 组均返回 0。[退出码](v11.1/delivery/exits.txt) · [附加检查](v11.1/extra-delivery.txt)。其中备份与场景存储脚本使用源码，其余按 POKER_ENTRY 指向完整解压的最终 ZIP。源码与包内文件另有哈希复核。

| 项目 | 结果和证据 |
|---|---|
| UI-01～05 | [真实牌桌](v11.1/delivery/battle-browser/battle-browser.json)验证结算缺失重试、重打不改账、旧路由、历史保留和离桌。另做[权限专项](v11.1/access-delivery/result.json)，固定机器人和延迟回调，训练复盘启动 1、取消 1，其他窗口开新手后旧结果不出现。挑战启动 0。真实权益 Worker 见[结算专项](v11.1/delivery/battle-settlement-browser/battle-settlement-browser.json)。 |
| UI-06～08 | [48 组布局](v11.1/delivery/battle-layout-browser/battle-layout-browser.json)覆盖两桌型、两模式、12 个视口，含 16 字昵称、当前头像、无障碍标签、金额锚点及触控。两桌均实测庄家由第 0 席转至第 1 席，昵称与头像未变。[头像与冷启动](v11.1/delivery/v11-avatar-browser/log.txt) |
| UI-09 | [操作边界](v11.1/delivery/battle-action-browser/battle-action-browser.json)、[补码、短买入、退出及资金](v11.1/delivery/battle-cashflow-browser/battle-cashflow-browser.json)、[独立 IndexedDB 浏览器检查](v11.1/database-delivery.log)覆盖双窗口、补给幂等、异常回滚和迁移。主池 150、边池 140、退款 80 的断言保留。 |
| UI-10 | [首页与资料](v11.1/delivery/product-browser/product-browser.json)、[教学库 19,435 格](v11.1/delivery/preflop-library-browser/log.txt)、[玩练学](v11.1/delivery/play-learn-browser/play-learn-browser.json)、[河牌研究](v11.1/delivery/river-v11-browser/research.json)、[本机专题](v11.1/delivery/local-river-browser/local-river-browser.json)、[场景](v11.1/delivery/scenario-storage-browser/storage-browser.json)、[备份](v11.1/delivery/learning-backup-browser/log.txt)均通过。 |
| 研究联动 | [首轮旧期望失败](v11.1/browser/battle-river-browser/log.txt)。固定发牌下新 AI 产生不同下注路径，原底池 24、筹码 191 不再对应。改为从河牌前行动逐笔核算，确认 34、184，与[实际研究入口](v11.1/delivery/battle-river-browser/battle-river-browser.json)一致。原检查点与正式手未改变。 |
| 桌面覆盖 | [v11-3 → v11.1](v11.1/upgrade-delivery/upgrade.json) 同一隔离资料目录重启，核对姓名、账户与活动手、历史、训练、场景收藏、权益、检查点和合成旧导入共 8 组哈希，自选 ace 及高级场次名称正确。 |

在一次中间构建中，[玩练学检查](v11.1/final-checks/play-learn-browser/log.txt)在首页异步进度显示前读取到空字符串。脚本改为先等待进度可见，再核对已答 3 题及保存内容，保留全部原断言。最终包复测通过。

## Android

在专用断网模拟器 RiverNotes_V11_1207 上用 adb install -r 覆盖，不卸载、不清库。系统为 Android 15 / API 35，x86_64，WebView 124.0.6367.219。每次安装核对设备标识、已装 APK 的 SHA-256、版本和无 INTERNET 权限。正式版另查不可调试标记。设备脚本只在这台模拟器与匹配的开机标记上运行。

- [v11 原始样本](v11.1/android/prepare-v111-1796694149203/runtime.json) → [v11.1 初版升级](v11.1/android/check-v111-1796694166914/runtime.json)。7 组 SHA-256 全部一致，包含昵称、账户及九人挑战活动手、结算历史、训练进度与收藏、权益记录、河牌检查点和测试导入。自选头像 ace 单独相等。钱包 0 是带入后的真实余额，保留 5 手已结算记录。首次准备时[缺少原生检查点](v11.1/android/prepare-v111-1796694112694/runtime.json)，在 v11 页面真实运行并暂停求解后才冻结样本。
- 初版挑战桌有一次同步决策耗时 60.6 ms。第一次移到后台时，[WebView 拒绝 Worker 的 importScripts](v11.1/android/worker-v111-1796694957375/runtime.json)，10 次调用触发安全回退。现复用页面已经加载的函数创建本地 Blob Worker，不需要额外请求或放宽 CSP。引擎、教学、策略共 7 个模块仅将匿名包装命名以供离线复用，[逐文件对照](v11.1/policy-equivalence.json)核对去除这一差异后的代码与校准包一致。
- [正式对战复测](v11.1/android/worker-v111-1796695339176/runtime.json)记录 14 次训练与 13 次挑战后台决策，主线程策略调用和回退均为 0。同期浏览器记录到 4 个页面长任务，分别为 209、51、84、67 ms。记录覆盖页面绘制、操作和截图，不能从该指标单独判断成因。
- [并发专项](v11.1/worker-delivery.log)在本地拦截 Android 来源请求，页面载入后拒绝所有资源加载。两个并发动作均只向后台传入请求编号、当前行动席视图、该席角色和策略种子，结果与同种子的同步决策一致。写入时仍由原有事务校验会话与手牌版本，并发只推进一次，过期请求返回 STALE，相同命令重试保持幂等。后台超过 8 秒或初始化失败时沿用策略预算耗尽的合法过牌或弃牌。该时限是异常保护，校准使用固定采样数。

- 从[重打前的活动桌样本](v11.1/android/before-replay-v111-1796695459270/runtime.json)覆盖安装[最终 debug](v11.1/android/replay-v111-1796696010119/runtime.json)，7 组摘要和头像再次完全相同。训练重打共处理 3 个机器人动作，退出时逐项比较正式账户未变。下一手不再显示旧复盘。九人挑战核对昵称、结算与旧 hash，无复盘入口或分析结果。首次安装时 [adb 达到 180 秒时限](v11.1/android/replay-v111-1796695518246/runtime.json)，等模拟器响应恢复后同包原位安装成功。
- [正式 APK 覆盖与冷启动](v11.1/android/release-v111-1796696074911/runtime.json)通过。安装后 SHA-256 与交付清单相同。启动耗时 1,840 ms，系统无障碍树查到保留的用户昵称、翻前求解与河牌研究。首版曾因系统界面无响应弹窗导致[检查超时](v11.1/android/release-v111-1796694201811/runtime.json)。恢复后复验，未清空模拟器。详细交互、计时及数据摘要取自与正式版 129 项 Web 资源一致的调试包，正式版仅做安装、签名与首页验证。

### 最终 Android 性能记录

[最终设备日志](v11.1/android/replay-v111-1796696010119/runtime.json)中，Worker 耗时从收到请求算到决策返回前，不含传输、动画或数据库写入。分位数用排序后第 ceil(p × n) 项。样本较少，仅说明本次执行。

| 场景 | 决策 | 中位数 | p95 | p99 | 主线程策略调用 / 回退 |
|---|---:|---:|---:|---:|---:|
| 六人训练含重打 | 13 | 10.8 ms | 51.4 ms | 51.4 ms | 0 / 0 |
| 九人挑战 | 12 | 0.6 ms | 25.5 ms | 25.5 ms | 0 / 0 |
| 合计 | 25 | 2.8 ms | 44.5 ms | 51.4 ms | 0 / 0 |

全页 PerformanceObserver 仍记录到 247、62、91、68 ms 四个长任务，包含切换、绘制及交互阶段。旧版未记录同条件的全页长任务，无法确认是否新增或保证无卡顿。确认本次所有正式对战和训练重打采样均在后台完成。整体功能、资金与校准安全检查通过，固定题相对耗时未达到建议值，界面流畅度仍需真机对照。

## 复验方式

在项目根目录按[开发指南](../docs/DEVELOPMENT.md)配置 Playwright、Edge、JDK 17 和 Android SDK。基线解压到独立目录，保留 v11 原包。校准会写同名数据文件，复跑时先保留已有证据。BATTLE_SUFFIX 可选择其他后缀。

```powershell
Expand-Archive dist/poker-scenario-desktop-v11-3.zip .work/v111/base
node --test tests/battle*.test.cjs
node --test tests/*.test.cjs
node tools/battle-v111.cjs base fixed
node tools/battle-v111.cjs base free
$env:BATTLE_SUFFIX="-final"
node tools/battle-v111.cjs new fixed
node tools/battle-v111.cjs new free
node tools/battle-v111-probes.cjs
python tools/scenario_desktop.py
python tools/build_android.py --edition strategy --mode debug --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
python tools/build_android.py --edition strategy --mode release --jdk .work/toolchain/jdk17.0.21_1 --sdk .work/toolchain/android-sdk
python tools/report-v111.py
Expand-Archive dist/poker-scenario-desktop-v12-5.zip .work/v111/replay
$env:POKER_ENTRY="$PWD/.work/v111/replay/index.html"
foreach ($line in Get-Content reports/v11.1/delivery/exits.txt) {
  $s=$line.Split(' ')[0]
  $env:POKER_REPORT_DIR="$PWD/.work/recheck/$s"
  New-Item -ItemType Directory -Force $env:POKER_REPORT_DIR
  node "tests/$s.cjs"
  if ($LASTEXITCODE) { throw $s }
}
$env:POKER_REPORT_DIR="$PWD/.work/recheck/access"
node tests/battle-access-browser.cjs
node tests/battle-worker-browser.cjs
$env:POKER_REPORT_DIR="$PWD/.work/recheck/upgrade"
$env:POKER_FROM_V11="1"
node tests/v11-upgrade-browser.cjs both dist/poker-scenario-desktop-v12-5.zip
$env:POKER_BATTLE_DB_BROWSER="1"
node --test tests/battle-session.test.cjs
```

### 设备复验

以下为本轮实际使用的分阶段命令，区分初次升级、后台策略和训练重打。各项前置牌桌、版本和冻结样本见上文记录。原样本文件以独占创建保护，复跑需使用同规格的隔离样本环境，不能在升级后的原设备上降级照抄整套命令。

```powershell
$deviceArgs = @('--serial','emulator-5632','--avd','RiverNotes_V11_1207','--adb','.work/toolchain/android-sdk/platform-tools/adb.exe')
node tests/android-emulator.cjs --prepare-v111 --apk dist/poker-strategy-android-v11-debug-3.apk @deviceArgs
node tests/android-emulator.cjs --check-v111 --apk dist/poker-strategy-android-v12-debug-2.apk @deviceArgs
node tests/android-emulator.cjs --before-worker-v111 --apk dist/poker-strategy-android-v12-debug-3.apk @deviceArgs
node tests/android-emulator.cjs --worker-v111 --apk dist/poker-strategy-android-v12-debug-4.apk @deviceArgs
node tests/android-emulator.cjs --before-replay-v111 --apk dist/poker-strategy-android-v12-debug-4.apk @deviceArgs
node tests/android-emulator.cjs --replay-v111 --apk dist/poker-strategy-android-v12-debug-5.apk @deviceArgs
node tests/android-emulator.cjs --release-v111 --apk dist/poker-strategy-android-v12-release-3.apk @deviceArgs
```

最低 API 28 仅由清单验证。未测试物理手机、其他厂商 WebView 或其他桌面浏览器。全部升级使用隔离样本，没有打开个人牌局库。未修改签名材料、牌局引擎规则、发牌随机流、数据库结构或原备份边界。
