# 河牌牌力语义审计

按冻结源码逐行定位。下表编号适用于文末每个命中点。纯界面字段、局部数值和同名变量保留在索引中以便排除。历史统计不改口径。

|编号|现义 → 需要的语义|策略影响|复盘及重漏风险|
|---|---|---|---|
|A|postflop-policy 的口袋对、同 rank 或 ≥ 顺子 → 最少必要私牌是否参与组成对子及以上的主体|河牌拆分为私牌成牌、改善、共享和踢脚。前街保留原口径|原来会漏公三条强踢脚、误收被覆盖底对。只计一个主类别|
|B|shared 比分相等 → 公共五张等值|不据此主张独占价值，也不推断所有对手必平|共享和所有人平局分开记录，避免多算独占强牌|
|C|uniqueBest 对所有合法组合严格胜出 → 仍作独赢证明|保留坚果与弃牌保护|不能代替改善判断，避免漏掉非坚果强牌|
|D|catch / bluffCatch 原按单挑已成牌 ≤ 两对 → 按价格、私牌和对手范围分层|单独标记一对、两对、公共牌和三条以上，跟注按增量 EV|不能把所有防守当抓诈唬，另记和局及弱价值|
|E|canPressure 和纯诈唬原依赖 !made → 阻断、弃牌率及相对摊牌价值|高踢脚改善需保留摊牌价值，听牌只在未发完时生效|避免公三条高踢脚被记作空气|
|F|value / thin-value 按更弱支付和条件权益 → 仍逐尺度评估|不从有对子直接推导可下注|诊断按最终选择唯一标记，记录所有候选，避免重复累计|
|G|前街类别或 legacy made → 保持原角色、保护和听牌筛选|V2.1、R1、stable 输入冻结|保留历史机会口径，禁止跨口径合并|
|H|分数、EV、数值或界面同名属性 → 保留原单位和类型|无成牌策略分支|无新增分类，不能拿数值真值推断私牌成牌|
|I|复盘文案、仿真与门槛分组 → 区分基线机会和所选动作|不反写策略|分组可重叠，分母分别报告|
|J|局部 made 是同花位掩码 → 继续比较同花强度|不作布尔判断|无混用，不计入私牌命中|

河牌定义取最少必要底牌，等价时按牌 ID 升序。若类别相同且对子、两对、三条、四条主体不变，仅改善副牌，则属于 kickerImproved。更高顺子和更高同花提升主体，高牌改善单列。sharedBoard 只说明自己与公共牌等值。showdownValue 为对应公开范围下的权益，缺少范围时留空。QQQ72 加 98 的最佳五张为 QQQ98，说明书将其列为不改善有误。补用 QQQAK 加 98。顺子没有踢脚。

## 逐行索引


### battle/action-panel.js

4 value(H) · 81 value(H) · 166 value(H) · 167 value(H) · 189 value(H) · 190 value(H) · 191 value(H) · 232 value(H) · 233 value(H) · 273 value(H) · 282 value(H) · 285 value(H) · 289 value(H) · 319 value(H)

### battle/bluff-policy.js

22 hand.category(G) · 25 hand.category(G) · 35 pure-bluff(G), strategyClass(G)

### battle/board-texture.js

46 value(H) · 47 value(H) · 48 value(H) · 121 made(J) · 207 made(J) · 209 made(J) · 218 made(J)

### battle/bots.js

97 made(A) · 98 value(H) · 115 everyoneTies(C), uniqueBest(C) · 155 made(A) · 159 everyoneTies(C), uniqueBest(C) · 171 uniqueBest(C) · 178 uniqueBest(C) · 221 everyoneTies(C) · 233 value(H) · 238 value(H) · 263 value(H) · 336 made(A) · 346 value(H) · 349 value(H) · 352 value(H) · 366 value(H) · 390 value(H) · 411 value(H) · 467 value(H) · 491 strategyClass(F) · 492 strategyClass(F), value(F) · 493 strategyClass(F) · 495 strategyClass(F) · 499 calledShare(F) · 522 strategyClass(F) · 529 strategyClass(F) · 550 value(H) · 553 strategyClass(F) · 577 value(H) · 580 calledShare(F), value(H) · 581 weakerCalls(F) · 582 value(H) · 592 strategyClass(F), value(H) · 597 value(H) · 609 value(H) · 610 value(H) · 615 strategyClass(F), thin-value(F), value(F) · 649 strategyClass(F)

