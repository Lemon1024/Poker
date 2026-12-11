# V2.5 UI 验收矩阵

人工读屏与真机未测。设备门禁采用专用 Android 模拟器。

| 用例 | 范围 | 结果 | 证据 |
| --- | --- | --- | --- |
| UI-AC-01 | P01～P15；C01～C30 | 通过 | [22-keyboard](../runs/22-keyboard/keyboard.json) · [22-ax](../runs/22-ax/ax.json) · [19-states](../runs/19-states/states.json) |
| UI-AC-02 | C01～C30 | 通过 | [19-states](../runs/19-states/states.json) · [17-small](../runs/17-small/dialogs-small.json) · [20-training](../runs/20-training/supplement.json) |
| UI-AC-03 | P01～P15；C01、C02、C03 | 通过 | [22-narrow](../runs/22-narrow/narrow.json) · [21-wide](../runs/21-wide/wide.json) · [21-landscape](../runs/21-landscape/landscape.json) · [suite-battle-layout-browser](../runs/suite-battle-layout-browser/battle-layout-browser.json) |
| UI-AC-04 | 全站；C06、C07、C13、C17、C24 | 通过 | [22-narrow](../runs/22-narrow/narrow.json) · [23-settlement-dock](../runs/23-settlement-dock/browser.json) |
| UI-AC-05 | 全站交互组件；C03、C05、C07、C08、C18～C20、C24、C25、C29 | 通过 | [22-keyboard](../runs/22-keyboard/keyboard.json) · [17-small](../runs/17-small/dialogs-small.json) |
| UI-AC-06 | C03、C05、C08、C09、C20、C25、C26、C27 | 通过 | [22-ax](../runs/22-ax/ax.json) · [20-training](../runs/20-training/supplement.json) |
| UI-AC-07 | 全站；C10、C21、C25、C27、C28、C30 | 通过 | [21-battle](../runs/21-battle/acceptance.json) · [23-audio](../runs/23-audio/browser.json) |
| UI-AC-08 | P03、P07、P09、P11；C03、C16、C20、C24、C25 | 通过 | [tests](../tests/debug-avd.json) · [tests](../tests/release-avd.json) |
| UI-AC-09 | C04～C08、C10、C11、C19、C24、C29 | 通过 | [22-hits](../runs/22-hits/hits.json) · [02-picker](../runs/02-picker/picker.json) |
| UI-AC-10 | P02；C18、C19 | 通过 | [02-picker](../runs/02-picker/picker.json) · [suite-ui-v2-study](../runs/suite-ui-v2-study/study.json) |
| UI-AC-11 | 全站；C01～C03、C10 | 通过 | [22-keyboard](../runs/22-keyboard/keyboard.json) · [22-training-loop](../runs/22-training-loop/training-loop.json) · [20-training-resume](../runs/20-training-resume/resume-cross-window.json) |
| UI-AC-12 | P01；C04、C07、C09、C10 | 通过 | [suite-ui-v2-shell](../runs/suite-ui-v2-shell/shell.json) · [suite-product-browser](../runs/suite-product-browser/product-browser.json) |
| UI-AC-13 | P03；C06、C07、C10、C24、C26、C28 | 通过 | [20-analytics](../runs/20-analytics/training-analytics.json) · [17-profile-retry](../runs/17-profile-retry/shell.json) |
| UI-AC-14 | P04、P06；C05、C07、C10、C13 | 通过 | [22-training-loop](../runs/22-training-loop/training-loop.json) · [20-training-resume](../runs/20-training-resume/resume-cross-window.json) |
| UI-AC-15 | P05；C09～C11、C27、C29 | 通过 | [22-training-loop](../runs/22-training-loop/training-loop.json) · [suite-scenario-cases-browser](../runs/suite-scenario-cases-browser/cases.json) |
| UI-AC-16 | P06、P15；C05、C06、C07、C09、C27 | 通过 | [12-offline](../runs/12-offline/offline.json) · [22-training-loop](../runs/22-training-loop/training-loop.json) |
| UI-AC-17 | P07；C12～C16、C30 | 通过 | [suite-scenario-browser](../runs/suite-scenario-browser/browser.json) · [suite-scenario-cases-browser](../runs/suite-scenario-cases-browser/cases.json) |
| UI-AC-18 | P02、P06～P09、P13～P15；C07、C08、C16、C17、C21、C29 | 通过 | [suite-ui-v2-study](../runs/suite-ui-v2-study/study.json) · [suite-scenario-browser](../runs/suite-scenario-browser/browser.json) |
| UI-AC-19 | P07、P09；C12、C13、C16、C20、C29 | 通过 | [22-ax](../runs/22-ax/ax.json) · [suite-scenario-browser](../runs/suite-scenario-browser/browser.json) |
| UI-AC-20 | P07～P09；C07、C16、C20、C21、C26 | 通过 | [20-training](../runs/20-training/supplement.json) · [20-training-resume](../runs/20-training-resume/resume-cross-window.json) |
| UI-AC-21 | P08；C09、C17、C21、C29 | 通过 | [20-training](../runs/20-training/supplement.json) · [22-training-loop](../runs/22-training-loop/training-loop.json) |
| UI-AC-22 | P09；C20、C24、C26 | 通过 | [20-training](../runs/20-training/supplement.json) · [suite-scenario-browser](../runs/suite-scenario-browser/browser.json) |
| UI-AC-23 | P14；C10、C22、C23、C29 | 通过 | [22-training-loop](../runs/22-training-loop/training-loop.json) · [20-analytics](../runs/20-analytics/training-analytics.json) |
| UI-AC-24 | P08、P14、P15；C10、C21、C23 | 通过 | [20-training](../runs/20-training/supplement.json) · [20-analytics](../runs/20-analytics/training-analytics.json) · [22-training-loop](../runs/22-training-loop/training-loop.json) |
| UI-AC-25 | P02、P07、P08、P13、P15；C10、C13、C17、C19 | 通过 | [22-training-loop](../runs/22-training-loop/training-loop.json) · [suite-ui-v2-study](../runs/suite-ui-v2-study/study.json) · [20-training-resume](../runs/20-training-resume/resume-cross-window.json) |
| UI-AC-26 | P04～P09、P14、P15；C10 | 通过 | [20-training-resume](../runs/20-training-resume/resume-cross-window.json) |
| UI-AC-27 | P02、P08、P13；C09、C13、C17～C19、C27 | 通过 | [suite-ui-v2-study](../runs/suite-ui-v2-study/study.json) |
| UI-AC-28 | P02、P08、P09、P13；C09、C17、C20、C27 | 通过 | [suite-scenario-browser](../runs/suite-scenario-browser/browser.json) · [22-narrow](../runs/22-narrow/narrow.json) |
| UI-AC-29 | P02、P06～P09、P13；C12、C13、C17～C19 | 通过 | [suite-scenario-cases-browser](../runs/suite-scenario-cases-browser/cases.json) · [09-actor-editor](../runs/09-actor-editor/browser.json) |
| UI-AC-30 | P02、P05、P06；C05、C13、C17、C18、C27 | 通过 | [20-training](../runs/20-training/supplement.json) · [12-offline](../runs/12-offline/offline.json) |
| UI-AC-31 | P02、P03；C07、C24～C27 | 通过 | [17-profile-retry](../runs/17-profile-retry/shell.json) |
| UI-AC-32 | P01～P15；C01、C09、C10、C27 | 通过 | [12-offline](../runs/12-offline/offline.json) · [17-worker-fail](../runs/17-worker-fail/local-river-browser.json) · [22-training-loop](../runs/22-training-loop/training-loop.json) · [device](../device/release-avd-complete.json) · [tests](../tests/debug-avd.json) · [tests](../tests/release-avd.json) |
| UI-AC-33 | P02、P07、P09、P11、P13；C12 | 通过 | [14-cards](../runs/14-cards/cards.json) · [suite-battle-river-hand-editor-browser](../runs/suite-battle-river-hand-editor-browser/browser.json) |
| UI-AC-34 | P10；C05～C07、C09、C10、C13、C28 | 通过 | [suite-battle-browser](../runs/suite-battle-browser/battle-browser.json) · [21-battle](../runs/21-battle/acceptance.json) |
| UI-AC-35 | P11 六人；C12～C16、C28、C30 | 通过 | [suite-battle-layout-browser](../runs/suite-battle-layout-browser/battle-layout-browser.json) · [21-battle](../runs/21-battle/acceptance.json) |
| UI-AC-36 | P11 九人；C12～C16、C28、C30 | 通过 | [suite-battle-layout-browser](../runs/suite-battle-layout-browser/battle-layout-browser.json) · [23-settlement-dock](../runs/23-settlement-dock/browser.json) |
| UI-AC-37 | P01、P03、P10～P12；C13、C14、C28 | 通过 | [21-battle](../runs/21-battle/acceptance.json) |
| UI-AC-38 | P03、P10～P12；C15、C16、C22 | 通过 | [21-battle](../runs/21-battle/acceptance.json) · [suite-battle-settlement-browser](../runs/suite-battle-settlement-browser/battle-settlement-browser.json) |
| UI-AC-39 | P11；C07、C08、C16、C25、C26 | 通过 | [suite-battle-browser](../runs/suite-battle-browser/battle-browser.json) · [17-small](../runs/17-small/dialogs-small.json) |
| UI-AC-40 | P12；C07、C12、C15、C21、C22、C28 | 通过 | [suite-battle-settlement-browser](../runs/suite-battle-settlement-browser/battle-settlement-browser.json) · [23-settlement-dock](../runs/23-settlement-dock/browser.json) |
| UI-AC-41 | P12 的复盘明细及既有实战历史回放入口；C06、C08、C12、C13、C15、C25、C29 | 通过 | [21-replay](../runs/21-replay/replay.json) · [23-paid-replay](../runs/23-paid-replay/browser.json) |
| UI-AC-42 | 全站；C08、C24～C27、C29 | 通过 | [17-small](../runs/17-small/dialogs-small.json) · [17-phone](../runs/17-phone/dialogs-phone.json) · [17-landscape](../runs/17-landscape/dialogs-landscape.json) · [20-training](../runs/20-training/supplement.json) · [tests](../tests/debug-avd.json) · [tests](../tests/release-avd.json) |
| UI-AC-43 | 全站；C09、C10、C17、C21、C22、C26、C27 | 通过 | [20-analytics](../runs/20-analytics/training-analytics.json) · [22-training-loop](../runs/22-training-loop/training-loop.json) · [12-offline](../runs/12-offline/offline.json) |
| UI-AC-44 | P01～P15；C01～C30 | 通过 | [desktop-walk](../runs/desktop-walk/ax.json) · [desktop-analytics](../runs/desktop-analytics/training-analytics.json) · [desktop-offline](../runs/desktop-offline/offline.json) · [suite](../logs/suite/verify-v25-candidate.log) · [baseline](../baseline/final-preservation.json) · [device](../device/release-avd-complete.json) · [tests](../tests/debug-avd.json) · [tests](../tests/release-avd.json) |
