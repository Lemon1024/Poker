# 场景特训 v10 实施记录

## SC-00 工作区基线

开工时 Git 已有 41 个跟踪文件差异，另有未跟踪的 battle、profile、strategy/local-*、training/map.js、tools/android_release.py、测试及旧产物等。保留原工作区和原来的删除状态。未创建分支或提交，未清除真实记录。项目内没有额外 AGENTS.md，遵循用户给出的全局约束。

- 已有功能包括 v9 首页、六人 35 节点教学表、部分九人教学、5 个公开翻前案例、翻前 JSON 导入、旧训练地图与本机存档。没有完整的标准桌翻后范围和前序策略。
- 旧河牌专题有三组离线样例、Worker 与独立最佳应对。核实 solver.js 只支持双人、等剩余正整数筹码、零抽水、每方最多 64 个未阻断正权重组合、1～2 个开注及每条路径至多一次加注。evaluate.js 同时返回模型单位和底池比例，按每 BB 模型单位换算原始金额。旧专题原来按隐藏的具体尺寸给出动作，本次改为按方向合组。
- 旧键 river-notes.training.v1，内部 schema 2，含 round、mistakes、events、archives、rechecks。保留原教学记录与版本，缺来源记录按 legacy_teaching 解析。新题独立使用 IndexedDB river-notes.scenario.v1，旧教学备份不包含新的数值训练进度。
- 原 tools/package_desktop.py 和 tests/desktop.cjs 在开工前已处于删除状态。新增独立 ZIP 打包入口复用 Android 资产清单，避免将旧 staging 拷回工作区。

## SC-01～04 目录、合同与河牌

课程数据在 training/scenarios.js 和本目录 syllabus.json。固定 1 + 6 + 5 章，BB 对 SB 时 BB 有位置，MP 对应九人 LJ。六人 60、九人 6 为计划目标。自定义 66 个单元独立统计。先运行河牌批次并用 --m1 发布，再接入多街批次。最初 44 个河牌模型 1,245 题，通过补充行动线后河牌增至 1,257 题。

正式题包位于 data/training，index.js 引用按对抗和街道分块的内容寻址文件。每条题目包含模型、结果、信息集、精确手牌和合组版本，按实际到达过滤。完整模型、位置、范围与权重、树、预算、终止、质量和指纹见 quality.json。完整平均策略保留于开发机 .work 缓存，可以按下文重算。脚本先验证全部输入与覆盖，再原子替换索引。移动端只读取当前课题块。没有从教学表或权益值生成动作概率。

## SC-05～06 交互和进度

从首页「练」进入大厅，选「场景特训」后选择来源、视角、章节、街道和主题。过牌与下注、弃牌与跟注、加注按节点显示。题面和历史保留已发生金额，下一步加注不提供尺寸。单节点提交即反馈。频率输入用整数百分比，接近度按总变差，按最大余数计算最优输入误差。

动作评分比较同一精确组合的当前增量 EV。按固定后续策略枚举误差界和 0.02 BB 教学容差做区间比较，另用频率、加权损失和检查点漂移判断残余。可利用度仅用于全局筛选。其余样本显示参考，不自动记为错误。重点复练优先同单元同主题未练题，也可选原错题和收藏。首次成绩独立，题目及候补和反馈快照随轮次冻结。版本冲突或写入失败不会推进游标。记录页保留旧成绩，同源学习链接核对完整身份。

## SC-07～08 多街与边界

所有翻后来源均为原创给定范围。初始 20 BB，无前注、无抽水，未入池的盲注作为死钱。范围权重为显式建模假设，独立乘积剔除冲突后归一化。忽略已弃牌者的条件牌张信息。每个起点只考虑两人争池。自定义河牌直接指定河牌范围，只有从翻牌开始计算的连续行动树计入三枪防守。

88 个翻牌模型使用每街可过牌或一次投入剩余筹码的受限树，未弃牌时完整发出后续公共牌。两组扩展模型限定每街 OOP 先过牌，IP 可以过牌或下注，翻牌面对下注可弃、跟或加注，转河面对下注只保留弃、跟。每一对合法底牌逐一枚举 45 × 44 个有序结果。双方行为更新后街到达，导出筛选不会改变发牌分布。T08 有 BTN 对 BB 和 BTN 对 UTG 两章，R07 仅 BTN 对 BB 的 OOP。全库 25 个主题均有题，不代表每个章节都提供每个主题。

## SC-09～10 复现与交付

在项目根目录用 Node.js 24 运行。重算可按 Ctrl+C 暂停，重新执行从已写完的检查点继续。生成时如有预算耗尽或验证失败则停止发布。

```powershell
node tools/scenario-river.cjs
node tools/scenario-pack.cjs --m1
node tools/scenario-streets.cjs
node tools/scenario-lines.cjs
node tools/scenario-audit.cjs
node tools/scenario-pack.cjs
node --test tests/*.test.cjs
```

离线转移使用下列命令。导出路径须尚不存在。导入器只接收与本地已核验发布清单匹配的完整数值块，重新核对模型、来源、金额、行动、手牌与摘要后切换。不会接受任意第三方格式或把未验证外部声明当作已收敛模型。无需在手机端导入大文件。

```powershell
node tools/scenario-exchange.cjs export .work/transfer.json
node tools/scenario-exchange.cjs import .work/transfer.json
```

具体测试、截图、构建路径与未测范围见 VALIDATION.md。逐格数据见 COVERAGE.md 和 coverage.json。算法、精度及独立复算见 MATH.md。
