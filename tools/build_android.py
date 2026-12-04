"""Build a locally signed, offline APK with JDK 17+ and Android SDK Build Tools 35.0.0."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from android_release import ASSETS, STRATEGY_ASSETS, ROOT, preflight, publish, version_info


def execute(command, **kwargs):
    subprocess.run([str(x) for x in command], check=True, **kwargs)


def require(path):
    if not path.is_file():
        raise SystemExit(f"Missing tool or input: {path}")
    return path


def signing_key(work):
    folder = work / "development-signing"
    key = require(Path(os.environ.get("POKER_KEYSTORE", folder / "river-notes.p12")))
    password = require(Path(os.environ.get("POKER_PASSWORD_FILE", folder / "store-password")))
    return key, {**os.environ, "POKER_LOCAL_KEY_PASS": password.read_text(encoding="utf-8").rstrip("\r\n")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", default=os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT"))
    parser.add_argument("--jdk", default=os.environ.get("JAVA_HOME"))
    parser.add_argument("--edition", choices=("equity", "strategy"), default="strategy")
    parser.add_argument("--mode", choices=("debug", "release"), default="debug")
    parser.add_argument("--version-code", type=int, help="Assert the shared manifest version")
    options = parser.parse_args()
    if not options.sdk or not options.jdk:
        parser.error("supply --sdk and --jdk, or set ANDROID_HOME and JAVA_HOME")
    sdk, jdk = Path(options.sdk).resolve(), Path(options.jdk).resolve()
    tools = sdk / "build-tools" / "35.0.0"
    suffix = ".exe" if os.name == "nt" else ""
    aapt, align = [require(tools / (name + suffix)) for name in ("aapt2", "zipalign")]
    legacy_aapt = require(tools / ("aapt" + suffix))
    d8, signer = [require(tools / "lib" / (name + ".jar")) for name in ("d8", "apksigner")]
    java, javac = [require(jdk / "bin" / (name + suffix)) for name in ("java", "javac")]
    platform = require(sdk / "platforms" / "android-35" / "android.jar")
    lambda_stubs = require(tools / "core-lambda-stubs.jar")
    manifest_source = require(ROOT / "android" / "AndroidManifest.xml")
    strings = require(ROOT / "android/res/values/strings.xml")
    app_name = ET.parse(strings).getroot().findtext("string[@name='app_name']")
    if not app_name or not app_name.strip():
        raise SystemExit("Android app_name is missing")
    resource_sources = sorted(strings.parent.parent.rglob("*.xml"))
    sources = sorted((ROOT / "android" / "src").rglob("*.java"))
    if not sources:
        raise SystemExit("Missing Android Java sources")
    work = ROOT / ".work" / "android-build"
    work.mkdir(parents=True, exist_ok=True)
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    tree = ET.parse(manifest_source)
    ns = "http://schemas.android.com/apk/res/android"
    version, version_name = version_info()
    if options.version_code not in (None, version):
        parser.error("--version-code must match android/AndroidManifest.xml")
    asset_paths = ASSETS + STRATEGY_ASSETS if options.edition == "strategy" else ASSETS
    evidence = preflight(options.mode)
    debug = options.mode == "debug"
    key, env = signing_key(work)
    with tempfile.TemporaryDirectory(dir=work) as folder:
        build = Path(folder)
        assets, classes, dex = [build / name for name in ("assets", "classes", "dex")]
        for directory in (assets, classes, dex):
            directory.mkdir()
        for rel in asset_paths:
            copy = assets / rel
            copy.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(require(ROOT / rel), copy)
        unsigned = build / "unsigned.apk"
        manifest = build / "AndroidManifest.xml"
        ET.register_namespace("android", ns)
        tree.find("application").set(f"{{{ns}}}debuggable", str(debug).lower())
        tree.write(manifest, encoding="utf-8", xml_declaration=True)
        resources = build / "resources.zip"
        execute([aapt, "compile", "--dir", strings.parent.parent, "-o", resources])
        execute([aapt, "link", *(["--debug-mode"] if debug else []), "-o", unsigned, "-I", platform, "--manifest", manifest, "-A", assets,
                 "--min-sdk-version", "28", "--target-sdk-version", "35", resources])
        execute([javac, "-encoding", "UTF-8", "-source", "8", "-target", "8",
                 "-bootclasspath", os.pathsep.join(map(str, (lambda_stubs, platform))), "-d", classes, *sources])
        class_jar = build / "classes.jar"
        with ZipFile(class_jar, "w", ZIP_DEFLATED) as archive:
            for entry in classes.rglob("*.class"):
                archive.write(entry, entry.relative_to(classes).as_posix())
        execute([java, "-cp", d8, "com.android.tools.r8.D8", "--lib", platform,
                 "--min-api", "28", "--output", dex, class_jar])
        combined = build / "combined.apk"
        # Write consistent local and central headers before zipalign adjusts offsets.
        with ZipFile(unsigned) as resources_apk, ZipFile(combined, "w") as archive:
            for entry in resources_apk.infolist():
                archive.writestr(entry, resources_apk.read(entry))
            archive.write(require(dex / "classes.dex"), "classes.dex", compress_type=ZIP_STORED)
        aligned = build / "aligned.apk"
        execute([align, "-f", "4", combined, aligned])
        signed = build / "signed.apk"
        execute([java, "-jar", signer, "sign", "--ks", key, "--ks-key-alias", os.environ.get("POKER_KEY_ALIAS", "river-notes"),
                 "--ks-pass", "env:POKER_LOCAL_KEY_PASS", "--v4-signing-enabled", "false",
                 "--out", signed, aligned], env=env)
        verification = subprocess.check_output([str(java), "-jar", str(signer), "verify", "--verbose", "--print-certs",
                                                str(signed)], encoding="utf-8")
        print(verification, end="")
        certificate_prefix = "Signer #1 certificate SHA-256 digest: "
        cert_sha256 = next(line.removeprefix(certificate_prefix) for line in verification.splitlines()
                           if line.startswith(certificate_prefix))
        # Pin the established app identity before making an installable artifact available.
        if cert_sha256.lower() != "9dfd897a34aa6e9247393a5e961d31b26179143edba8967c842a731bf29dbdf9":
            raise SystemExit("Signer does not match the existing org.rivernotes.poker certificate")
        execute([align, "-c", "4", signed])
        badging = subprocess.check_output([str(aapt), "dump", "badging", str(signed)], encoding="utf-8")
        if ("application-debuggable" in badging.splitlines()) != debug:
            raise SystemExit("APK debugging flag mismatch")
        for item in ("name='org.rivernotes.poker'", f"versionCode='{version}'", f"versionName='{version_name}'"):
            if item not in badging.splitlines()[0]:
                raise SystemExit(f"APK package/version mismatch: {item}")
        launcher_icons = ["res/mipmap-anydpi-v26/ic_launcher.xml", "res/mipmap-anydpi-v33/ic_launcher.xml"]
        for output in (badging, subprocess.check_output([str(legacy_aapt), "dump", "badging", str(signed)], encoding="utf-8")):
            if f"application-label:'{app_name}'" not in output.splitlines() or not any(
                    line.startswith("launchable-activity:") and f"label='{app_name}'" in line for line in output.splitlines()):
                raise SystemExit("APK application or launcher label mismatch")
            if not any(line.startswith("application:") and f"icon='{launcher_icons[1]}'" in line
                       for line in output.splitlines()):
                raise SystemExit("APK launcher icon mismatch")
        icon_tree = subprocess.check_output([str(aapt), "dump", "xmltree", "--file", launcher_icons[1], str(signed)], encoding="utf-8")
        if not all(f"E: {tag} " in icon_tree for tag in ("adaptive-icon", "foreground", "background", "monochrome")):
            raise SystemExit("APK adaptive icon layers are incomplete")
        with ZipFile(signed) as apk:
            if not set(launcher_icons + ["res/drawable/ic_launcher_foreground.xml",
                                         "res/drawable/ic_launcher_monochrome.xml"]).issubset(apk.namelist()):
                raise SystemExit("APK launcher assets are incomplete")
            archive_assets = {name.removeprefix("assets/") for name in apk.namelist() if name.startswith("assets/")}
            if archive_assets != set(asset_paths):
                raise SystemExit("Unexpected APK assets")
            for rel in asset_paths:
                if apk.read("assets/" + rel) != (ROOT / rel).read_bytes():
                    raise SystemExit(f"APK asset mismatch: {rel}")
        evidence.update({
                "build_tools": "35.0.0", "android_api": 35, "min_api": 28,
                "signature_verified": True, "signer_certificate_sha256": cert_sha256, "zip_alignment_verified": True,
                "edition": options.edition, "package": "org.rivernotes.poker", "label": app_name,
                "launcher_icons": launcher_icons,
                "version_code": version, "version_name": version_name, "debuggable": debug,
                "sources": {path.relative_to(ROOT).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
                            for path in [Path(__file__).resolve(), ROOT / "tools/android_release.py", manifest_source,
                                         *resource_sources, *sources]},
                "assets": {rel: hashlib.sha256((ROOT / rel).read_bytes()).hexdigest() for rel in asset_paths},
                "device_status": "Build only. See scenario-training/VALIDATION.md for runtime evidence."})
        label = f"{options.edition}-v{version}-{options.mode}"
        publish(signed, f"poker-{options.edition}-android-v{version}-{options.mode}.apk",
                f"android-build-{label}", evidence)


if __name__ == "__main__":
    main()
