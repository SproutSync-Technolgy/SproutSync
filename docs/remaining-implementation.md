# Release work remaining

See [the field release guide](field-release.md) for the current account,
workflow, native app and USB test setup. This list supplements the earlier
design audit. It distinguishes deployed schema changes, tested client behavior,
provider setup, hardware acceptance and delivery work.

Develop each item from current `main` on the corresponding existing domain
branch (or a focused child branch), validate it, then integrate through `main`.
Developers own software changes. The project owner supplies provider settings and
policy decisions. Hardware operators verify the physical equipment.

| Priority / ID | Remaining work | Branch / responsibility | Completion evidence |
| --- | --- | --- | --- |
| P0 · AUTH-01 | Verify Google OAuth, allowed localhost/production redirects, signup confirmation, recovery and email-change delivery in the actual Supabase project | `feature/backend` + `feature/frontend`; owner/provider setup | Real provider journeys succeed without duplicate accounts or inferred access; session recovery works on web and phone |
| P0 · AUTH-02 | Decide required enrollment for administrators and verify lost-factor recovery with the provider | Security and project owner | TOTP enrollment, challenges and enrolled-session checks now exist. Verify a real account, recovery and session revocation before requiring enrollment fleet-wide |
| P0 · ACC-01 | Provide provider-backed invitations if needed | Backend and provider | Administrators can copy a registration link. It grants no privileges. Delivery status, expiry and revocation require an invitation service |
| P0 · RBAC-01 | Finish physical device offboarding and reassignment policy | Backend and hardware | Revocation and regrant for evaluators are implemented. Verify controller credential rotation, retention and safe physical handover with the equipment owner |
| P1 · NOTIFY-01 | Validate simultaneous real-device delivery and long inbox history | Backend and clients | Workflow events, read receipts, foreground refresh and browser alert receipts are implemented. Test older receipts, OS push, background delivery and device preference behavior |
| P0 · MEDIA-01 | Configure and implement evidence-photo uploads and protected downloads for quality, maintenance and real test evidence | `feature/backend` + `feature/frontend`; storage setup | Type/size validation, real upload receipt, authorized signed access, deletion/retention and rejection paths; no sample image counts as evidence |
| P0 · IOT-01 | Register actual component inventory, sensor identity/calibration, firmware/gateway metadata and tank capacity | `feature/iot` + `feature/backend` + `feature/frontend`; hardware | Cards come from recorded inventory; measured units/ranges and calibration evidence match the installed chamber; missing values remain unavailable |
| P0 · IOT-02 | Implement firmware-supported automated rinse sequencing, acknowledgement, timeout/interlock handling and delivered-water/weight feedback | `feature/iot` + `feature/backend`; hardware | Real bench tests verify safe start/stop, pump/valve sequencing, reconnect without command replay and measured per-tray accounting; current UI supports separate relays only |
| P0 · IOT-03 | Add an explicitly authorized recipe-to-controller configuration protocol if remote recipe activation is required | `feature/iot` + `feature/backend` + `feature/frontend` | Approved recipes are currently persisted references; transmitted versions, controller acknowledgement, rejection and rollback are independently verified before showing an applied state |
| P0 · MOBILE-01 | Complete the real-phone comparison, remaining staff features and accessibility acceptance | Frontend and native | First-visit introduction, direct sign-in, guest browsing, staff tabs, scanning, approvals, production and assessment paths are implemented. Verify real accounts and camera on hardware. Store management, full support conversations, account governance, detailed charts and exports remain web-first |
| P0 · MOBILE-02 | Validate Android upgrades, push registration, remote API origin and release signing | Frontend, backend and release owner | The standard package uses the hosted HTTPS API. A separate local USB build is optional. Test phone recovery after network loss, a production-signed artifact, iOS entitlements and device delivery |
| P1 · MAIL-01 | Configure and implement optional operational email/digest delivery with preferences, retries and delivery evidence | `feature/backend`; provider setup | Signup/recovery mail is separate; no workflow/digest email is claimed sent without provider acceptance and failure handling |
| P1 · OPS-01 | Implement scheduled server/database backups and a protected, tested restore workflow | `feature/backend`; operations | Current JSON workspace export is not a database backup; a restore drill demonstrates recovery to the approved target and retains audit evidence |
| P1 · ABUSE-01 | Verify production proxy behavior and abuse protection | Operations | PostgreSQL shares the rolling five-attempt window across instances. Test trusted forwarding and burst limits at the production boundary |
| P1 · DATA-01 | Verify high-volume exports, client memory and long histories | Backend and frontend | The workflow endpoint uses a stable cursor. Both clients load older pages. Benchmark large histories and implement streaming exports before relying on unrestricted totals |
| P1 · MOD-01 | Implement and verify timed hiding if a seven-day moderation option is required | `feature/backend` + `feature/frontend`; owner policy | Current hiding lasts until administrator review/reinstatement; any timed release must not override a newer suspension, inactive account or private publication choice |
| P1 · ANALYTICS-01 | Implement buyer and store traffic summaries using actual, privacy-reviewed aggregate events | `feature/backend` + `feature/frontend`; owner policy | Analytics currently show unavailable and visits are not collected; future counts, periods and consent/retention behavior are defined and verifiable |
| P1 · PROFILE-01 | Complete approved accreditation/proof/profile metadata presentation and subsequent correction/review lifecycle | `feature/backend` + `feature/frontend` | Application proof and decisions are saved; profile views should expose only the appropriate approved metadata and retain correction history |
| P1 · QA-01 | Complete role acceptance and field validation with the project owner | QA and hardware | Validate real accounts and physical devices, keyboard and touch use, calibration and measurements. Review visual differences on representative handsets |
| P2 · PERF-01 | Optimize image delivery and measure initial page load on phones | `feature/frontend` | The web build now splits charts, account forms and workspace screens. Benchmark slower connections and preserve layout, typography and image quality. |
| P2 · RELEASE-01 | Finish production deployment configuration, monitoring, CI release gates and operational recovery documentation | `feature/backend`, `feature/frontend`, `docs`; operations | The current local server and Git branches are updated; production rollout needs configured secrets/providers, health monitoring, role UAT and recovery evidence |

Food-safety certification and actual physical test results cannot be supplied by
interface simulation. No checkout/payment system is required by this product;
buyers arrange pickup and payment directly with growers.
