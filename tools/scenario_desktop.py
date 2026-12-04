"""Assemble the same offline web assets as the strategy APK, preserving old packages."""
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED
from android_release import ROOT, ASSETS, STRATEGY_ASSETS, digest, publish, version_info

version, label = version_info()
paths = ASSETS + STRATEGY_ASSETS
with tempfile.TemporaryDirectory(dir=ROOT) as folder:
    target = ROOT / folder / "offline.zip"
    with ZipFile(target, "w", ZIP_DEFLATED) as bundle:
        for path in paths:
            bundle.write(ROOT / path, path)
    with ZipFile(target) as bundle:
        assert sorted(bundle.namelist()) == sorted(paths)
        for path in paths:
            if bundle.read(path) != (ROOT / path).read_bytes():
                raise ValueError(path)
    publish(target, f"poker-scenario-desktop-v{version}.zip", f"desktop-scenario-v{version}",
            {"version": label, "entry": "index.html", "assets": {p: digest((ROOT / p).read_bytes()) for p in paths}})
