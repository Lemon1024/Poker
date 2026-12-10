"""Run the frozen C1 checker at its original commit without altering the active checkout."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BASE = "a0e3578982351f900c6bbaabd3dec15b3830a197"
REPORT = Path("reports/ai-quality-v24")


def verify():
    source = ROOT / REPORT
    before = json.loads((source / "hashes-before.json").read_text("utf8"))
    if before["baselineCommit"] != BASE:
        raise ValueError("C1 baseline changed")
    subprocess.run(["git", "merge-base", "--is-ancestor", BASE, "HEAD"], cwd=ROOT, check=True)
    for path, expected in before["hashes"].items():
        if hashlib.sha256((ROOT/path).read_bytes()).hexdigest() != expected:
            raise ValueError("Frozen input changed: " + path)

    # The original checker includes git rev-parse HEAD in its signed input set.
    # A detached, local checkout keeps that assertion intact after release commits.
    (ROOT/".work").mkdir(exist_ok=True)
    target = Path(tempfile.mkdtemp(prefix="c1-readonly-", dir=ROOT/".work"))
    subprocess.run(["git", "clone", "--quiet", "--local", "--no-tags", "--revision="+BASE,
                    str(ROOT), str(target)], check=True)
    paths = {Path(p) for p in before["hashes"]}
    paths.update(p.relative_to(ROOT) for p in source.rglob("*") if p.suffix in (".json", ".csv", ".jsonl"))
    for rel in sorted(paths):
        src, dst = ROOT/rel, target/rel
        if not src.resolve().is_relative_to(ROOT) or not dst.resolve().is_relative_to(target):
            raise ValueError("Invalid evidence path")
        if dst.exists():
            if dst.read_bytes() != src.read_bytes():
                raise ValueError("Original checkout mismatch: " + str(rel))
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        with dst.open("xb") as f:
            f.write(src.read_bytes())
    print("Frozen C1 baseline", BASE, "in", target.name, flush=True)
    subprocess.run(["node", "research/v24/experiment.cjs", "check"], cwd=target, check=True)


if __name__ == "__main__":
    verify()
