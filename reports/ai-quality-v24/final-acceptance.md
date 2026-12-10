# V24-C1 · INSUFFICIENT，禁止晋级

机器结论见 release-gate.json。正式默认保持 V2.1，R1 仅实验，R2 保持 FAIL。确认域 2304 手，11 手首次出现动作差异，10 手净结果不同，未满足 200 手的预登记要求。A 为 -11.632、B 为 -10.916 BB/100，配对差 **+0.716 BB/100，95% CI [-0.716, 2.257]**。区间下界低于 -0.25，半宽超过 1，各子组有效差异均不足。未产生候选提交，不能据工作区指纹晋级。开发域和探索域结果单列，不与确认域合并。

237 个首个合格节点的响应 Brier 为 0.738，Log Loss 为 2.246，ECE 为 0.266。下注与过牌误差 MAE 各为 11.501、11.164 BB，估计区间对实际轨迹的覆盖率仅 26.16% 和 6.75%。事后双轨迹遗憾为 2.011 / 1.941 BB。预测器未变，不能将轨迹差异宣称为校准改善。该区间只反映模型抽样误差，未覆盖实际发牌、对手行为等完整不确定性。

确认域两组各自完整结算，无非法动作、筹码差额或公开输入越界。等筹码仿真未触发边池，边池规则另由产品测试覆盖。开发域 Edge Blob Worker 504 次计时，P50 / P95 / P99 为 0.7 / 7.1 / 8.9 ms，0 次超时。详见 simulation-summary.json、calibration.json、performance.json 和 first-divergence.json。

## 复核

35 个冻结文件前后相同。56 个按 48 手分片的 JSONL 文件已由三域 2688 手配对重放逐字节复核，另用独立计数核对差值和样本数。每手独立重置。`node research/v24/experiment.cjs check` 只读校验指纹和原始数据，复算汇总、置信区间和机器门槛。首次生成的顺序见 `reports/product-v24/phase6/commands.json` 对应 freeze、explore、develop、c1-worker、confirm、replay、report、check。先完成 unit 并登记 unit-evidence.json。所有生成器独占创建，禁止在当前证据目录重做实验。下一候选须使用新预案和新域。
