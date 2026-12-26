"""Build an Android preview and publish its verified download metadata."""

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values

root = Path(__file__).resolve().parents[1]
version_match = re.search(
    r"^version:\s*([^+\s]+)\+(\d+)\s*$",
    (root / "mobile/pubspec.yaml").read_text(encoding="utf-8"),
    re.MULTILINE,
)
if not version_match:
    raise SystemExit("Set a version and build number in mobile/pubspec.yaml.")
settings = {**dotenv_values(root / ".env", encoding="utf-8-sig"), **os.environ}
url = settings.get("SUPABASE_URL") or settings.get("VITE_SUPABASE_URL")
anon = settings.get("SUPABASE_ANON_KEY") or settings.get("VITE_SUPABASE_ANON_KEY")
if not url or not anon:
    raise SystemExit(
        "Configure the public Supabase URL and anon key in .env before building."
    )
# Only the public project key may be compiled into a downloadable APK.
if not anon.startswith("sb_publishable_"):
    try:
        payload = anon.split(".")[1]
        role = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["role"]
    except (ValueError, IndexError, KeyError, TypeError):
        raise SystemExit("A Supabase publishable or anon key is required.") from None
    if role != "anon":
        raise SystemExit("Refusing to package a privileged Supabase key.")
parser = argparse.ArgumentParser()
targets = parser.add_mutually_exclusive_group()
targets.add_argument("--stage", action="store_true", help="Build outside the public site until the mobile API is deployed")
targets.add_argument("--usb", action="store_true", help="Pin a local checkout certificate for Android USB testing")
targets.add_argument("--usb-emulator", action="store_true", help="Pin the local API for an x86-64 Android emulator over adb reverse")
targets.add_argument("--arm64", action="store_true", help="Build a smaller ARM64 phone package outside the universal download directory")
parser.add_argument("--no-pub", action="store_true", help="Use the already resolved Flutter dependencies")
options = parser.parse_args()
pin = ""
# Use the same HTTPS deployment as the web dashboard on a phone away from a PC.
deployment = json.loads((root / "frontend/dashboard/vercel.json").read_text(encoding="utf-8"))
endpoint = next(rule["destination"] for rule in deployment["rewrites"] if rule["source"] == "/api/:path*")
default_api = endpoint.removesuffix("/api/:path*")
api = (settings.get("SPROUTSYNC_API_URL") or default_api).strip().rstrip("/")
if options.usb or options.usb_emulator:
    from mobile_usb import ORIGIN, public_certificate
    api, pin = ORIGIN, public_certificate()
if api:
    origin = urlsplit(api)
    if origin.scheme != "https" or not origin.hostname or origin.username or origin.password or origin.path or origin.query or origin.fragment:
        raise SystemExit("SPROUTSYNC_API_URL must be a trusted HTTPS origin.")
else:
    raise SystemExit("An HTTPS API origin is required for mobile workflows.")
environment = dict(os.environ)
environment.pop("DEBUG", None)
arm64_only = options.usb or options.arm64
single_abi = "arm64-v8a" if arm64_only else "x86_64" if options.usb_emulator else None
platforms = "android-arm64" if arm64_only else "android-x64" if options.usb_emulator else "android-arm,android-arm64,android-x64"
java = list((root / ".tools/java").glob("jdk*"))
if java and not environment.get("JAVA_HOME"):
    environment["JAVA_HOME"] = str(java[0])
if not environment.get("ANDROID_HOME") and not environment.get("ANDROID_SDK_ROOT") and (root / ".tools/android-sdk").is_dir():
    environment["ANDROID_HOME"] = str(root / ".tools/android-sdk")
flutter = shutil.which("flutter")
if not flutter:
    local_flutter = root / ".tools/flutter/bin" / ("flutter.bat" if os.name == "nt" else "flutter")
    if local_flutter.is_file():
        flutter = str(local_flutter)
if not flutter:
    raise SystemExit("Install Flutter and add its bin directory to PATH; run flutter doctor. See SETUP.md.")
tool_root = root / ".tools"
tool_root.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(
    prefix="mobile-build-", dir=tool_root
) as temporary:
    config = Path(temporary) / "public-config.json"
    config.write_text(
        json.dumps({"SUPABASE_URL": url, "SUPABASE_ANON_KEY": anon, "SPROUTSYNC_API_URL": api, "SPROUTSYNC_USB_CERT": pin}), encoding="utf-8"
    )
    command = [
        str(flutter),
        "--no-version-check",
        "build",
        "apk",
        "--release",
        *(["--no-pub"] if options.no_pub else []),
        *(["--split-per-abi"] if single_abi else []),
        "--tree-shake-icons",
        "--target-platform",
        platforms,
        "--dart-define-from-file=" + str(config),
    ]
    subprocess.run(command, cwd=root / "mobile", env=environment, check=True)
apk = root / "mobile/build/app/outputs/flutter-apk" / (
    f"app-{single_abi}-release.apk" if single_abi else "app-release.apk"
)
# Catch ABI-specific version offsets before distributing an APK that would
# block the next universal update on the same phone.
gradle_output = root / "mobile/build/app/outputs/apk/release/output-metadata.json"
artifacts = json.loads(gradle_output.read_text(encoding="utf-8"))["elements"]
artifact = next((item for item in artifacts if item["outputFile"] == apk.name), None)
if (
    not artifact
    or artifact["versionCode"] != int(version_match[2])
    or artifact["versionName"] != version_match[1]
):
    raise SystemExit("Android release version does not match mobile/pubspec.yaml.")
with zipfile.ZipFile(apk) as package:
    # Reject packages where a plugin advertises a CPU without a Flutter runtime.
    native = {
        path.split("/")[1]
        for path in package.namelist()
        if path.startswith("lib/") and path.endswith(".so")
    }
    expected = {single_abi} if single_abi else {"arm64-v8a", "armeabi-v7a", "x86_64"}
    if native != expected:
        raise SystemExit(f"Unexpected Android architectures: {sorted(native)}")
    for abi in native:
        for lib in ("libapp.so", "libflutter.so"):
            if not package.getinfo(f"lib/{abi}/{lib}").file_size:
                raise SystemExit(f"Missing Android runtime for {abi}")
# Machine-specific USB packages and alternate environments never overwrite
# the checked-in deployment artifact.
target = (tool_root / "emulator-downloads" if options.usb_emulator else
          tool_root / "usb-downloads" if pin else
          tool_root / "arm64-downloads" if options.arm64 else
          tool_root / "staged-downloads" if options.stage else
          tool_root / "custom-downloads" if api != default_api else
          root / "frontend/dashboard/public/downloads")
target.mkdir(parents=True, exist_ok=True)
destination = target / "sproutsync-preview.apk"
shutil.copyfile(apk, destination)
metadata = {
    "available": True,
    "version": version_match[1],
    "build_number": int(version_match[2]),
    "platform": "Android QA (x86-64)" if options.usb_emulator else "Android 7.0+ (ARM64)" if arm64_only else "Android 7.0+ (ARM and x86-64)",
    "filename": destination.name,
    "url": "/downloads/" + destination.name,
    "size_bytes": destination.stat().st_size,
    "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
    "channel": "Internal USB build" if pin else "Internal Android build",
}
(target / "mobile-release.json").write_text(
    json.dumps(metadata, indent=2), encoding="utf-8"
)
print("Android package:", destination.relative_to(root))
print("Size:", metadata["size_bytes"], "bytes; SHA-256:", metadata["sha256"])