### battle/chips.js

5 value(H) · 6 value(H) · 7 value(H) · 8 value(H) · 9 value(H) · 10 value(H) · 11 value(H) · 12 value(H) · 30 value(H) · 32 value(H) · 43 value(H) · 48 value(H) · 49 value(H) · 92 value(H)

### battle/engine.js

7 value(H) · 8 value(H)

### battle/motion.js

6 value(H) · 41 value(H) · 44 value(H)

### battle/postflop-policy.js

9 made(A) · 10 shared(B) · 11 bluffCatch(D), hand.category(A), made(A), shared(B) · 23 uniqueBest(C) · 24 canPressure(E), made(A), shared(B) · 26 canPressure(E), made(A), shared(B) · 27 bluffCatch(D), canPressure(E), catch(D), shared(B) · 28 made(A), missedHeroDraw(E) · 34 value(H) · 35 value(H) · 36 value(H) · 39 value(H) · 46 shared(B), value(H) · 47 value(H) · 57 hand.category(A), made(A) · 58 hand.category(A) · 60 made(A) · 68 canPressure(E) · 71 made(A) · 74 canPressure(E), made(A) · 75 canPressure(E) · 80 canPressure(E), made(A) · 84 made(A) · 86 thin-value(F), value(F) · 88 made(A), thin-value(F), value(F) · 90 made(A), pure-bluff(E) · 98 made(A) · 103 catch(D), value(H) · 104 hand.category(A), made(A) · 105 value(H) · 108 calledShare(F), strategyClass(F) · 109 value(F) · 112 shared(B) · 113 pure-bluff(E) · 114 pure-bluff(E), weakerCalls(F) · 115 pure-bluff(E), value(F) · 118 canPressure(E) · 120 pure-bluff(E) · 121 value(H) · 123 made(A) · 126 value(H) · 132 strategyClass(F) · 133 calledShare(F)

### battle/review.js

231 pure-bluff(I), thin-value(I), value(I) · 236 strategyClass(I)

### battle/river-policy.js

15 value(H)

### battle/river.js

22 value(H) · 41 value(H) · 42 value(H) · 43 value(H)

### battle/session.js

12 value(H) · 17 value(H) · 20 value(H) · 21 value(H)

### battle/showdown-policy.js

19 value(H) · 23 value(H)

### battle/stable-bots.js

2 shared(G) · 79 hand.category(G) · 89 pure-bluff(G), strategyClass(G) · 111 shared(G) · 331 made(G) · 332 value(H) · 349 everyoneTies(C), uniqueBest(C) · 389 made(G) · 393 everyoneTies(C), uniqueBest(C) · 405 uniqueBest(C) · 412 uniqueBest(C) · 455 everyoneTies(C) · 467 value(H) · 472 value(H) · 497 value(H) · 570 made(G) · 580 value(H) · 583 value(H) · 586 value(H) · 600 value(H) · 621 value(H) · 650 value(H) · 674 strategyClass(G) · 675 strategyClass(G), value(G) · 676 strategyClass(G) · 678 strategyClass(G) · 682 calledShare(G) · 705 strategyClass(G) · 712 strategyClass(G) · 733 value(H) · 736 strategyClass(G) · 761 value(H) · 763 calledShare(G), value(H) · 764 weakerCalls(G) · 765 value(H) · 775 strategyClass(G), value(H) · 783 value(H) · 784 value(H) · 789 strategyClass(G), thin-value(G), value(G) · 821 strategyClass(G)

### battle/store.js

47 value(H) · 60 value(H) · 61 value(H) · 62 value(H) · 63 value(H) · 77 value(H) · 78 value(H) · 79 value(H) · 157 value(H) · 192 value(H) · 193 value(H) · 194 value(H)

### battle/strategy-evaluator.js

