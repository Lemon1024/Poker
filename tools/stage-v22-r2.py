"""Reproducible isolated Web/Node/appassets tree. Never edit frozen sources."""
import hashlib
import json
import shutil
from pathlib import Path
from android_release import ROOT, ASSETS, STRATEGY_ASSETS, version_info

OUT = ROOT / ".work/ai-v22-r2"
REPORT = ROOT / "reports/android-ai-v22-r2"
MODULES = ("river-hand-r2.js", "river-observer-r2.js", "river-r2.js", "route-r2.js")
ASSET_LIST = tuple(dict.fromkeys(ASSETS + STRATEGY_ASSETS + tuple("battle/" + m for m in MODULES)))
HOST = "android/src/org/rivernotes/poker/MainActivity.java"

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def replace(file, before, after):
    path = OUT / file
    data = path.read_text(encoding="utf8")
    if data.count(before) != 1:
        raise ValueError(f"expected a single anchor in {file}: {before}")
    path.write_text(data.replace(before, after), encoding="utf8", newline="\n")

def stage():
    freeze = json.loads((ROOT / "reports/ai-quality-v22-r1/hashes-after.json").read_text())
    for f, expected in freeze["inputs"].items():
        if digest(ROOT / f) != expected:
            raise ValueError(f"R1 drift: {f}")
    files = ASSET_LIST + ("tools/android_release.py", "tools/build_android.py", "android/AndroidManifest.xml", HOST)
    for file in files:
        path = OUT / file
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / file, path)
    for folder in ["res", "src"]:
        shutil.copytree(ROOT / "android" / folder, OUT / "android" / folder, dirs_exist_ok=True)
    for page, prefix in [("index.html", "battle/"), ("battle/index.html", "")]:
        anchor = f'<script defer src="{prefix}session.js"></script>'
        replace(page, anchor, "".join(f'<script defer src="{prefix}{m}"></script>\n  ' for m in MODULES) + anchor)
    replace("web/home.js", 'BattleV22Enabled ? "battle/index.html?aiQuality=v22" : "battle/index.html"',
            'BattleQuality.version==="v21" ? "battle/index.html" : "battle/index.html?aiQuality="+BattleQuality.version')
    replace("web/home.js", "if (BattleV22Enabled) for", 'if (BattleQuality.version!=="v21") for')
    replace("battle/session.js", 'const model = node ? require("./opponent-model.js") : BattleOpponents;',
            'const route = node ? require("./route-r2")(process.env.POKER_AI_QUALITY) : BattleQuality;\n  const model = node ? route.model : BattleOpponents;')
    replace("battle/session.js", 'node ? require("./value-release.js") : BattleBots', 'node ? route.bots : BattleBots')
    replace("battle/session.js", "shown:hand.result.shown.map", "shown:route.r2?hand.result.shown:hand.result.shown.map")
    replace("battle/store.js", 'const select=BattleV22Enabled?', 'const select=BattleQuality.r2?"createRiverR2(createBattleEvaluator("+value+",createBattleBots().distribution))":BattleV22Enabled?')
    replace("battle/store.js", '...(BattleV22Enabled?[', '...(BattleQuality.r2?[createRiverHandR2,createRiverR2]:[]),\n      ...(BattleV22Enabled||BattleQuality.r2?[')
    replace(HOST, 'return (HOME + "?aiQuality=v22").equals(url) || (BATTLE + "?aiQuality=v22").equals(url);',
            'for (String key : new String[]{"stable","v2","v21","v22","v22r2"}) {\n'
            '            if ((HOME + "?aiQuality=" + key).equals(url) || (BATTLE + "?aiQuality=" + key).equals(url)) return true;\n'
            '        }\n        return false;')
    anchor = 'case "/battle/strategy-evaluator.js":'
    replace(HOST, anchor, anchor + "".join(f'\n                case "/battle/{m}":' for m in MODULES))
    replace("tools/android_release.py", '"postflop-policy.js", "strategy-evaluator.js",',
            '"postflop-policy.js", "strategy-evaluator.js", ' + ", ".join(json.dumps(m) for m in MODULES) + ",")
    report = {"version": version_info(), "sources": {f:digest(ROOT/f) for f in files},
              "staged": {f:digest(OUT/f) for f in files}, "assets":len(ASSET_LIST),
              "entry": ".work/ai-v22-r2/index.html?aiQuality=v22r2", "modules":MODULES}
    (REPORT / "asset-audit.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    print(report["entry"], report["assets"])

if __name__ == "__main__":
    stage()
