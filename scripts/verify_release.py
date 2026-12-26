"""Read-only checks for the built clients and the production release of one commit."""
import argparse
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
HOME = "https://sprout-sync-home.vercel.app"
ADMIN = "https://admin-sprout-sync.vercel.app"
API = "https://sproutsync-sw6r.onrender.com"
MANIFEST = "/downloads/mobile-release.json"
APK = "/downloads/sproutsync-preview.apk"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fetch(url, limit=2_000_000):
    req = Request(url, headers={"Cache-Control": "no-cache", "User-Agent": "SproutSync-Release/1"})
    with urlopen(req, timeout=45) as response:
        require(response.url == url and response.status == 200, f"Unexpected response from {url}")
        data = response.read(limit + 1)
        require(len(data) <= limit, "Response larger than expected")
        return data, response.headers


def check(sha, local):
    for app, folder, base in (("home", "dashboard", HOME), ("admin", "admin", ADMIN)):
        if local:
            html = (ROOT / "frontend" / folder / "dist/index.html").read_bytes()
        else:
            html, headers = fetch(base + "/")
            require(headers.get("X-Frame-Options", "").lower() == "deny", f"{app} framing policy")
            require(headers.get("X-Content-Type-Options") == "nosniff", f"{app} MIME protection")
        require(f'{app}@{sha}'.encode() in html, f"{app} revision mismatch")
    dashboard = ROOT / "frontend/dashboard"
    manifest = json.loads((dashboard / "public" / MANIFEST[1:]).read_bytes())
    version = f"{manifest['version']}+{manifest['build_number']}"
    require(f"version: {version}" in (ROOT / "mobile/pubspec.yaml").read_text().splitlines(),
            "Flutter and hosted Android versions differ")
    require(manifest["available"] and manifest["url"] == APK, "Unexpected download manifest")
    if local:
        body = (dashboard / "dist" / APK[1:]).read_bytes()
    else:
        for origin in (API, HOME, ADMIN):
            data, headers = fetch(origin + "/api/v1/health")
            require(headers.get("X-SproutSync-Revision") == sha, f"API revision mismatch at {origin}")
            require(json.loads(data)["status"] == "ok", f"API not healthy at {origin}")
        require(json.loads(fetch(API + "/api/v1/ready")[0])["status"] == "ready", "API not ready")
        mobile, headers = fetch(API + "/api/v1/mobile/config")
        require(headers.get("X-SproutSync-Revision") == sha, "Mobile API revision mismatch")
        require(json.loads(mobile).get("latest_version") == manifest["version"],
                "Mobile API and Android package versions differ")
        require(json.loads(mobile).get("google_existing_only") is True,
                "Mobile Google sign-in disabled or missing the database guard")
        require(json.loads(fetch(HOME + MANIFEST)[0]) == manifest, "Stale release manifest")
        body, headers = fetch(HOME + APK, manifest["size_bytes"])
        require(headers.get_content_type() == "application/vnd.android.package-archive", "APK MIME type")
        require(headers.get_content_disposition() == "attachment", "APK download disposition")
    require(len(body) == manifest["size_bytes"] and hashlib.sha256(body).hexdigest() == manifest["sha256"],
            "Android package length or checksum mismatch")
    print(f"Verified {'local' if local else 'production'} release {sha} and APK {version}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sha")
    parser.add_argument("--local", action="store_true")
    parser.add_argument("--wait", type=int, default=0)
    args = parser.parse_args()
    if not re.fullmatch("[0-9a-f]{40}", args.sha) or not 0 <= args.wait <= 1800:
        parser.error("Provide a 40-character commit hash and 0–1800 seconds of wait time")
    deadline = time.monotonic() + args.wait
    while True:
        try:
            check(args.sha, args.local)
            break
        except (OSError, ValueError, KeyError) as error:
            if time.monotonic() >= deadline:
                raise SystemExit(str(error)) from error
            print(f"Waiting for rollout. {error}", flush=True)
            time.sleep(20)
