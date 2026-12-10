"""Exercise the V2.5 release gates with synthetic receipts."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import verify_release as verify


class ReleaseV25Tests(unittest.TestCase):
    def test_all_44_ui_cases_need_passed_evidence(self):
        cases = [{"id": f"UI-AC-{i:02d}", "status": "passed", "evidence": ["edge.json"]}
                 for i in range(1, 45)]
        self.assertFalse(verify.v25_ui_errors({"cases": cases}))
        for invalid in (cases[:-1], cases[:-1] + [cases[0]],
                        [dict(cases[0], status="not-tested"), *cases[1:]],
                        [dict(cases[0], evidence=[]), *cases[1:]]):
            self.assertTrue(verify.v25_ui_errors({"cases": invalid}))

    def test_ui_and_desktop_receipts_required_for_v25(self):
        manifest = dict(productVersion="V2.5", sourceCommit="a" * 40, apkSha256="b" * 64)
        names = ("node", "python", "catalog", "c1", "browser", "releaseAvd", "debugAvd", "ui", "desktop")
        proof = dict(**manifest, checks={
            name: dict(status="passed", sha256="c" * 64, path="reports/" + name + ".log") for name in names})
        self.assertFalse(verify.gate_errors(manifest, proof))
        for name in ("ui", "desktop"):
            missing = {key: item for key, item in proof["checks"].items() if key != name}
            self.assertTrue(verify.gate_errors(manifest, dict(proof, checks=missing)))