24 catch(D) · 35 value(H) · 53 value(H) · 54 value(H) · 55 value(H) · 56 value(H) · 100 made(A) · 136 canPressure(E), made(A), shared(B) · 163 strategyClass(F) · 183 strategyClass(F) · 184 strategyClass(F), value(H) · 186 strategyClass(F) · 187 strategyClass(F) · 192 catch(D) · 205 calledShare(F) · 206 weakerCalls(F) · 222 strategyClass(F) · 225 calledShare(F) · 228 value(H) · 237 strategyClass(F)

### battle/table-view.js

240 value(H) · 242 value(H)

### battle/ui.js

46 value(H) · 48 value(H) · 52 value(H) · 54 value(H) · 207 value(H) · 259 value(H) · 277 value(H) · 278 value(H) · 279 value(H) · 519 value(H) · 520 value(H) · 573 value(H)

### battle/value-bots.js

7 value(H) · 9 made(G) · 15 made(G) · 19 hand.category(G) · 24 strategyClass(G) · 32 value(H) · 39 weakerCalls(G) · 40 strategyClass(G) · 42 calledShare(G), value(H) · 43 calledShare(G) · 44 calledShare(G), strategyClass(G), thin-value(G), value(G) · 48 strategyClass(G) · 50 pure-bluff(G), strategyClass(G) · 58 calledShare(G), value(H) · 61 value(H) · 62 value(H) · 67 strategyClass(G), value(H), weakerCalls(G) · 68 strategyClass(G) · 69 calledShare(G) · 72 made(G)

### battle/value-release.js

10 value(H)

### web/app.js

88 value(H) · 90 value(H) · 108 value(H) · 141 value(H) · 173 value(H) · 284 value(H) · 285 value(H) · 291 value(H) · 329 value(H) · 330 value(H) · 331 value(H) · 370 value(H) · 373 value(H) · 374 value(H) · 381 value(H) · 382 value(H) · 383 value(H) · 415 value(H) · 416 value(H) · 421 value(H) · 438 value(H) · 462 value(H) · 476 value(H) · 510 value(H) · 516 value(H) · 549 value(H) · 556 value(H) · 559 value(H)

### web/backup.js

1 shared(B) · 118 value(H) · 119 value(H) · 231 value(H) · 232 value(H) · 247 value(H)

### web/checkpoint-store.js

12 value(H) · 14 value(H) · 15 value(H) · 16 value(H)

### web/equity.js

52 value(H) · 269 value(H) · 270 value(H)

### web/home.js

22 value(H) · 25 value(H) · 29 value(H) · 35 value(H) · 39 value(H) · 44 value(H) · 164 value(H)

### web/navigation.js

67 catch(D)

### web/numeric-range.js

15 value(H) · 16 value(H) · 17 value(H) · 39 value(H)

### web/player-profile.js

8 value(H) · 9 value(H) · 12 value(H) · 27 value(H) · 28 value(H)

### web/range-editor.js

13 value(H) · 17 value(H) · 47 value(H) · 52 value(H) · 53 value(H) · 75 value(H) · 85 value(H) · 92 value(H) · 94 value(H)

### web/runner.js

20 value(H) · 23 value(H)

### tools/battle-v111.cjs

62 value(I) · 93 value(I)

### tools/bench_river.cjs

95 value(I)

### tools/bench_river_worker.cjs

65 catch(I)

### tools/bench_turn.cjs

14 value(I)

### tools/calibrate-ai-quality-v2.cjs

16 value(I) · 20 value(I) · 27 pure-bluff(I), strategyClass(I), value(I) · 29 strategyClass(I), value(I) · 30 strategyClass(I)

### tools/calibrate-ai-v22.cjs

2 value(I) · 8 value(I) · 15 strategyClass(I) · 17 value(I)

### tools/calibrate-humanization.cjs

18 value(I) · 20 value(I) · 48 made(I) · 72 value(I) · 73 value(I) · 75 value(I) · 87 thin-value(I), value(I) · 91 pure-bluff(I) · 105 value(I) · 111 pure-bluff(I), strategyClass(I), value(I) · 112 strategyClass(I) · 114 value(I) · 115 strategyClass(I)

### tools/calibrate_battle.cjs

12 value(I) · 26 value(I) · 27 value(I) · 28 value(I) · 31 value(I) · 32 value(I) · 38 value(I) · 39 value(I) · 132 value(I) · 136 value(I) · 338 value(I) · 344 value(I)

### tools/compare_river_reference.cjs

