"""Assets and release checks for the offline Android app."""
import hashlib
import json
import os
import re
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ("index.html", "equity.html", "web/style.css", "web/camp.css", "web/home.js",
          "web/equity.js", "web/runner.js", "web/app.js", "web/backup.js", "web/checkpoint-store.js",
          "web/numeric-range.js", "web/range-editor.js", "web/range-editor.css",
          "web/product.css", "web/navigation.js", "web/player-profile.js", "assets/brand/favicon.svg",
          "profile/index.html", "profile/ui.js",
          "strategy/solver.js")
ASSETS += ("data/strategy/catalog.js", "strategy-data/schema.js", "strategy-data/registry.js")
ASSETS += ("full-backup.html", "web/full-backup.css", "web/full-backup.js", "web/full-ledger.js",
           "web/full-storage.js", "web/full-ui.js", "strategy/local-model.js")
ASSETS += tuple("preflop/" + name for name in ("index.html", "style.css", "ranges.js", "advice.js", "nine-handed-teaching.js", "library.js", "strategy-data.js", "public-examples.js", "ui.js"))
ASSETS += tuple("training/" + name for name in ("index.html", "style.css", "session.js", "map.js", "ui.js"))
ASSETS += tuple("training/" + name for name in ("scenario.html", "scenario.css", "scenario-ui.js",
                "scenarios.js", "strategy-provider.js", "grading.js", "scenario-state.js", "analytics.js"))
catalog = "data/training/index.js"
cells = json.loads((ROOT / catalog).read_text(encoding="utf-8").removeprefix("const ScenarioIndex = ").strip().removesuffix(";"))
chunks = sorted({c["file"] for c in cells if c["file"]})
if len(cells) != 66 or not chunks or any(not re.fullmatch(r"[0-9a-f]{64}\.js", f) for f in chunks):
    raise ValueError("Invalid scenario catalog")
ASSETS += (catalog,) + tuple("data/training/" + f for f in chunks)
ASSETS += tuple("battle/" + name for name in (
    "index.html", "style.css", "chips.css", "config.js", "engine.js", "bots.js", "session.js", "store.js", "review.js", "replay.js", "river.js",
    "preflop-policy.js", "showdown-policy.js", "response-model.js", "stable-bots.js", "value-bots.js", "value-release.js", "river-policy.js", "opponent-model.js", "bluff-policy.js", "board-texture.js",
    "postflop-policy.js", "strategy-evaluator.js",
    "table-layout.js", "table-view.js", "action-panel.js", "motion.js", "audio.js", "chips.js", "appearance.js", "ui.js"))
ASSETS += tuple(f"battle/assets/avatars/avatar-{i:02}.webp" for i in range(1, 13))
ASSETS += ("battle/assets/avatars/hero.webp",)
ASSETS += tuple(f"assets/profile/avatars/{name}.webp" for name in
                ("ace", "heart", "spade", "club", "diamond", "star", "crown", "moon"))
STRATEGY_ASSETS = tuple("strategy/" + name for name in (
    "index.html", "style.css", "ui.js", "decision.js", "decision.css", "runner.js", "evaluate.js", "insights.js",
    "learn.html", "learn.css", "learn.js", "local-results.js", "local-store.js"))


def version_info():
    attrs = ET.parse(ROOT / "android/AndroidManifest.xml").getroot().attrib
    ns = "{http://schemas.android.com/apk/res/android}"
    return int(attrs[ns + "versionCode"]), attrs[ns + "versionName"]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def preflight(mode):
    evidence = {"mode": mode, "commit": git("rev-parse", "HEAD"),
                "worktree": git("status", "--short", "--untracked-files=all").splitlines(),
                "core_tests": {"status": "not_run"}}
    if mode == "release":
        tests = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "tests").glob("*.test.cjs"))
        if not tests:
            raise SystemExit("Missing core tests")
        run = subprocess.run(["node", "--test", "--test-reporter=tap", *tests], cwd=ROOT,
                             capture_output=True, encoding="utf-8", errors="replace")
        if run.returncode:
            raise SystemExit("Core regression gate failed.\n" + run.stdout + run.stderr)
        evidence["core_tests"] = {"status": "passed", "files": tests,
                                  "summary": [s for s in run.stdout.splitlines()
                                              if s.startswith(("# tests ", "# pass ", "# fail ", "# skipped "))]}
    return evidence


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, encoding="utf-8").strip()


def publish(source, basename, report, evidence):
    dist, reports = ROOT / "dist", ROOT / "reports"
    dist.mkdir(exist_ok=True)
    reports.mkdir(exist_ok=True)
    stem, suffix = Path(basename).stem, Path(basename).suffix
    index = 1
    while True:
        revision = "" if index == 1 else f"-{index}"
        artifact = dist / (stem + revision + suffix)
        report_path = reports / (report + revision + ".json")
        if not report_path.exists():
            try:
                if os.name == "nt":
                    # Windows rename is atomic and fails when the destination exists.
                    source.rename(artifact)
                else:
                    os.link(source, artifact)
                break
            except FileExistsError:
                pass
        index += 1
    evidence.update(artifact=artifact.name, sha256=digest(artifact.read_bytes()))
    with report_path.open("x", encoding="utf-8") as log:
        json.dump(evidence, log, indent=2, ensure_ascii=False)
        log.write("\n")
    print(f"{artifact.name}   SHA-256 {evidence['sha256']}")
    print(report_path)
