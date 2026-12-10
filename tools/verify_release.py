"""Read-only audit of a local offline build. No build, installation or signing."""
import sys
sys.dont_write_bytecode = True

import argparse
import io
import json
import os
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET
from zipfile import ZipFile

from android_release import ROOT, ASSETS, STRATEGY_ASSETS, digest

MANIFEST = ROOT / "reports/product-v24/release-manifest.json"
DOCS = ("README.md", "docs/README.md", "docs/USER_GUIDE.md", "docs/DEVELOPMENT.md", "docs/SPECIFICATION.md")
PIN = "9dfd897a34aa6e9247393a5e961d31b26179143edba8967c842a731bf29dbdf9"


def asset_hash(items):
    raw = json.dumps(items, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return digest(raw.encode())


def status_errors(m):
    errors = []
    status = m["releaseStatus"]
    if status not in ("candidate", "verified", "released"):
        errors.append("blocked or unknown release status")
    if m["buildMode"] not in ("debug", "release") or (m["buildMode"] == "debug" and status != "candidate"):
        errors.append("debug builds can only be test candidates")
    device = m["deviceValidationStatus"]
    physical = m.get("physicalValidation", "not-tested")
    expected = {"not-tested": "not-tested", "emulator-only": "not-tested", "physical-pass": "pass"}
    if device not in expected or expected[device] != physical:
        errors.append("failed or inconsistent device validation")
    if status in ("verified", "released"):
        risk = m.get("deviceRiskLevel")
        if risk not in ("standard", "device-sensitive", "hardware-dependent") or not m.get("deviceRiskReason", "").strip():
            errors.append("missing device risk assessment")
        if device == "not-tested" or m.get("workingTreeBuild") is not False:
            errors.append("Android validation and a committed build are required")
        if risk == "hardware-dependent" and device != "physical-pass":
            errors.append("hardware-specific physical validation required")
        if status == "released" and m.get("userApproved") is not True:
            errors.append("explicit user approval required")
    return errors


def is_ancestor(commit):
    return subprocess.run(["git", "merge-base", "--is-ancestor", commit, "HEAD"], cwd=ROOT,
                          stderr=subprocess.PIPE).returncode == 0


def source_errors(commit, build_commit, sources, assets):
    """Native inputs use raw Git bytes. Web assets follow the committed checkout rules."""
    if not re.fullmatch("[a-f0-9]{40}", commit) or commit != build_commit or not is_ancestor(commit):
        return ["unrelated or mismatched source commit"]
    inputs = {**sources, **assets}
    rules = [".gitattributes"] if assets else []
    if subprocess.run(["git", "diff", "--quiet", commit, "HEAD", "--", *rules, *inputs],
                      cwd=ROOT).returncode:
        return ["build inputs changed after the source commit"]
    requests = "".join(f"{commit}:{path}\n" for path in inputs).encode()
    stream = io.BytesIO(subprocess.check_output(["git", "cat-file", "--batch"], cwd=ROOT, input=requests))
    errors = []
    for path, pin in inputs.items():
        header = stream.readline().split()
        if len(header) != 3 or header[1] != b"blob":
            return ["missing source blob: " + path]
        raw = stream.read(int(header[2]))
        if stream.read(1) != b"\n":
            raise ValueError("invalid Git response")
        if path in assets and digest(raw) != pin:
            # The frozen v11.3 web files use LF blobs with explicit eol=crlf.
            attr = run("git", "check-attr", "--source="+commit, "eol", "--", path).strip()
            if attr == path + ": eol: crlf" and b"\r" not in raw:
                raw = raw.replace(b"\n", b"\r\n")
        if digest(raw) != pin:
            errors.append("committed input mismatch: " + path)
        if digest((ROOT/path).read_bytes()) != pin:
            errors.append("working input mismatch: " + path)
    return errors


def gate_errors(m, proof):
    errors = []
    if any(proof.get(k) != m[k] for k in ("sourceCommit", "apkSha256")):
        errors.append("test evidence belongs to another build")
    checks = ("node", "python", "catalog", "c1", "browser", "debugAvd", "releaseAvd")
    if m.get("productVersion") == "V2.5":
        checks += ("ui", "desktop")
    for name in checks:
        item = proof.get("checks", {}).get(name, {})
        if (item.get("status") != "passed" or not item.get("path") or
                not re.fullmatch("[a-f0-9]{64}", item.get("sha256", ""))):
            errors.append("missing or failed check: " + name)
    return errors


def evidence(path, expected):
    raw = local(path, "reports").read_bytes()
    if digest(raw) != expected:
        raise ValueError("evidence digest mismatch: " + path)
    return json.loads(raw)


def check_evidence(m):
    proof = evidence(m["gateReport"], m["gateReportSha256"])
    errors = gate_errors(m, proof)
    if errors:
        return errors
    for key, item in proof["checks"].items():
        data = evidence(item["path"], item["sha256"])
        if data.get("status") != "passed" or data.get("check") != key or data.get("sourceCommit") != m["sourceCommit"]:
            errors.append("invalid check receipt: " + key)
        if not data.get("logs"):
            errors.append("empty receipt: " + key)
        for log in data["logs"]:
            if log["exit"] != 0 or digest(local(log["path"], "reports").read_bytes()) != log["sha256"]:
                errors.append("failed or changed test log: " + key)
        if key == "releaseAvd" and data.get("apkSha256") != m["apkSha256"]:
            errors.append("wrong APK in user AVD evidence")
        if key == "node" and (m["testReport"], m["testReportSha256"]) not in [
                (x["path"], x["sha256"]) for x in data["logs"]]:
            errors.append("Node report not bound to receipt")
    if m.get("productVersion") == "V2.5":
        ui = evidence(m["uiAcceptance"], m["uiAcceptanceSha256"])
        errors.extend(v25_ui_errors(ui))
        desktop = proof["checks"]["desktop"]
        receipt = evidence(desktop["path"], desktop["sha256"])
        if receipt.get("assetManifestSha256") != m["assetManifestSha256"]:
            errors.append("V2.5 desktop package assets differ from APK assets")
    gate = evidence(m["aiDecision"], m["aiDecisionSha256"])
    if (gate.get("status"), gate.get("promote"), gate.get("default")) != ("INSUFFICIENT", False, "v21"):
        errors.append("V2.4 AI decision mismatch")
    return errors


def v25_ui_errors(report):
    cases = report.get("cases", [])
    required = {f"UI-AC-{i:02d}" for i in range(1, 45)}
    if {c.get("id") for c in cases} != required or len(cases) != len(required):
        return ["V2.5 requires 44 distinct UI acceptance cases"]
    return [f"{c['id']}: V2.5 mandatory UI case missing passed evidence"
            for c in cases if c.get("status") != "passed" or not c.get("evidence")]


def doc_errors(m, name, text):
    rows = [s for s in text.splitlines() if "Android 候选" in s]
    if len(rows) != 1:
        return [name + ": missing or ambiguous candidate"]
    row = rows[0]
    targets = re.findall(r"\]\(([^)]+\.apk)\)", row)
    path = os.path.relpath(ROOT / m["apkFile"], (ROOT / name).parent).replace("\\", "/")
    expected = [m["productVersion"], m["buildMode"].title(),
                f'{m["androidVersionName"]} / {m["androidVersionCode"]}', "默认 AI V2.1"]
    if targets != [path] or any(row.count(field) != 1 for field in expected):
        return [name + ": APK target, mode, product, Android version or AI mismatch"]
    for line in text.splitlines():
        if ".apk" in line and "历史" not in line and line != row and re.search(r"\]\([^)]+\.apk\)", line):
            return [name + ": conflicting current download"]
    return []


def offline_errors(name, text):
    """Reject network entry points. Plain provenance URLs and SVG namespaces are inert."""
    if re.search(r"\b(fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts\s*\()", text):
        return [name + ": network API in offline assets"]
    if re.search(r"""(?:src\s*=|url\s*\(|new\s+Audio\s*\(|\.src\s*=)\s*['"]?(?:https?:)?//""", text, re.I):
        return [name + ": remote resource"]
    if name == "battle/audio.js" and "localService===true" not in text:
        return [name + ": local-only speech check missing"]
    return []


def local(path, folder):
    p = (ROOT / path).resolve()
    if not p.is_relative_to((ROOT / folder).resolve()) or not p.is_file():
        raise ValueError("missing or unsafe path: " + path)
    return p


def run(*args):
    return subprocess.check_output(args, cwd=ROOT, encoding="utf8", errors="replace", stderr=subprocess.STDOUT)


def check(m, sdk, jdk):
    errors = status_errors(m)
    apk = local(m["apkFile"], "dist")
    if apk.parent != ROOT / "dist" or apk.suffix != ".apk":
        raise ValueError("expected dist APK")
    build = json.loads(local(m["buildReport"], "reports").read_text("utf-8"))
    report = local(m["testReport"], "reports")
    if m["releaseStatus"] in ("verified", "released"):
        errors.extend(check_evidence(m))
    if digest(report.read_bytes()) != m["testReportSha256"]:
        errors.append("test evidence mismatch")
    if m["deviceValidationStatus"] == "physical-pass":
        physical = evidence(m["deviceReport"], m["deviceReportSha256"])
        if physical.get("status") != "PASS" or physical.get("physical") is not True or physical.get("apkSha256") != m["apkSha256"]:
            errors.append("physical validation not bound to APK")
    elif m["deviceValidationStatus"] not in ("not-tested", "emulator-only"):
        errors.append("unknown device validation status")
    if m["aiDefault"] != "v21" or "const released=true" not in (ROOT/"battle/value-release.js").read_text("utf8"):
        errors.append("AI default mismatch")
    ns = "{http://schemas.android.com/apk/res/android}"
    android = ET.parse(ROOT/"android/AndroidManifest.xml").getroot()
    uses = android.find("uses-sdk")
    metadata = dict(applicationId=android.get("package"), androidVersionName=android.get(ns+"versionName"),
                    androidVersionCode=int(android.get(ns+"versionCode")), minSdk=int(uses.get(ns+"minSdkVersion")),
                    targetSdk=int(uses.get(ns+"targetSdkVersion")))
    tools = sdk / "build-tools/35.0.0"
    exe = ".exe" if os.name == "nt" else ""
    aapt = tools / ("aapt2"+exe)
    badging = run(aapt, "dump", "badging", apk)
    tree = run(aapt, "dump", "xmltree", "--file", "AndroidManifest.xml", apk)
    verify = run(jdk / ("bin/java"+exe), "-XX:-UsePerfData", "-jar", tools/"lib/apksigner.jar",
                 "verify", "--verbose", "--print-certs", apk)
    run(tools / ("zipalign"+exe), "-c", "4", apk)
    certs = re.findall(r"Signer #\d+ certificate SHA-256 digest: ([a-f0-9]+)", verify)
    if certs != [PIN] or m["signingCertSha256"] != PIN or build["signer_certificate_sha256"] != PIN:
        errors.append("signing certificate mismatch")
    attrs = dict(re.findall(r"(\w+)='([^']*)'", badging.splitlines()[0]))
    actual = dict(applicationId=attrs["name"], androidVersionCode=int(attrs["versionCode"]),
                  androidVersionName=attrs["versionName"])
    for field in ("minSdk", "targetSdk"):
        actual[field] = int(re.search(field + r"Version:'(\d+)'", badging)[1])
    if actual != metadata or any(m[k] != v for k, v in actual.items()) or actual["applicationId"] != "org.rivernotes.poker":
        errors.append("package, version or SDK mismatch")
    debug = "application-debuggable" in badging.splitlines()
    if debug != (m["buildMode"] == "debug") or debug != build["debuggable"] or m["buildMode"] != build["mode"]:
        errors.append("build mode mismatch")
    if "uses-permission" in tree or "android.permission.INTERNET" in tree:
        errors.append("unexpected permissions")
    apk_hash = digest(apk.read_bytes())
    if apk_hash != m["apkSha256"] or apk_hash != build["sha256"] or apk.name != build["artifact"]:
        errors.append("APK hash or name mismatch")
    paths = ASSETS + STRATEGY_ASSETS
    source = {p: digest(local(p, ".").read_bytes()) for p in paths}
    for p in paths:
        if p.endswith((".html", ".js", ".css")):
            errors.extend(offline_errors(p, (ROOT/p).read_text("utf8")))
    host = (ROOT/"android/src/org/rivernotes/poker/MainActivity.java").read_text("utf8")
    allowed = set(re.findall(r'case "/([^"]+)":', host)) - {"favicon.ico"}
    rule = re.search(r'path.matches\("([^"]+)"\)', host)[1]
    allowed.update(p for p in paths if re.fullmatch(rule, "/"+p))
    if set(source) != allowed or len(paths) != len(source):
        errors.append("WebView whitelist mismatch")
    with ZipFile(apk) as archive:
        files = archive.namelist()
        packaged = {p[7:]: digest(archive.read(p)) for p in files if p.startswith("assets/")}
        if len(set(files)) != len(files) or packaged != source or packaged != build["assets"]:
            errors.append("duplicate ZIP entry or APK asset mismatch")
    if asset_hash(source) != m["assetManifestSha256"]:
        errors.append("source asset hash mismatch")
    inputs = ["tools/build_android.py", "tools/android_release.py", "android/AndroidManifest.xml"]
    inputs += [p.relative_to(ROOT).as_posix() for ext in ("*.java", "*.xml")
               for p in (ROOT/"android").rglob(ext) if p.name != "AndroidManifest.xml"]
    if build["sources"] != {p: digest((ROOT/p).read_bytes()) for p in inputs}:
        errors.append("native or build source mismatch")
    elif build["assets"] == source:
        errors.extend(source_errors(m["sourceCommit"], build["commit"], build["sources"], source))
    for name in DOCS:
        errors.extend(doc_errors(m, name, (ROOT/name).read_text("utf-8-sig")))
    return dict(status="blocked" if errors else m["releaseStatus"], errors=errors, apk=apk.name,
                apkSha256=apk_hash, signingCertSha256=certs, debuggable=debug, assets=len(packaged),
                assetManifestSha256=asset_hash(packaged), **actual)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    parser.add_argument("--sdk", type=Path, default=ROOT/".work/toolchain/android-sdk")
    parser.add_argument("--jdk", type=Path, default=ROOT/".work/toolchain/jdk17.0.21_1")
    args = parser.parse_args()
    try:
        result = check(json.loads(args.manifest.read_text("utf8")), args.sdk.resolve(), args.jdk.resolve())
    except Exception as error:
        result = dict(status="blocked", errors=[str(error)])
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return int(result["status"] == "blocked")


if __name__ == "__main__":
    sys.exit(main())
