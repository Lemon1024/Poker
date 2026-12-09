# V2.3 开工审计

工作树基于 3ff8556，共 873 条已有状态，包含已改源码、R1/R2 研究模块和仿真记录。详见 [工作树](status-before.txt)、[差异](stat-before.txt)、[提交](head-before.txt) 和 [资源指纹](hashes-before.json)。以工作树为准，保留已有文件。Android 版本码 14，版本名 11.3，139 个离线资源，dist 下 6 个 APK。tools/android_release.py 组合 ASSETS 和 STRATEGY_ASSETS，由构建脚本打包，MainActivity.java 再限定 appassets 可读路径。battle、web、strategy 中未发现 mp3、wav、ogg、m4a，牌桌无 AudioContext 或 speechSynthesis。

- 正式入口使用 V2.1，aiQuality=v22 进入 R1。R2 未通过，保持独立研究。V2.1、R1、R2 冻结清单分别涵盖 15、43、73 个文件。包含产品宿主的旧字节在 baseline 下按相对路径附加 .txt 保存，历史指纹与现行宿主分别校验。策略、发牌、Worker 计算与随机参数不变。
- IndexedDB river-notes.battle 版本 2。account 以外部键 active 存 schema 2，commands 主键 commandId，events、hands、learning 主键 id。hands.revision 唯一索引按 version 排序。apply 在读写事务中提交，命令核对账户版本、桌号、手号和手版本。原校验为钱包加桌上余额等于 grants 加 net，各组 net 总和等于账户 net。
- settle 更新 stacks、统计、lastHandId，保存 settled 事件和按座位过滤的手牌记录。手牌结束后私有 hand 仍在，补码和重新买入将其清空。原 loadLast 和 canReviewCurrentHand 只认 finished 的 hand，导致转账后丢失本手入口。需核对桌号、模式、手号和序号再读取。
- 6/9 人共用 shell，依次为状态、牌桌、结果、footer、上次动作、记录和抽屉。between 位于 footer 内，在结果下方随页面滚动，原 ResizeObserver 只测 footer。新操作栏需要独立定位并按实测高度预留空间。
- BattleRiver.link 传递 board、pot、stack、bb 和位置。strategy/ui.js 从 hash 初始化公共牌和 OOP/IP 范围，范围编辑器使用 52 张牌选择器。history 选择决策节点，hand 只选择已求解组合。需要携带行动方本人组合，并让编辑走输入失效及重新求解流程。
- 六场价格放在会话层的场次配置中，以保护仿真依赖的 battle/config.js 字节。所有训练消费独立记账，不更改历史 hands 或影子对手画像。
