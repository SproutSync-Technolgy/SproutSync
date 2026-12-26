# SproutSync Field · Mobile experience and QA guide

**Version 0.6.0+12** · Android preview · [Install and configure](../mobile/README.md) · [Design reference](https://sproutsync-prototype.figma.site/app)

## What the phone is for

Buyers can compare nearby suppliers while shopping. Growers can scan a label and record work at the chamber. Quality checkers can review a shared sample while it is in front of them. The web portal handles staff applications, equipment assignment, evaluator permissions, listing management, planning, exports and administration.

### Entry and permissions

```mermaid
flowchart TD
    Start[Launch] --> Resume{Stored staff session?}
    Resume -->|No| First{First visit?}
    First -->|Yes| Tour[Find • Compare • Connect]
    Tour -->|Finish or skip| Entry[Choose how to use the app]
    First -->|No| Login[Staff sign-in]
    Entry -->|Buyer| Market[Public grower directory]
    Entry -->|Staff| Role[Grower or quality checker]
    Role --> Login
    Login -->|Guest option| Market
    Login -->|Forgot password| Reset[Email → recovery code → new password]
    Reset --> Login
    Login -->|Authenticated| Access{Server checks existing identity}
    Resume -->|Yes, within idle limit| Access
    Resume -->|Expired| Exit[Close private workspace]
    Access -->|Approved operator| Grow[Home • Trays • Machine • Account]
    Access -->|Approved evaluator| Check[Home • Requests • Conditions • Account]
    Access -->|Pending| Wait[Check again or sign out]
    Wait -->|Retry| Access
    Access -->|Admin or invalid identity| Exit
    Access -->|Network problem| Retry[Retry or sign out]
    Retry -->|Retry| Access
    Check -->|Sign out or idle timeout| Exit
    Grow -->|Sign out or idle timeout| Exit
    Exit --> Login
```

A role selection helps the user find the right entry point. FastAPI verifies the Supabase token, subject, confirmed email, active status and existing role. Dedicated admins take precedence over overlapping staff records. An unknown or mismatched identity never creates a staff record. The app clears local access after a definitive denial. Admins see a web-console instruction.

Staff receive a countdown after 14 idle minutes and sign out at 15 minutes. Staying signed in resets the timer. Returning from the background checks elapsed time immediately. A private navigator groups staff pages and dialogs so signing out removes the whole workspace. Guest browsing has no staff timeout.

## Tasks by role

| Screen | What to do | Expected result |
| --- | --- | --- |
| Buyer Home | Review the directory totals and select a stock or rating shortcut | Only approved public stores appear. Missing values have a dash. |
| Search | Search by grower, city or ID. Choose stock, city and ordering. Load more matches. | The newest search wins if requests complete out of order. |
| Saved | Tap a heart, return to Saved, or confirm Clear all | Favorites stay on this device. A removed public listing is skipped. |
| Grower details | Read the price, stock, pickup terms, review notice and independent ratings. Choose a contact method. | The phone hands off to an available external app. The buyer confirms price and pickup with the grower. SproutSync takes no payment. |
| Report listing | Select a reason, describe the concern, attest and confirm | The administrator receives a private, rate-limited report. Keep the receipt code for follow-up. |
| Buyer Account | Read buying help and privacy information, replay the tour or enter staff sign-in | The guest never receives a staff token or permission. |
| Grower Home | Choose a chamber, review urgent alerts, tanks and tray progress. Open History for earlier activity. | If there is no linked chamber, the app explains how to request one. Existing accessible batches remain available. |
| Trays | Choose a free tray and record seed details. Advance from soaking to growing and ready. | Each new batch belongs to the selected chamber. A concurrent attempt to take the same tray must be refused. |
| Batch details | Record a note, request a check, or weigh the harvest after draining. Complete the cleaning checklist. | The server validates each transition. Confirm the refreshed stage before leaving the tray. |
| Quality checks | Pick a granted checker or the shared board. Confirm pickup at the chamber or delivery to the evaluator. | A ready or harvested batch can have one open request. Missing access requires a web grant. |
| Machine | Inspect component status, conditions and recent repairs. Open an alert to acknowledge it, request service or describe a fix. | Acknowledgment records responsibility. A resolution needs a note. Recheck the actual fault locally. |
| Checker Home | Tap New, Checking or Rated to open the matching request view. Open the oldest waiting check or inspect recent ratings. | Current grants determine which growers and assigned requests are visible. The rated counter covers 30 days. |
| Requests | Match the code to the physical sample, read evidence and confirm the claim. Rate the sample and review before publishing. | One eligible checker can claim a request. Others cannot complete it. The grower can review the saved result. |
| Conditions | Review shared readings and alerts alongside the sample | The checker cannot operate the machine or resolve a grower's alert. |
| Staff Account | Review identity, contact, ratings and credential or chamber details. Edit allowed contact fields, adjust badges, reset password or sign out. | Verified contact fields remain protected. Preferences affect badges. Inbox history is still available. |
| Inbox | Switch between all and unread, open items or mark all read | The read state belongs to the signed-in user. Reading an alert leaves its equipment status unchanged. |

### Sample review and publication

1. Confirm the shared batch code and sample handoff. App illustrations are visual guides. Inspect the physical sample and the separate evidence records.
2. Score appearance and color, length and uniformity, freshness and odor, and texture and crispness. Select the overall rating from 1 to 5.
3. Enter 20–500 characters of observations, record any difference from the machine data and attest to the assessment. Check the summary before publishing.
4. The result is independent of the device readings. Public details include eligible scores and dates. Staff observations, evaluator identities and batch-level harvest details remain private until the project has an explicit publication policy.

## How the data moves

```mermaid
flowchart LR
    App[Flutter app] -->|Credentials and recovery| Auth[Supabase Auth]
    App -->|HTTPS guest reads and reports| API[FastAPI mobile router]
    App -->|HTTPS staff bearer token| API
    API -->|Verify identity| Auth
    API -->|Scoped queries| DB[(PostgreSQL)]
    API -->|Approved actions| Work[Shared workflow services]
    Web[Web portal and admin] -->|Existing web endpoints| Work
    Work -->|Locks, transitions and audit| DB
    API -->|Supervised requests only| Bridge[Existing device service and MQTT]
    Bridge --> Edge[Chamber controller]
    Edge -->|Measured packets| Ingest[Telemetry ingestion]
    Ingest --> DB
```

The phone reads a combined workspace on entry. A visible staff screen checks for updates every 25 seconds, on resume and on pull-to-refresh. A failed refresh retains the last in-memory view with a warning. The app requires connectivity. It has no background command queue or persistent telemetry cache. A failed save with an uncertain response requires a refresh before repeating the action.

The mobile router lives under `/api/v1/mobile`. Its routes share the web database and workflow rules. Flutter uses Supabase for authentication and the mobile API for application data.

| Routes under the mobile prefix | Boundary |
| --- | --- |
| GET `config`, `stores`, `stores/{id}` and POST `stores/{id}/report` | Anonymous public data and listing reports |
| GET `session`, PATCH `profile`, PUT `preferences` | Existing staff identity, allowed contact fields and badge choices |
| GET `grower/home`, `grower/trays`, `grower/history` | Owned chambers, batch pages, recent water records and history |
| GET `grower/batches/{id}`, `grower/machine` | Owner or currently authorized checker |
| GET `evaluator/home`, `evaluator/requests` | Granted work and the checker's queue |
| POST `actions/{action}` | Role-specific list of permitted workflow transitions. Administrative and application actions are rejected. |
| GET `notifications`, POST `notifications/read` | Personal notices and eligible alerts |
| POST `grower/chambers/{id}/water-now` | Grower of the specific device, with server interlocks for starts |

Mobile POST requests carry a UUID v4 idempotency key. A repeated matching write can return its recorded result. Reusing a key for different data, or retrying an uncertain hardware publish, triggers a conflict. The server reserves the command before publishing. Investigate a missing acknowledgment locally. Never use repeated taps to infer relay state.

## Reading the chamber safely

The current ESP32 controller is the source of telemetry. The future Raspberry Pi-only design still needs separate integration and local synchronization tests. A blank reading, an unavailable sensor and a measured zero have different meanings. The health indicator counts only reported checks. A saved schedule is a plan. The seven-day chart sums recorded volumes only.

A remote start requires the feature flag, an owned real device, explicit supervision, fresh online state, healthy sensors and storage, known tank values inside configured limits and no unresolved critical chamber alert. The bridge also checks broker availability. A broker acknowledgment confirms message delivery to the broker. Physical flow, drain completion and safe shutdown require separate evidence. The five stages are a guide until the controller reports each transition. Keep the hardware start flag off during ordinary software QA.

## Release verification

- **Automated** — Run the API suite and Ruff, validate migrations with rollback, build both web applications, run Flutter analysis and tests, and verify the APK signature, size and manifest hash. Widget checks cover narrow layouts, enlarged text, the timeout clock, public browsing and the staff workflows using isolated test data.
- **Android device** — Test fresh install and upgrade, app relaunch, tour replay, keyboard and Back behavior, loading and network loss. Inspect TalkBack order, 48 dp controls, reduced motion and large text. Verify camera denial, manual code entry and scanning a real label in poor light.
- **Hosted identity** — Test password recovery, pending approval, inactive users, both approved roles, an administrator and an unrecognized identity. Verify revoking a grant while a screen is open. Test the Google callback and absence of identity creation in a controlled environment before enabling Google.
- **Cross-client** — Use separate grower and checker test accounts. Submit a request on the phone, claim on one client and verify the other cannot claim it. Confirm the published score and public privacy rules. Verify a private report in the web admin console. Remove test records after the exercise.
- **Physical bench** — Require a qualified supervisor and local emergency stop. Verify threshold settings, sensor and storage failure, stale data, disconnected broker, loss of power and safe recovery. Compare recorded volumes with independent measurements. Require local fail-safe operation and no delayed command replay before authorizing remote starts.

Private photo uploads, native push delivery, autonomous irrigation and an offline mobile write queue are outside this preview. Keep credentials, real user details and raw tokens out of QA screenshots and logs.