181 value(I) · 188 value(I) · 205 value(I)

### tools/gate-ai-v22.cjs

42 value(I) · 48 value(I) · 84 pure-bluff(I), thin-value(I), value(I) · 100 catch(I)

### tools/generate_local_river.cjs

45 value(I) · 72 catch(I)

### tools/measure-battle-worker.cjs

64 catch(I)

### tools/prepare-river-reference.cjs

18 value(I)

### tools/probe-value-lines.cjs

8 value(I) · 21 hand.category(I), made(I) · 22 made(I) · 26 value(I) · 31 made(I) · 49 value(I), weakerCalls(I) · 50 calledShare(I) · 105 catch(I)

### tools/report-ai-v22.cjs

24 made(I) · 26 catch(I) · 118 catch(I)

### tools/river-attribution-v22.cjs

5 made(I)

### tools/river-probe-v22.cjs

4 made(I) · 8 hand.category(I) · 12 value(I) · 13 strategyClass(I) · 28 strategyClass(I) · 29 value(I) · 66 made(I)

### tools/river-review-v22.cjs

58 made(I)

### tools/scenario-audit.cjs

2 shared(I) · 68 value(I) · 79 value(I) · 83 value(I) · 111 value(I)

### tools/scenario-lines.cjs

79 value(I) · 80 value(I) · 81 value(I) · 148 value(I) · 149 value(I)

### tools/scenario-river.cjs

12 value(I) · 126 value(I) · 127 value(I) · 142 value(I) · 144 value(I) · 156 value(I) · 180 catch(I)

### tools/scenario-streets.cjs

142 catch(I)

### tools/simulate-ai-population.cjs

7 value(I) · 110 shared(I) · 119 shared(I) · 132 shared(I) · 159 made(I) · 166 pure-bluff(I), strategyClass(I), value(I) · 167 strategyClass(I) · 283 catch(I)

### tools/simulate-ai-v22.cjs

10 value(I) · 22 value(I) · 62 shared(I) · 70 shared(I) · 80 value(I) · 81 strategyClass(I) · 85 made(I) · 87 catch(I), hand.category(I) · 90 pure-bluff(I), strategyClass(I) · 92 value(I) · 95 shared(I) · 203 catch(I)

### tools/supplement-ai-v22.cjs

47 catch(I)

### strategy/decision.js

45 value(H) · 46 value(H) · 47 value(H) · 48 value(H) · 49 value(H)

### strategy/evaluate.js

158 value(H) · 220 value(H)

### strategy/learn.js

21 value(H) · 44 value(H) · 45 value(H) · 50 value(H) · 51 value(H) · 60 value(H) · 61 value(H) · 62 value(H) · 76 value(H) · 82 value(H) · 98 value(H) · 119 value(H) · 121 value(H) · 125 value(H) · 141 value(H) · 143 value(H) · 205 value(H) · 206 value(H) · 244 value(H) · 265 value(H) · 284 value(H) · 317 value(H) · 337 value(H) · 371 value(H) · 374 value(H) · 386 value(H) · 388 value(H) · 396 value(H) · 398 value(H) · 399 value(H)

### strategy/local-model.js

23 value(H) · 24 value(H) · 25 value(H) · 29 value(H) · 30 value(H) · 98 value(H) · 99 value(H) · 143 value(H) · 146 value(H) · 148 value(H) · 251 value(H) · 252 value(H) · 264 value(H) · 277 value(F)

### strategy/local-store.js

32 value(H)

### strategy/solver.js

162 value(H) · 173 value(H) · 174 value(H) · 175 value(H)

### strategy/ui.js

14 value(H) · 15 value(H) · 16 value(H) · 17 value(H) · 19 value(H) · 20 value(H) · 21 value(H) · 24 value(H) · 25 value(H) · 26 value(H) · 35 value(H) · 36 value(H) · 42 value(H) · 58 value(H) · 60 value(H) · 62 value(H) · 73 value(H) · 74 value(H) · 135 value(H) · 142 value(H) · 170 value(H) · 172 value(H) · 177 value(H) · 185 value(H) · 204 value(H) · 205 value(H) · 212 value(H) · 214 value(H) · 216 value(H) · 219 value(H) · 220 value(H) · 222 value(H) · 224 value(H) · 226 value(H) · 231 value(H) · 250 value(H) · 267 value(H) · 297 value(H) · 359 value(H) · 360 value(H) · 371 value(H) · 386 value(H) · 410 value(H) · 420 value(H) · 435 value(H) · 436 value(H) · 438 value(H) · 441 value(H)

