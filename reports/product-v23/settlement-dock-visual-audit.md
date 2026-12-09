# 结算操作栏验收

固定操作栏是牌桌 shell 的独立子元素。主要操作为下一手或重新买入、领取补给，以及退桌。补码和付费看牌按状态出现在第二行，短横屏使用同一行。复盘、明细和行动线在正常文档流中。底部预留 ResizeObserver 实测高度，包含安全区。进入新手或离开牌桌时移除观察，键盘编辑和教学重打不显示结算栏。

## 浏览器观测

Edge 158.0.4370.61，6 人和 9 人桌各 9 组。以下数字为 9 人桌、同时可补码和购买时的 CSS 像素，坐标原点在视口上沿。初始 scrollY 全部为 0。动作按钮中心命中目标，控件高度至少 44 像素。所有场景中英雄座位与底池均在底栏之上。

|视口|英雄座位下沿|操作栏上沿|实测截图|
|---|---:|---:|---|
|320×640|496.2|521|[支付前](viewport-screenshots/dock-9-320x640.png) · [支付后](viewport-screenshots/revealed-9-320x640.png)|
|360×740|588.2|621|[9 人桌](viewport-screenshots/dock-9-360x740.png)|
|390×844|588.2|725|[9 人桌](viewport-screenshots/dock-9-390x844.png) · [6 人桌](viewport-screenshots/dock-6-390x844.png)|
|412×915|588.2|796|[9 人桌](viewport-screenshots/dock-9-412x915.png)|
|480×800|588.2|681|[9 人桌](viewport-screenshots/dock-9-480x800.png)|
|614×900|664.6|781|[9 人桌](viewport-screenshots/dock-9-614x900.png)|
|740×360|278.4|295|[横屏支付后](viewport-screenshots/revealed-9-740x360.png)|
|393×851|588.2|732|[离线 HTTPS 路由](viewport-screenshots/dock-9-393x851.png)|
|1280×900|705.8|781|[桌面](viewport-screenshots/dock-9-1280x900.png)|

每组还检查了前后台切换、尺寸变化、底部内容可滚动到操作栏上方、补码后复盘、刷新、真实支付及牌面数量。6 人桌执行退桌，9 人桌执行下一手并检查旧手牌移除。原布局回归另覆盖 60 种桌型、模式和尺寸组合。短横屏初版底栏会挡住底池，修订后压缩了结算桌高并把部分牌面移到座位旁。320 宽下对手小牌使用 26 像素高度，另有按座位查看的较大牌面。

## Android

Android 15 模拟器，WebView 124.0.6367.219，实际视口 480×728。关闭 Wi-Fi、移动数据并验证默认网络为 none。首屏「下一手」「退桌」上沿 618，下沿 666，购买按钮下沿 720。实测触摸购买、确认、刷新后 18 张牌和 196 筹码、退桌。系统三键导航栏位于内容区域之外。[购买前](viewport-screenshots/android-dock.png) · [恢复后](viewport-screenshots/android-paid.png)

未在物理手机或不同厂商的手势导航环境中试用。浏览器的 393×851 路由是 Playwright 模拟，以上 Android 运行结果来自单独安装的 Debug 包。
