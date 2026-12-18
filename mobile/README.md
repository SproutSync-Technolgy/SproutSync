# SproutSync Mobile

The Flutter app shares Supabase Auth and database access policies with the web app.
Choose **Download mobile app** to save `SproutSync.apk` directly from the landing
page or mobile menu. The browser may ask for download confirmation.

The first visit introduces Find, Compare and Connect. Choose **Skip** or
**Get started** to browse as a buyer or select a staff role. Buyers get Home,
Search, Saved and Account without creating an account. Favorites stay on
the current phone. Staff sign-in always checks the actual account permissions.

Returning users go straight to sign-in or resume an active session. After an
upgrade, choose **View tour** on the sign-in screen to see the new introduction.

Staff have four areas. **Home** prioritizes alerts and assigned work. The middle
tabs match the role, such as **Trays** and **Machine** for growers or **Requests**
and **Conditions** for evaluators. **Account** contains preferences and sign-out.
Search, scan and refresh are in the app bar. A user can scan the label on
a batch or chamber at the point of work, open its shared record, record maintenance
as an operator, submit an independent assessment as an evaluator, and respond to
alerts. Historical reports, exports, access management, and detailed planning stay
on the web instead of being duplicated on a smaller screen.

### Staff registration

Choose **I grow or check sprouts** and **Create an account**. The same action is
available from sign-in. Select Grower or Quality checker and enter contact and
workspace details. Review the summary before requesting a code.

| Applicant | Required proof | Verification |
| --- | --- | --- |
| Grower | Farm and controller serial in ESP32-SS-YYYY-NNN format | SMS to the Philippine mobile number |
| Quality checker | Institution and accreditation or faculty ID | Email to the account address |

The app calls `POST /api/v1/auth/register` and uses the returned challenge for
`/api/v1/auth/verify/{sms|email}/{send|confirm}`. The code and registration
token stay in memory. Keep the app open when checking your messages. If Android
ends the registration session before confirmation, restart signup. Verification
allows sign-in to check the application. Approval is separate. Only approved
growers and evaluators can open the mobile workspaces. Administrators use the
web console.

### Field tasks

The app provides email/password and Google sign-in plus prefilled profile
confirmation. Operators can find batches by search or scan, update stage/notes,
record maintenance against a chamber, and acknowledge or resolve alerts. Equipment
registration and serial grants use the web workflow. Evaluators can review
shared records and evidence and submit an assessment that never overwrites machine
readings. Account and notification settings persist in Supabase. Pull-to-refresh
and a foreground 30-second refresh recover missed changes. Database change events
also trigger a debounced refresh. Only the latest raw reading per device is fetched;
the app no longer downloads the entire telemetry history every round. A failed
source keeps its previous in-memory records and displays a warning.

This is an independent installed application: using it does not require opening
or running the web frontend. It still requires the configured hosted data services
and the backend ingestion worker for new sensor data. It has no persistent offline
cache, automatic pump control or background push delivery.

Read the [mobile experience guide](../docs/mobile-experience.md) for the screen
purposes, color palette, supported features, design references and realistic
roadmap.

## Run and validate

Install a compatible Flutter stable SDK on PATH and run `flutter doctor` first.
An optional local SDK at `../.tools/flutter` is supported. See [SETUP.md](../SETUP.md)
for system dependencies; do not copy SDK paths from another developer's machine.

```powershell
flutter pub get
flutter analyze
flutter test
flutter run --dart-define-from-file=config.local.json
```

The ignored `config.local.json` file should contain only the public client values:

```json
{
  "SUPABASE_URL": "https://your-project.supabase.co",
  "SUPABASE_ANON_KEY": "your-public-client-key",
  "SPROUTSYNC_API_URL": "https://your-api-host.example"
}
```

Never put service-role keys, database passwords, SMTP passwords, or Google client
secrets in a mobile build. Row-level policies enforce user access to the database.

## Build the downloadable Android preview

From the repository root, after configuring `.env` and Android/Java tooling:

```powershell
backend/api/.venv/Scripts/python.exe scripts/build_mobile.py
backend/api/.venv/Scripts/python.exe scripts/build_mobile.py --arm64
```

The helper reads only the public Supabase values into a temporary build definition,
builds the Android package using the dashboard’s HTTPS API, and places it in
`frontend/dashboard/public/downloads/sproutsync-preview.apk` with a release manifest
and SHA-256 checksum. The native libraries are compressed in the APK. Android extracts the matching
libraries at installation. Commit the release APK and manifest together.
The dashboard build checks the packaged file against the manifest. USB-only
builds go into `.tools/usb-downloads`, separate from the deployable files.
The second command makes a smaller ARM64-only package in `.tools/arm64-downloads`.
Keep the universal artifact for older ARM phones and x86-64 emulators. Both
builds require the trusted HTTPS API origin and the same public Supabase project.

This is a development preview using Android's development signing certificate,
not a Play Store release. It targets Android 7.0+ on ARM, ARM64 and x86-64 devices. The build keeps
the full icon font because Windows application control blocks the local Flutter
font-subset optimizer. Store distribution needs a production signing key. iOS
distribution requires macOS/Xcode and an Apple signing identity.

## Supabase Auth setup

Apply the Alembic migrations and the email templates described in
[`docs/workspace-release.md`](../docs/workspace-release.md). Add
`io.sproutsync.app://login-callback/` to the Supabase redirect allowlist. Android
and iOS deep-link handlers and camera-permission descriptions are included.

### Google sign-in opens localhost on the phone

`localhost` on a phone means the phone itself, not your development computer.
If Google completes sign-in and the browser opens `http://localhost:5173`,
hosted Supabase Auth is falling back to its Site URL instead of the native callback.
Changing the computer's IP address in the APK is not the solution.

1. Open your Supabase project's **Authentication > URL Configuration**.
2. Under **Redirect URLs**, add exactly `io.sproutsync.app://login-callback/`
   (including the trailing slash), then save. Keep existing web redirect entries.
3. In Google Cloud's web OAuth client, keep the authorized redirect URI as
   `https://<your-project>.supabase.co/auth/v1/callback`. The custom app URI belongs
   in Supabase, not in Google's web client configuration.
4. Close the failed browser tab and start a fresh Google sign-in from the APK.
   A previous failed callback cannot be reused. Allow the browser to open SproutSync
   when prompted. Both the phone and computer can use different networks; the APK
   talks directly to hosted Supabase and does not need a local backend for sign-in.

From the repository root, check the actual hosted redirect without signing in
or sending an email:

```powershell
backend/api/.venv/Scripts/python.exe scripts/check_mobile_auth.py
```

The check starts its own anonymous OAuth authorization without following Google,
then inspects only that request's redirect metadata. Both printed addresses should
be `io.sproutsync.app://login-callback/`. For Auth versions with opaque state it
uses `DATABASE_URL` locally for a read-only lookup of its own flow; database
credentials never go in the APK. It does not change hosted Auth settings.

The app uses the system browser for Google sign-in. The native callback also
handles provider verification and password recovery. Password registration
uses the role-specific API challenges described above.

Mobile workspaces filter sample records. Wi-Fi provisioning
and physical irrigation remain controller responsibilities. Native push delivery
and offline telemetry caching are separate hardware/platform integration work.
