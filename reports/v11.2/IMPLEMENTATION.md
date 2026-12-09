# v11.2 文件与回归清单

版本基线是 T0 保存的工作区内容，包含当时尚未提交的修改。下表列出本次涉及的源码、测试与文档。发布物、截图、清单和运行日志另存于 dist 与 reports。

| 文件 | 本轮操作 |
|---|---|
| [README.md](../../README.md) | 修改 |
| [android/AndroidManifest.xml](../../android/AndroidManifest.xml) | 修改 |
| [battle/action-panel.js](../../battle/action-panel.js) | 修改 |
| [battle/style.css](../../battle/style.css) | 修改 |
| [battle/table-view.js](../../battle/table-view.js) | 修改 |
| [docs/BATTLE_GUIDE.md](../../docs/BATTLE_GUIDE.md) | 修改 |
| [docs/DEVELOPMENT.md](../../docs/DEVELOPMENT.md) | 修改 |
| [docs/GTO_DATA.md](../../docs/GTO_DATA.md) | 修改 |
| [docs/LOCAL_RIVER.md](../../docs/LOCAL_RIVER.md) | 修改 |
| [docs/README.md](../../docs/README.md) | 修改 |
| [docs/SPECIFICATION.md](../../docs/SPECIFICATION.md) | 修改 |
| [docs/USER_GUIDE.md](../../docs/USER_GUIDE.md) | 修改 |
| [preflop/index.html](../../preflop/index.html) | 修改 |
| [preflop/ui.js](../../preflop/ui.js) | 修改 |
| [strategy/index.html](../../strategy/index.html) | 修改 |
| [strategy/style.css](../../strategy/style.css) | 修改 |
| [strategy/ui.js](../../strategy/ui.js) | 修改 |
| [tests/android-emulator.cjs](../../tests/android-emulator.cjs) | 修改 |
| [tests/android-river.cjs](../../tests/android-river.cjs) | 修改 |
| [tests/android-v11.cjs](../../tests/android-v11.cjs) | 修改 |
| [tests/battle-action-browser.cjs](../../tests/battle-action-browser.cjs) | 修改 |
| [tests/battle-browser.cjs](../../tests/battle-browser.cjs) | 修改 |
| [tests/battle-layout-browser.cjs](../../tests/battle-layout-browser.cjs) | 修改 |
| [tests/battle-presentation.test.cjs](../../tests/battle-presentation.test.cjs) | 修改 |
| [tests/battle-river-browser.cjs](../../tests/battle-river-browser.cjs) | 修改 |
| [tests/battle-settlement-browser.cjs](../../tests/battle-settlement-browser.cjs) | 修改 |
| [tests/local-river-browser.cjs](../../tests/local-river-browser.cjs) | 修改 |
| [tests/play-learn-browser.cjs](../../tests/play-learn-browser.cjs) | 修改 |
| [tests/preflop-library-browser.cjs](../../tests/preflop-library-browser.cjs) | 修改 |
| [tests/preflop-ui.cjs](../../tests/preflop-ui.cjs) | 修改 |
| [tests/river-v11-browser.cjs](../../tests/river-v11-browser.cjs) | 修改 |
| [tests/river-v6-browser.cjs](../../tests/river-v6-browser.cjs) | 修改 |
| [tests/scenario-browser.cjs](../../tests/scenario-browser.cjs) | 修改 |
| [tests/scenario-cases-browser.cjs](../../tests/scenario-cases-browser.cjs) | 修改 |
| [tests/ui-v2-battle.cjs](../../tests/ui-v2-battle.cjs) | 修改 |
| [tests/ui-v2-shell.cjs](../../tests/ui-v2-shell.cjs) | 修改 |
| [tests/ui-v2-study.cjs](../../tests/ui-v2-study.cjs) | 修改 |
| [tests/ui-v2-training-resume.cjs](../../tests/ui-v2-training-resume.cjs) | 修改 |
| [tests/ui-v2-training.cjs](../../tests/ui-v2-training.cjs) | 修改 |
| [tests/v11-upgrade-browser.cjs](../../tests/v11-upgrade-browser.cjs) | 修改 |
| [tests/v112-hub.cjs](../../tests/v112-hub.cjs) | 新增 |
| [tests/v112-map.cjs](../../tests/v112-map.cjs) | 新增 |
| [tests/v112-screens.cjs](../../tests/v112-screens.cjs) | 新增 |
| [tools/report-v112.py](../../tools/report-v112.py) | 新增 |
| [training/index.html](../../training/index.html) | 修改 |
| [training/scenario-ui.js](../../training/scenario-ui.js) | 修改 |
| [training/scenario.css](../../training/scenario.css) | 修改 |
| [training/style.css](../../training/style.css) | 修改 |
| [training/ui.js](../../training/ui.js) | 修改 |

