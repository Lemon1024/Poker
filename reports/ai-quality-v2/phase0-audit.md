# Phase 0 · 工作区与实验边界

- git status --short 记录 86 个 M 和 78 条未跟踪项。见 status-before.txt 及 stat-before.txt。没有切换 Git 基线。
- A 为 .work/humanization-base，复核上一轮 hashes-before.json 全部 19 项，核对 battle-increment.diff、7 项依赖和报告。使用原工具在本轮目录复跑，剔除时间后两组汇总逐字段相同，A 和 B 分别为 7.300250771604938 和 7.067611882716049 BB/固定节点。
- B 为本轮开工时 .work/ai-quality-v2-baseline，174 个源码与工具文件的 SHA-256 全部与工作区相符。对照一律使用 B，原始 A 仅作历史对照。开工 Node 219/219，日志和退出码见 node-before.log、exits.txt。
- Phase 1 先以独立五张牌枚举核验听牌、花色转换、补牌去重和组合阻断。Phase 2 再验证联合响应、退款、再加注、边池、奇数筹码和 Worker。两关通过前不调策略。
- Phase 3 重点检查翻前首入与翻牌主动线。Phase 4 对齐模式并验证画像机会。Phase 5 真实引擎按独立种子区块配对，预先关注翻前首入机会、翻牌可持续下注机会及各深度。使用不依赖候选动作的对照场景划分，报告所有组。Phase 6 复核全部门槛。未达推广条件时保留稳定策略。
