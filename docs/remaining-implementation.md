# Remaining implementation after the prototype overhaul

This is the remaining-work inventory from the 13 December 2026 source, service
and interaction audit. The web and browser mobile layouts, scoped workflow API,
store directory and migration 0027 are implemented. This list distinguishes
external setup from software still needed; it does not mark them completed.
See [the delivered route/action map](prototype-parity.md).

Develop each item from current `main` on the corresponding existing domain
branch (or a focused child branch), validate it, then integrate through `main`.
The implementation agent owns software; the project owner supplies provider
configuration and policy decisions; hardware operators own physical acceptance.

| Priority / ID | Remaining work | Branch / responsibility | Completion evidence |
| --- | --- | --- | --- |
| P0 · AUTH-01 | Verify Google OAuth, allowed localhost/production redirects, signup confirmation, recovery and email-change delivery in the actual Supabase project | `feature/backend` + `feature/frontend`; owner/provider setup | Real provider journeys succeed without duplicate accounts or inferred access; session recovery works on web and phone |
| P0 · AUTH-02 | Complete administrator MFA enrollment, recovery and required assurance policy at protected server/data boundaries | `feature/backend` + `feature/frontend`; security | Enrolled TOTP challenge already works; required-admin policy and lost-factor recovery have real integration tests |
| P0 · ACC-01 | Implement provider-backed staff invitations, acceptance, expiry/revocation and delivery status | `feature/backend` + `feature/frontend` | The current invite modal reports that its service is unavailable; future acceptance issues an authenticated account with reviewed role/grants and audit evidence |
| P0 · RBAC-01 | Complete evaluator-grant revocation, replacement and account/device offboarding controls | `feature/backend` + `feature/frontend` | Named grants already work; removing access immediately denies new reads/submissions, preserves old assessment history and leaves equipment in its authorized state |
| P0 · NOTIFY-01 | Emit application, quality, support and moderation notifications; refresh workflow state across sessions; persist read state across devices | `feature/backend` + `feature/frontend` | Current bell uses recorded alerts and device-local read markers; new workflow events reach only intended recipients and update without a manual page refresh |
| P0 · MEDIA-01 | Configure and implement evidence-photo uploads and protected downloads for quality, maintenance and real test evidence | `feature/backend` + `feature/frontend`; storage setup | Type/size validation, real upload receipt, authorized signed access, deletion/retention and rejection paths; no sample image counts as evidence |
| P0 · IOT-01 | Register actual component inventory, sensor identity/calibration, firmware/gateway metadata and tank capacity | `feature/iot` + `feature/backend` + `feature/frontend`; hardware | Cards come from recorded inventory; measured units/ranges and calibration evidence match the installed chamber; missing values remain unavailable |
| P0 · IOT-02 | Implement firmware-supported automated rinse sequencing, acknowledgement, timeout/interlock handling and delivered-water/weight feedback | `feature/iot` + `feature/backend`; hardware | Real bench tests verify safe start/stop, pump/valve sequencing, reconnect without command replay and measured per-tray accounting; current UI supports separate relays only |
| P0 · IOT-03 | Add an explicitly authorized recipe-to-controller configuration protocol if remote recipe activation is required | `feature/iot` + `feature/backend` + `feature/frontend` | Approved recipes are currently persisted references; transmitted versions, controller acknowledgement, rejection and rollback are independently verified before showing an applied state |
| P0 · MOBILE-01 | Port the prototype layouts and flows into the native Flutter app, including all role guards, deep links and shared API contracts | `feature/frontend`; native mobile | Current overhaul covers the web and `/app` browser companion; Android build and real-device journeys match the prototype separately |
| P0 · MOBILE-02 | Finish native secure session storage/recovery, network-loss behavior, push registration and release validation | `feature/frontend` + `feature/backend`; mobile/release | Signed APK, upgrade/install tests, permission behavior, reconnect correctness and role-specific push delivery; existing APK download is retained |
| P1 · MAIL-01 | Configure and implement optional operational email/digest delivery with preferences, retries and delivery evidence | `feature/backend`; provider setup | Signup/recovery mail is separate; no workflow/digest email is claimed sent without provider acceptance and failure handling |
| P1 · OPS-01 | Implement scheduled server/database backups and a protected, tested restore workflow | `feature/backend`; operations | Current JSON workspace export is not a database backup; a restore drill demonstrates recovery to the approved target and retains audit evidence |
| P1 · ABUSE-01 | Replace per-process anonymous-report throttling with shared production rate-limit storage when running multiple API instances | `feature/backend`; operations | Limits hold across replicas, rejected requests remain bounded, and legitimate reporters can recover |
| P1 · DATA-01 | Add paginated workflow history and complete large-range exports/search beyond loaded-record limits | `feature/backend` + `feature/frontend` | The workflow state currently returns at most 500 recent records; old applications/recipes/assessments remain reachable without crowding each other out or implying complete totals |
| P1 · MOD-01 | Implement and verify timed hiding if the prototype's seven-day moderation option is required | `feature/backend` + `feature/frontend`; owner policy | Current hiding lasts until administrator review/reinstatement; any timed release must not override a newer suspension, inactive account or private publication choice |
| P1 · ANALYTICS-01 | Implement the prototype's buyer/store traffic summaries using actual, privacy-reviewed aggregate events | `feature/backend` + `feature/frontend`; owner policy | Analytics currently show unavailable and visits are not collected; future counts, periods and consent/retention behavior are defined and verifiable |
| P1 · PROFILE-01 | Complete approved accreditation/proof/profile metadata presentation and subsequent correction/review lifecycle | `feature/backend` + `feature/frontend` | Application proof and decisions are saved; profile views should expose only the appropriate approved metadata and retain correction history |
| P1 · QA-01 | Perform owner-led screen comparison, role UAT and hardware/process acceptance against the published prototype | `docs` + relevant feature branch; owner/QA/hardware | Local browser routes and interactions are tested; remote interactive visual comparison was unavailable here. Validate real accounts, real devices, keyboard/touch use and actual evidence |
| P2 · PERF-01 | Reduce the large shared JavaScript chunk and optimize image delivery without changing the supplied design | `feature/frontend` | Production build currently passes with a chunk-size warning; measure phone load/interaction performance and preserve layout/asset fidelity |
| P2 · RELEASE-01 | Finish production deployment configuration, monitoring, CI release gates and operational recovery documentation | `feature/backend`, `feature/frontend`, `docs`; operations | The current local server and Git branches are updated; production rollout needs configured secrets/providers, health monitoring, role UAT and recovery evidence |

Food-safety certification and actual physical test results cannot be supplied by
interface simulation. No checkout/payment system is required by this prototype;
buyers arrange pickup and payment directly with growers.