### preflop/public-examples.js

16 value(H) · 17 value(H) · 19 value(H) · 20 value(H) · 21 value(H) · 22 value(H) · 23 value(H) · 36 value(H)

### preflop/ranges.js

131 value(H)

### preflop/strategy-data.js

14 value(H) · 15 value(H) · 16 value(H) · 17 value(H) · 18 value(H) · 20 value(H) · 21 value(H) · 22 value(H) · 24 value(H) · 25 value(H) · 27 value(H) · 28 value(H) · 29 value(H) · 32 value(H) · 33 value(H) · 34 value(H) · 140 value(H) · 205 value(H) · 206 value(H) · 207 value(H)

### preflop/ui.js

50 value(H) · 54 value(H) · 65 value(H) · 68 value(H) · 72 value(H) · 75 value(H) · 78 value(H)

### tests/android-ai21.cjs

5 value(I) · 44 value(I) · 77 strategyClass(I) · 118 value(I) · 128 value(I) · 130 value(I) · 212 value(I) · 266 strategyClass(I)

### tests/android-backup-saf.cjs

33 value(I) · 34 value(I) · 136 value(I)

### tests/android-battle.cjs

15 value(I) · 47 value(I)

### tests/android-camp.cjs

13 value(I) · 14 value(I) · 143 value(I) · 145 value(I) · 225 value(I) · 253 value(I)

### tests/android-emulator.cjs

181 value(I) · 237 value(I) · 289 value(I) · 294 value(I) · 330 value(I) · 612 catch(I)

### tests/android-product.cjs

75 value(I)

### tests/android-river.cjs

10 value(I) · 11 value(I) · 61 value(I) · 62 value(I)

### tests/android-strategy.cjs

10 value(I) · 15 value(I)

### tests/android-v11.cjs

247 value(I) · 309 value(I) · 322 value(I) · 327 value(I) · 382 value(I)

### tests/android-v7-lifecycle.cjs

6 value(I) · 7 value(I)

### tests/battle-access-browser.cjs

69 catch(I)

### tests/battle-action-browser.cjs

117 catch(I)

### tests/battle-ai-bluff-quality.test.cjs

15 value(I) · 16 strategyClass(I)

### tests/battle-ai-decision.test.cjs

23 value(I) · 37 value(I)

### tests/battle-ai-quality.test.cjs

20 strategyClass(I) · 25 strategyClass(I)

### tests/battle-assets.test.cjs

12 value(I)

### tests/battle-bluff-policy.test.cjs

17 value(I) · 18 pure-bluff(I), value(I) · 21 strategyClass(I) · 23 value(I) · 25 pure-bluff(I) · 79 value(I)

### tests/battle-board-texture-reference.test.cjs

5 made(I)

### tests/battle-bots.test.cjs

135 shared(I) · 172 shared(I)

### tests/battle-browser.cjs

213 catch(I)

### tests/battle-cashflow-browser.cjs

210 catch(I)

### tests/battle-engine.test.cjs

229 value(I)

### tests/battle-feedback-browser.cjs

116 value(I) · 136 catch(I)

### tests/battle-layout-browser.cjs

289 catch(I)

### tests/battle-opponent-model.test.cjs

42 strategyClass(I)

### tests/battle-response-ev.test.cjs

36 shared(I)

### tests/battle-response-v22.test.cjs

41 value(I)

### tests/battle-river-browser.cjs

54 value(I) · 92 catch(I)

### tests/battle-river-strategy-quality.test.cjs

2 value(I) · 16 pure-bluff(I), strategyClass(I) · 29 strategyClass(I) · 34 shared(I), value(I) · 41 strategyClass(I), value(I) · 43 strategyClass(I), thin-value(I), weakerCalls(I) · 45 value(I) · 49 weakerCalls(I) · 57 value(I) · 62 shared(I), value(I) · 63 made(I) · 64 shared(I) · 65 hand.category(I), shared(I) · 66 shared(I) · 67 shared(I) · 68 made(I) · 69 shared(I) · 70 made(I)

