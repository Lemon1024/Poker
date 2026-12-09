# V2.2 接入前审计

2026-12-09，HEAD 3ff8556。开工 Git 状态、diff 和基线摘要见 status-before.txt、stat-before.txt、hashes-before.json。对照发布后的 192 项 SHA-256，差异仅为 motion.js 及三份 Android/展示测试。check-freeze.cjs 复算 15 个仿真输入逐字节一致。原 gate 为 PASS，+6.72 [5.96,7.53] 属于 V2.1 对 B。只读 snapshot 保存入口、策略及依赖。

|入口|调用与边界|
|---|---|
|首页 index.html|依次加载 bots → stable-bots → value-bots → value-release → session → store。web/home.js 读取对战账户，链接进入 battle/index.html。首页本身不发起 AI 决策。|
|对战主线程|BattleStore.execute → BattleSession 的 bot 命令 → botView(engine.view, 公开画像) → BattleBots.decide → engine.act。事务校验账户、命令和牌局版本。|
|Node|session.js 的 opponents() 默认 require("./value-release")，可通过现有 bots 注入接口选择策略。|
|离线 Android|appassets HTTPS 白名单 → 同一页面 → store.js decisionWorker 序列化工厂及本地结果到 Blob → decideWorker。只传 id/view/profile/seed，按 id 收取 action/rngState/basis，提交前再校验版本。|
|回退|8 秒超时或异常终止 Worker，清空 pending，主线程以原 seed、samples=0 选择合法安全动作，保留一次 RNG 推进。过期回包不能提交。|

V2.1 和空参数都使用 createBattleValueBots(createBattleStableBots())。stable 显式选内部 B。B 用独立内嵌 texture、reads、bluff.response、model.raised 的单个 cover 加锁定席位和 review.estimate。B 的压力分支又单算一次 EV。V2.1 adjust 覆盖翻牌首注及再加注防守，另算一次三分支 EV。两者均未调用外部 BattleResponse.evaluate。只有历史 v2 的 createBattleBots 使用外部 BattleBluff 和 BattleResponse，按响应集合计算权益。独立 bluff-policy.js 负责线路和频率，内嵌版本还含概率。不能删除冻结依赖。

决策 RNG 用会话 botRng 单步推进，权益用隔离的固定采样流，发牌由 engine 负责。稳定策略 finish 校验合法性，最终均由 engine.act 拒绝非法动作。session 只保存精简 basis，不保存候选诊断。Solver 由显式 riverStudy 绑定，普通对局无此绑定。

## 候选路由及运行证据

首页和对战页在 value-release 之后、session 之前加载 postflop-policy 和 strategy-evaluator。只有 aiQuality=v22 才用 createBattleEvaluator 包装 V2.1。首页的大厅、续局链接及 enter 后的跳转均保留该参数。Node 显式注入 BattleSession.apply 的 runtime.bots，工厂调用与 tests/battle-v22-runtime.test.cjs 一致。Android 限定 HTTPS 内置主机、GET 和两个精确 HTML 实验 URL，其他带参数资源继续拒绝。Blob 内联相同策略和公开范围生成器，所有入口的 V2.2 decideWorker 委托给同步 decide。

V2.2 翻前原样返回 V2.1，翻后继续取其特征、候选尺度和风格先验，重新调用外部 BattleTexture、BattleBluff.line、BattleResponse.probabilities/evaluate、review 的联合抽样及 engine 的分层和分奖。复用历史 bots.js 的 distribution，未用该版本的 decide。先运行冻结策略有额外耗时。这样可直接保留冻结的翻前行为、短码防守和一次 RNG 推进。下注、半诈唬与诈唬都通过同一 evaluator 比较净值，旧分支 EV 不进入计算。只在价值下注误差带内偏好已验收的翻牌尺度。

测试把对手愿意支付的价格从小注改为大注，选中尺度跟随改变，V2.1 和随机状态不变。计数器只在传入 stats 时启用，不进入 basis、对局记录、Worker 消息或挑战界面。详情见 response-integration.json、test-results.log 和 worker-v22.log。
