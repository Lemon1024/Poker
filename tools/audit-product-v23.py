"""Read-only cross-check of the host allowlist, WebView assets, and a separately built debug APK."""
import hashlib
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile
import android_release as android

root = android.ROOT
out = root / "reports/product-v23"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_hash(name):
    return sha((root / name).read_bytes())


def audit(apk):
    before = json.loads((out / "hashes-before.json").read_text(encoding="utf8"))
    after = json.loads((out / "hashes-after.json").read_text(encoding="utf8"))
    assets = android.ASSETS + android.STRATEGY_ASSETS
    assert len(set(assets)) == len(assets)
    host = (root / "android/src/org/rivernotes/poker/MainActivity.java").read_text(encoding="utf8")
    denied = [p for p in assets if ('case "/' + p + '":') not in host and not p.startswith("data/training/")]
    assert not denied, denied
    assert "android.permission.INTERNET" not in (root / "android/AndroidManifest.xml").read_text(encoding="utf8")
    assert all(file_hash(p) == value for p, value in before["apks"].items())
    assert all(file_hash(p) == value for p, value in after["assets"].items())
    scripts = re.findall(r'<script defer src="(.*?)"', (root / "battle/index.html").read_text(encoding="utf8"))
    assert scripts.index("motion.js") < scripts.index("audio.js") < scripts.index("ui.js")
    assert "audio.js" not in (root / "battle/store.js").read_text(encoding="utf8")
    audio = (root / "battle/audio.js").read_text(encoding="utf8")
    assert not re.search(r"https?://|\bfetch\(|XMLHttpRequest|WebSocket", audio)
    assert "localService===true" in audio
    with ZipFile(root / apk) as archive:
        packaged = {p[7:]: sha(archive.read(p)) for p in archive.namelist() if p.startswith("assets/")}
    assert packaged == {p: file_hash(p) for p in assets}
    assert file_hash(apk) == after["apks"][apk]
    frozen = {}
    for name in ["ai-quality-v21/frozen", "ai-quality-v22-r1/hashes-after", "ai-quality-v22-r2/hashes-after"]:
        rows = json.loads((root / "reports" / (name + ".json")).read_text(encoding="utf8"))["inputs"]
        historical = []
        for rel, expected in rows.items():
            ref = out / "baseline" / (rel + ".txt")
            if ref.exists():
                assert sha(ref.read_bytes()) == before["assets"][rel] == expected
                historical.append(rel)
            else:
                assert file_hash(rel) == expected, rel
        frozen[name] = dict(total=len(rows), live=len(rows)-len(historical), archivedHosts=historical)
    result = dict(status="PASS", apk=apk, sha256=file_hash(apk), version=android.version_info(),
                  originalApksPreserved=len(before["apks"]), assetCount=len(assets), denied=denied,
                  internetPermission=False, localSpeechOnly=True, audioInWorker=False,
                  frozen=frozen, assets=packaged)
    (out / "android-offline-audit.json").write_text(json.dumps(result, indent=2), encoding="utf8")
    print("Verified", len(assets), "offline assets,", len(before["apks"]), "preserved APKs,", frozen)


if __name__ == "__main__":
    audit(Path(sys.argv[1]).relative_to(root).as_posix() if Path(sys.argv[1]).is_absolute()
          else Path(sys.argv[1]).as_posix())
