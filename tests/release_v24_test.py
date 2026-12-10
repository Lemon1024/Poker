"""No APK, signing key, device or document is changed by these tests."""
import sys
import subprocess
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import verify_release as verify


class ReleaseTests(unittest.TestCase):
    def test_external_calls_and_remote_audio_are_rejected(self):
        for source in ('fetch("/remote")', 'new WebSocket(url)', 'new XMLHttpRequest()',
                       '<script src="https://example.org/test.js">', 'url(//example.org/test)',
                       'new Audio("https://example.org/t.mp3")', 'navigator.sendBeacon(url,body)'):
            self.assertTrue(verify.offline_errors("test.js", source), source)
        self.assertFalse(verify.offline_errors("references.js", 'url:"https://example.org/public"'))
        self.assertTrue(verify.offline_errors("battle/audio.js", "speechSynthesis.speak(text)"))

    def setUp(self):
        self.data = dict(productVersion="V2.3", androidVersionName="11.3",
                         androidVersionCode=14, aiDefault="v21", buildMode="debug",
                         releaseStatus="candidate", deviceValidationStatus="not-tested",
                         apkFile="dist/example.apk")
        self.line = "Android 候选 [V2.3 Debug](../dist/example.apk) · 11.3 / 14 · 默认 AI V2.1"

    def test_doc_requires_one_actual_relative_target(self):
        def check(line):
            return verify.doc_errors(self.data, "docs/USER_GUIDE.md", line)
        self.assertFalse(check(self.line))
        for bad in ["", self.line * 2, self.line.replace("../", ""), self.line.replace("v2", "v3").lower(),
                    self.line.replace("V2.1", "V2.2"), self.line.replace("14", "15"),
                    self.line.replace("Debug", "Release"), self.line.replace("V2.3", "V2.4")]:
            self.assertTrue(check(bad), bad)

    def test_no_debug_or_untested_release(self):
        self.assertFalse(verify.status_errors(self.data))
        for status in ["verified", "released", "latest", "blocked"]:
            self.assertTrue(verify.status_errors(dict(self.data, releaseStatus=status)))
        self.assertTrue(verify.status_errors(dict(self.data, buildMode="release", releaseStatus="released")))

    def test_missing_or_changed_resource_is_not_equal(self):
        m = {"a.js": "abc", "b.js": "def"}
        self.assertEqual(verify.asset_hash(m), verify.asset_hash(dict(reversed(list(m.items())))))
        self.assertNotEqual(verify.asset_hash(m), verify.asset_hash({"a.js": "abc"}))
        self.assertNotEqual(verify.asset_hash(m), verify.asset_hash(dict(m, **{"b.js": "foo"})))


class PolicyTests(unittest.TestCase):
    def policy(self, **changes):
        m = dict(buildMode="release", releaseStatus="verified", deviceValidationStatus="emulator-only",
                 physicalValidation="not-tested", deviceRiskLevel="device-sensitive",
                 deviceRiskReason="SAF and SQLite", workingTreeBuild=False)
        return verify.status_errors({**m, **changes})

    def test_candidate_and_verified_on_emulator(self):
        self.assertFalse(self.policy(releaseStatus="candidate"))
        self.assertFalse(self.policy())

    def test_approval_is_required_for_release(self):
        self.assertTrue(self.policy(releaseStatus="released"))
        for risk in ("standard", "device-sensitive"):
            self.assertFalse(self.policy(releaseStatus="released", deviceRiskLevel=risk,
                                         userApproved=True))

    def test_hardware_needs_physical_validation(self):
        for status in ("verified", "released"):
            self.assertTrue(self.policy(deviceRiskLevel="hardware-dependent",
                                        releaseStatus=status, userApproved=True))
        self.assertFalse(self.policy(deviceRiskLevel="hardware-dependent",
                                     deviceValidationStatus="physical-pass", physicalValidation="pass"))

    def test_failed_missing_or_inconsistent_device_evidence(self):
        for status in ("candidate", "verified", "released"):
            self.assertTrue(self.policy(releaseStatus=status, deviceValidationStatus="physical-fail",
                                        physicalValidation="fail", userApproved=True))
        for bad in (dict(deviceValidationStatus="not-tested"), dict(physicalValidation="pass"),
                    dict(deviceRiskReason=" "), dict(deviceRiskLevel="unknown"), dict(workingTreeBuild=True)):
            self.assertTrue(self.policy(**bad))

    def test_mandatory_reports_are_bound_to_the_build(self):
        m = dict(sourceCommit="a"*40, apkSha256="b"*64)
        rows = {key: dict(status="passed", sha256="c"*64, path="reports/"+key+".log")
                for key in ("node", "python", "catalog", "c1", "browser", "debugAvd", "releaseAvd")}
        proof = dict(**m, checks=rows)
        self.assertFalse(verify.gate_errors(m, proof))
        for k in rows:
            partial = {name: v for name, v in rows.items() if name != k}
            self.assertTrue(verify.gate_errors(m, dict(proof, checks=partial)))
        self.assertTrue(verify.gate_errors(m, dict(proof, apkSha256="d"*64)))
        rows["browser"]["status"] = "failed"
        self.assertTrue(verify.gate_errors(m, proof))


class ProvenanceTests(unittest.TestCase):
    def setUp(self):
        self.head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=verify.ROOT, text=True).strip()
        self.path = "tools/build_android.py"
        self.pin = verify.digest((verify.ROOT/self.path).read_bytes())

    def check(self, source, commit, pin):
        return verify.source_errors(source, commit, {self.path: pin}, {})

    def test_current_and_ancestor_commit_with_same_input(self):
        self.assertFalse(self.check(self.head, self.head, self.pin))
        parent = verify.run("git", "rev-parse", "HEAD^").strip()
        self.assertFalse(self.check(parent, parent, self.pin))

    def test_missing_commit_wrong_build_and_changed_input(self):
        self.assertTrue(self.check("0"*40, "0"*40, self.pin))
        self.assertTrue(self.check(self.head, "b"*40, self.pin))
        self.assertTrue(self.check(self.head, self.head, "0"*64))
        with patch.object(Path, "read_bytes", return_value=b"changed"):
            self.assertTrue(self.check(self.head, self.head, self.pin))

    def test_non_ancestor_rejected_even_with_matching_input(self):
        with patch.object(verify, "is_ancestor", return_value=False):
            self.assertTrue(self.check(self.head, self.head, self.pin))


if __name__ == "__main__":
    unittest.main()