### tests/battle-river.test.cjs

52 value(I) · 54 value(I)

### tests/battle-session.test.cjs

309 value(I) · 310 value(I) · 316 value(I) · 317 value(I) · 321 value(I)

### tests/battle-settlement-browser.cjs

79 value(I) · 195 catch(I)

### tests/battle-strategy-evaluator.test.cjs

2 value(I) · 6 value(I) · 7 value(I) · 9 value(I) · 11 value(I) · 12 value(I) · 30 strategyClass(I), value(I) · 31 value(I)

### tests/battle-turn-policy.test.cjs

3 value(I) · 28 strategyClass(I) · 45 value(I) · 48 strategyClass(I), value(I)

### tests/battle-upgrade.cjs

19 value(I) · 141 value(I) · 178 catch(I)

### tests/battle-v22-runtime.test.cjs

2 value(I)

### tests/battle-value-runtime.test.cjs

2 value(I) · 10 value(I) · 18 value(I) · 25 value(I)

### tests/battle-value.test.cjs

17 value(I) · 19 value(I) · 40 value(I) · 59 made(I), value(I) · 61 made(I) · 62 made(I) · 63 made(I) · 84 value(I)

### tests/battle-worker-browser.cjs

84 strategyClass(I) · 90 value(I) · 103 value(I) · 127 value(I) · 128 value(I) · 141 catch(I)

### tests/equity.test.cjs

40 value(I) · 56 value(I) · 57 value(I) · 58 value(I)

### tests/learning-backup-browser.cjs

70 value(I) · 85 catch(I)

### tests/learning-backup.test.cjs

45 value(I)

### tests/local-river-android.cjs

52 value(I) · 167 catch(I)

### tests/local-river-browser.cjs

1 shared(I) · 77 value(I) · 96 value(I) · 194 catch(I) · 198 catch(I)

### tests/numeric-range.test.cjs

26 value(I) · 27 value(I) · 28 value(I) · 32 value(I)

### tests/play-learn-browser.cjs

52 catch(I) · 103 value(I) · 340 catch(I)

### tests/play-learn.test.cjs

11 value(I) · 106 value(I)

### tests/player-profile.test.cjs

7 value(I)

### tests/preflop-library-browser.cjs

54 value(I) · 84 catch(I)

### tests/preflop-ui.cjs

8 value(I) · 10 value(I) · 11 value(I) · 14 value(I)

### tests/product-browser.cjs

15 value(I) · 26 value(I) · 288 catch(I)

### tests/r1-ui.cjs

8 value(I) · 14 value(I) · 112 value(I) · 113 value(I)

### tests/r1.test.cjs

85 value(I)

### tests/river-insights.test.cjs

25 value(I)

### tests/river-v11-browser.cjs

80 catch(I)

### tests/river-v6-browser.cjs

109 value(I) · 180 value(I) · 183 value(I)

### tests/scenario-browser.cjs

220 catch(I)

### tests/scenario-cases-browser.cjs

77 catch(I)

### tests/scenario-release.cjs

33 catch(I)

### tests/scenario-river.test.cjs

66 value(I)

### tests/scenario-storage-browser.cjs

116 catch(I)

### tests/strategy.test.cjs

128 value(I)

### tests/training-browser.cjs

48 value(I)

### tests/training.test.cjs

12 value(I)

### tests/ui-v2-android.cjs

1 shared(I)

### tests/ui-v2-battle.cjs

255 catch(I)

### tests/ui-v2-shell.cjs

94 value(I) · 107 catch(I)

### tests/ui-v2-study.cjs

102 value(I) · 111 catch(I)

### tests/ui-v2-training-resume.cjs

14 value(I) · 125 catch(I)

### tests/ui-v2-training.cjs

102 catch(I)

### tests/v11-avatar-browser.cjs

88 catch(I)

### tests/v11-fallback-browser.cjs

47 catch(I)

### tests/v11-upgrade-browser.cjs

123 catch(I) · 154 catch(I)

### tests/v112-hub.cjs

49 catch(I)

### tests/v112-map.cjs

56 catch(I)

### tests/v112-screens.cjs

86 catch(I)