## 浏览器及数据库复核

下表按运行顺序保留各脚本的退出记录。最后一列是最终复测依据。桌面升级测试另列于验收报告。

| 脚本 | 各次运行日志 | 最终退出码 |
|---|---|---:|
| battle-layout-browser | [初次失败](delivery/battle-layout-browser/log.txt) → [通过](layout-check/battle-layout-browser/log.txt) | 0 |
| battle-browser | [通过](delivery/battle-browser/log.txt) | 0 |
| battle-cashflow-browser | [通过](delivery/battle-cashflow-browser/log.txt) | 0 |
| battle-settlement-browser | [初次失败](delivery/battle-settlement-browser/log.txt) → [通过](settlement/log.txt) | 0 |
| battle-action-browser | [通过](delivery/battle-action-browser/log.txt) | 0 |
| product-browser | [通过](delivery/product-browser/log.txt) | 0 |
| v11-avatar-browser | [通过](delivery/v11-avatar-browser/log.txt) | 0 |
| preflop-library-browser | [通过](delivery/preflop-library-browser/log.txt) | 0 |
| river-v11-browser | [通过](delivery/river-v11-browser/log.txt) | 0 |
| play-learn-browser | [通过](delivery/play-learn-browser/log.txt) | 0 |
| learning-backup-browser | [通过](delivery/learning-backup-browser/log.txt) | 0 |
| scenario-storage-browser | [通过](delivery/scenario-storage-browser/log.txt) | 0 |
| local-river-browser | [通过](delivery/local-river-browser/log.txt) | 0 |
| battle-worker-browser | [通过](delivery/battle-worker-browser/log.txt) | 0 |
| battle-access-browser | [通过](delivery/battle-access-browser/log.txt) | 0 |
| v112-hub | [通过](delivery/v112-hub/log.txt) | 0 |
| v112-map | [通过](delivery/v112-map/log.txt) | 0 |
| ui-v2-training | [通过](delivery/ui-v2-training/log.txt) | 0 |
| ui-v2-training-resume | [通过](delivery/ui-v2-training-resume/log.txt) | 0 |
| scenario-browser | [通过](delivery/scenario-browser/log.txt) | 0 |
| battle-river-browser | [通过](delivery/battle-river-browser/log.txt) | 0 |
| ui-v2-battle | [初次失败](delivery/ui-v2-battle/log.txt) → [通过](supplement/ui-v2-battle/log.txt) | 0 |
| ui-v2-shell | [通过](delivery/ui-v2-shell/log.txt) → [通过](supplement/ui-v2-shell/log.txt) | 0 |
| ui-v2-study | [初次失败](delivery/ui-v2-study/log.txt) → [通过](supplement/ui-v2-study/log.txt) | 0 |
| v11-fallback-browser | [通过](layout-check/v11-fallback-browser/log.txt) | 0 |
| scenario-cases-browser | [通过](supplement/scenario-cases-browser/log.txt) | 0 |
| v112-screens | [通过](after/log.txt) | 0 |
| database | [通过](database.log) | 0 |
