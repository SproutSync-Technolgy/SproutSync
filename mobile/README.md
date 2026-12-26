# SproutSync Field for Android

**Internal preview 0.6.0+12** · Flutter · Android 7.0 or later

Buyers can find growers, save favorites on this phone and contact sellers without an account. Growers and quality checkers use an existing approved account. New staff apply through the web portal. Administrators use the web console.

The first launch introduces Find, Compare and Connect. Swipe through the tour or choose **Skip**. A returning signed-out user sees sign-in with an option to browse as a buyer. Use the tour link to replay the introduction. A valid returning session still goes through a server check.

See the [mobile experience and QA guide](../docs/mobile-experience.md) for the role journeys, data limits and release checks.

## Run locally

Install Flutter stable and the Android toolchain as described in [SETUP.md](../SETUP.md). Run `flutter doctor`. Use a test Supabase project and a compatible HTTPS API backed by the same project. A frontend dev server is unnecessary.

From `mobile/`, put only public values in the ignored `config.local.json` file.

```json
{
  "SUPABASE_URL": "https://your-project.supabase.co",
  "SUPABASE_ANON_KEY": "your-public-client-key",
  "SPROUTSYNC_API_URL": "https://your-api-host.example"
}
```

Use the origin without an API path. Keep service keys, passwords, database URLs and OAuth secrets off the phone. The app adds `/api/v1/mobile` and refuses insecure API origins and redirects.

```powershell
flutter pub get
flutter analyze
flutter test
flutter run --dart-define-from-file=config.local.json
```

## Server prerequisites

1. Validate the Alembic chain, then apply through `0035_mobile_google_guard` on the target Supabase project. Revision 0034 stores write receipts and the optional email summary preference. Revision 0035 guards Google sign-in for the app. The migration validation command rolls back its changes.
2. Deploy FastAPI with the mobile router. Check `GET /api/v1/mobile/config`, `GET /api/v1/mobile/stores` and both approved staff roles on the same server. A missing router prevents browsing and staff access. The previous public APK should stay available until the API is ready.
3. Confirm the callback and recovery email setup below. Verify unknown, pending, inactive, admin and mismatched identities. Keep remote watering disabled until the supervised hardware checks pass.
4. Verify the dashboard and admin builds, including the web application and staff verification paths. Test a signed production candidate before public distribution.

From the repository root, use a configured backend virtual environment.

```powershell
$env:PYTHONPATH = "$PWD/backend/api"
backend/api/.venv/Scripts/python.exe scripts/validate_pending_migrations.py
backend/api/.venv/Scripts/python.exe scripts/check_mobile_auth.py
backend/api/.venv/Scripts/python.exe scripts/verify_mobile_google_guard.py
```

### Authentication and password recovery

* Supabase Auth manages tokens and password recovery. The API resolves an already-linked subject with a verified matching email. Selecting a role only changes the sign-in guidance. The verified account controls access.
* Keep the existing web redirects. Add exactly `io.sproutsync.app://login-callback/` in Supabase **Authentication → URL Configuration → Redirect URLs**. Google Cloud's web client uses `https://<project>.supabase.co/auth/v1/callback`. If the phone opens localhost, check the Supabase allowlist and start a fresh browser session.
* The callback check inspects its own authorization flow without completing a Google login or sending a message. With opaque OAuth state it can use a read-only database lookup. A match verifies the redirect configuration only.
* Android uses PKCE. [Supabase Auth](https://github.com/supabase/auth/blob/master/internal/api/external.go#L195-L239) sets the flow's user ID in the transaction that handles the Google identity. The trigger on `auth.flow_state` rejects the mobile Google callback unless that ID belongs to an active grower or evaluator outside the admin roster. Rejection rolls back that transaction. Web signup and recovery have separate callbacks. The API also checks the verified email, subject, account status and role on every staff request.
* The app fetches `/api/v1/mobile/config` on each Google tap. The flag requires the enabled database trigger. Set `MOBILE_GOOGLE_EXISTING_ONLY=false` to turn the button's sign-in flow off during an incident. The production check will flag the outage. Email sign-in remains available.
* The guard depends on the hosted Auth schema and PKCE transaction. Recheck it after provider upgrades or callback changes. The rollback test needs one verified account per staff role and only changes synthetic flow rows. Separately test the browser handoff on Android with approved and unknown accounts and verify that the latter leaves no new identity. Check web Google registration separately.
* For a forgotten password, send the recovery email, enter the 6–8 digit recovery code and choose a new password. A new code can be requested after 60 seconds. Configure the Supabase recovery template to include the token. Recovery links also require the native callback. Sign in again after reset. See [workspace setup](../docs/workspace-release.md).

### Chamber controls

Leave `MOBILE_SUPERVISED_IRRIGATION=false` until a supervised bench review validates the controller, tank thresholds, local stop and independent safety protections. The current command protocol uses latched relays. The app never infers pump flow or a completed cycle from a schedule or broker acknowledgment. A remote stop request depends on connectivity. Hardware safety must operate locally. Photo uploads are disabled.

## Android packaging

Use the root `.env` public Supabase settings and the dashboard's HTTPS API destination, or set `SPROUTSYNC_API_URL` to the intended HTTPS origin. With Flutter dependencies resolved, run from the repository root.

```powershell
backend/api/.venv/Scripts/python.exe scripts/build_mobile.py --stage --no-pub
backend/api/.venv/Scripts/python.exe scripts/build_mobile.py --arm64 --no-pub
```

| Target | Output | Use |
| --- | --- | --- |
| `--stage` | `.tools/staged-downloads/` | Universal internal build for ARM, ARM64 and x86-64 |
| `--arm64` | `.tools/arm64-downloads/` | Smaller package for compatible 64-bit ARM phones |
| `--usb` | `.tools/usb-downloads/` | ARM64 testing with the checkout's loopback certificate |
| `--usb-emulator` | `.tools/emulator-downloads/` | x86-64 emulator testing with the same certificate and port forwarding |
| No target flag | `frontend/dashboard/public/downloads/` | Replaces the website APK and manifest together when using the dashboard API origin |

An alternate API origin without a target flag goes to `.tools/custom-downloads/`.

For USB testing, use the intended test database. Run `scripts/mobile_usb.py` with the backend environment and `PYTHONPATH` above. Forward port 8443 with `adb -s <serial> reverse tcp:8443 tcp:8443`. The USB server uses the configured database and runs without the telemetry consumer. Keep its local key private. Never distribute a USB build.

Each directory contains `sproutsync-preview.apk` and `mobile-release.json`. Compare the file length and SHA-256 to the manifest and run Android SDK `apksigner verify` on the APK. The universal download and its manifest must stay paired. After a planned website release, rebuild the dashboard to verify the packaged download.

The preview uses development signing. Store delivery requires a protected release key. iOS build and device validation require macOS, Xcode and Apple signing.
