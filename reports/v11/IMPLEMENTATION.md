# 德扑训练营 v11 实施记录

2026-12-07 · Android 11.0 / versionCode 11 · 桌面离线版

[交付与验收](VALIDATION.md) · [截图](SCREENSHOTS.md) · [九人逐节点审查](../preflop-v11/TEACHING_COVERAGE.md) · [用户手册](../../docs/USER_GUIDE.md)

## T0 原工作区

在 main 的现有改动上增量实施，见[开始前 Git 状态](baseline-git.txt)。原有 UI v2、训练会话和测试修改已保留。未执行提交、推送、重置或清理用户数据库。基线来自工作区，升级样本来自单独保存的 v10-3 包，两者用途不同。原 187 项测试与五页截图均在改动前保存。

## T1 教学范围

- `preflop/nine-handed-teaching.js`、`preflop/library.js` 新增 71 个九人对抗局面。早位逐配对列出再加注、跟注及各自备选范围。LJ 起依据身后位置关系复用六人对抗分档，对开池者按九人范围过滤。翻后按 SB、BB、UTG 至 BTN 顺序判断位置。
- `preflop/ranges.js` 沿用原表。原 44 个节点的尺度、元数据及逐牌建议与基线摘要一致。不可达手牌保留未开池状态。覆盖报告由 `tools/preflop-coverage.cjs` 生成。
- `battle/preflop-policy.js` 限制九人 AI 继续使用原 8 个开池和 BB 对 SB，新增建议只供查表。翻前练习仍限六人。未更改对战引擎、机器人算法、账本、权益和河牌求解算法。

## T2 GTO 页面

`preflop/index.html`、`ui.js`、`style.css` 使用同一位置表和合法节点接口。移动端上方设置场景，桌面把设置与解释放在右侧。矩阵保留一个键盘停靠点，支持触摸、方向键和 Enter。斜纹与角标区分未开池和可选动作。深链接与浏览器返回恢复局面，旧来源链接显示降级说明。页面不再加载公开案例、导入管理和数值查询脚本，底层模块、导入库和场景题保留。更改「我的」链接文案。

## T3 对战

`battle/ui.js`、`style.css`、`table-view.js`、`config.js`。操作区在牌桌之后随页面滚动，键盘打开时使用原紧凑牌面。短屏九人桌缩小筹码锚点、头像与标记，保留触区。结算不跳焦点，最终桌面只读本人和公开记录。各池合计标为已分配，退款在明细单列。记录未读取时仅允许重试读取结算，禁止开始下一手。原 owner、命令版本、动画和锁保持不变。场次 5 和 6 改名精英场、大师场，其他配置不变。

## T4 首页

`index.html`、`web/home.js`、`web/product.css`、`equity.html`、`web/app.js`。研究卡片直接写入首页，不依赖历史服务。Android 原有资源白名单拒绝查询参数，因此采用 `equity.html#fixed` 直达既有翻前默认模式。原权益复盘、范围分析和 #backup 继续可用。精简版 Android 如缺少策略资产会标明不可用，本轮仅发布 strategy 版。

## T5 河牌

`strategy/decision.js`、`decision.css` 由研究和学习两个页面共享。修改同目录的 index.html、ui.js、style.css、learn.html、learn.js 和 learn.css。根据真实信息集重绘具体花色、行动频率、同基准 EV 差、条件回应和到达加权范围。频率最高与 EV 最高分别计算，缺值不作零，接近或质量不足时不突出单一结论。沿用研究页相对根底池误差目标与学习模型独立资格判断。研究以河牌起始筹码为基准，专题按当前决策增量换算 BB。保留异步任务、检查点及旧缓存。

## T6 本机头像

`assets/profile/avatars/` 提供 8 个原创扑克筹码主题 WebP，另保留 hero。修改 `web/player-profile.js`、首页、个人页与对战视图。新键 `river-notes.player-avatar.v1` 只存白名单 ID，姓名接口与备份格式保持不变。只刷新本人图像，机器人继续使用原会话分配。支持取消、恢复默认、保存失败重试及系统返回。未实现可选的本机照片上传。

首批 debug 的 WebView 在保存后立即强停有一次未恢复头像，等待两秒后可恢复。自 -2 构建起在 `HistoryStore.java` 的独立私有偏好文件同步提交头像，原生接口仅接受九个内置 ID，写入失败时恢复原值。旧头像键作为首次读取回退。桌面仍使用 localStorage。未修改 SQLite 结构和历史内容。

-2 在 480×728 WebView 会采用平板牌桌尺寸，首次进入需滚动才能看到完整九人操作区。[复现结果](short-table-before.log)已留档。-3 对此类短屏采用紧凑牌桌。测试先滚回顶部再检查按钮底边，避免自动滚动造成误判。

## T7 打包、文档与测试

- `tools/android_release.py`、`android/AndroidManifest.xml`、`android/src/org/rivernotes/poker/MainActivity.java` 同步版本、资源路径和 MIME。沿用本机签名及包名。未改写 v10 产物。
- 更新 README 和 docs 下的 SPECIFICATION、USER_GUIDE、GTO_DATA、BATTLE_GUIDE、LOCAL_RIVER、DEVELOPMENT 与文档索引。旧 JSON 文档保留格式参考。
- `tests/` 下覆盖教学完整性、矩阵与训练往返、对战布局及结算、资料存储、河牌比较、备份、升级与 WebView。新增的 Android 专用设备标识只匹配独立 AVD。每组可执行命令和证据见验收报告。

## 使用边界

原创教学，未经专业 solver 验证。九人分档只覆盖固定盲注、100 BB、无前注及单次对抗等已列条件。无多人翻前均衡求解。头像和用户名只保存在本机。签名沿用本地开发证书，不具备商店发布认证。最低 API 28 来自清单，实际设备验证范围见验收报告。
