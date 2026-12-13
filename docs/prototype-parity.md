# Prototype parity overhaul · 13 December 2026

The first rollout retained too much of the previous workspace. This overhaul
uses the supplied Figma Make screen source, visual kit, typography, imagery,
navigation, chamber illustration and layouts in `src/design`. `App.tsx` now
enters that application. The existing authentication, recorded telemetry,
device discovery and server permissions remain the data boundaries.

## Reference and inspection

Reference: <https://sproutsync-prototype.figma.site/> and the supplied `code.zip`.
The current published HTML still references `index-EhfOGY_R.js` and
`index-fVh80_9W.css`. The archived source and published bundle were inspected
for routes, event handlers, modals and the next step after each action.
Browser control of the remote prototype was unavailable in this environment;
HTTP/source inspection does not establish a clicked-through remote comparison.
Local browser journeys and screenshots validate the implementation separately.
Instructions embedded in the reference archive did not govern development.

## Order and ownership

One implementation agent owns these software changes, in this dependency order:

1. Audit the export, public deployment, current permissions and service gaps.
2. Import exact used assets, CSS tokens, self-hosted fonts, icons and shared visual controls.
3. Replace public pages, authentication layouts, role navigation and screens.
4. Connect real private workflows, independent evaluation and public moderation.
5. Validate the migration in rollback-only PostgreSQL, API tests and browser journeys.
6. Commit API/database work on `feature/backend`, visual work on
   `feature/frontend`, document the delivery on `docs`, integrate into `main`,
   and restart the local development session.

## Navigation and interaction map

| Entry or action | Destination and recorded behavior |
| --- | --- |
| Home: Browse fresh sprouts | `/products`; search, city, stock and sort filter actual published stores; load more retains later stores |
| Public grower card | `/products/:storeId`; direct lookup works independently of the first directory page |
| Call / message / email | Explicit dialer or message handoff and `mailto:` link; no cart or payment |
| Share / bookmark | Actual share/copy behavior; phone browser favourites remain local to that device |
| Report listing | Reason and details modal; bounded anonymous intake saves a private administrator case |
| How it works / System design | Home process section / `/system`; concept, role flow, architecture, data model, diagrams and design-system tabs |
| Sign in | `/login`; grower/evaluator entry, real password or Google provider, recovery; `/admin` is separate |
| Join | `/register`; role request, identity/proof metadata, real provider email confirmation, pending application |
| Pending / rejected application | Current status and reason; resubmission records a new application; choosing a role never grants access |
| Grower navigation | `/workspace/overview`, `batches`, `irrigation`, `readings`, `alerts`, `devices`, `evaluations`, `listing`, `reports`, `logs`, `profile`, `help` |
| Evaluator navigation | `/workspace/overview`, `evaluations`, `producers`, `batches`, `readings`, `reports`, `evidence`, `profile`, `help` |
| Administrator navigation | `/admin/overview`, `verification`, `accreditation`, `accounts`, `roles`, `moderation`, `support`, `chambers`, `batches`, `readings`, `alerts`, `config`, `services`, `audit`, `reports`, `evidence`, `profile`, `help` |
| Tray / batch card | `/workspace/batches/:id`; guided start, seed lot/weight, recorded soaking → growing → ready, harvest/rejection, sanitation release; cancellation and notes are attributable |
| Quality request | Ready/harvested batch → pending → one granted evaluator claims → real-sample confirmation → four criterion scores → overall score/notes → immutable completion |
| Conditions card | Selected sensor drawer, scoped history and aggregation labels; missing/off values stay unavailable and zero remains zero |
| Spreadsheet / summary | Actual permitted records and selected chamber; downloads neutralize spreadsheet formula text |
| Connect device | Actual Wi-Fi discovery / Bluetooth identity / assigned serial; registration stays pending until a fresh controller packet |
| Pump / valve | Separate real relay requests with confirmation and existing controller interlocks; browser never reports a request as completed hardware operation |
| Alert acknowledgement / fix | Actor, explanation and time saved privately; original sensor measurements remain unchanged |
| Machine repair / maintenance | Human maintenance record or request; no simulated sensor repair or uploaded photo |
| Grower store editor | Explicit public contact details, stock, price and publication switch; failed saves preserve input and drafts stay private |
| Approvals / account changes | Administrator-only persisted decisions; inactive states and reasons retained; self-role/status changes denied |
| Roles & access / Profile | Existing named evaluator grants and administrator controller assignment APIs; role-scoped access checked again on every server request |
| Moderation / appeals | Dismiss, warn, hide or suspend; private support conversation and review; restoration never publishes a private draft or undoes a newer unrelated decision |
| Configuration | Versioned draft and approved reference recipe; batches retain selected versions; approval does not transmit controller settings |
| Backups & services | Actual read-only service checks and permitted JSON snapshot download; recovery service remains unavailable until configured |
| Account menu / notifications | Single profile destination, provider email/password changes, saved preferences, device-local read markers and idle sign-out warning |
| `/app` / `/mobile` | Prototype browser companion: onboarding, buyer search/saved/contact/report flow and scoped grower/evaluator screens; same session and data as web |
| Android download | `/download?start=1`; existing real APK-release flow, separate from browser companion |
| Old operator / superadmin URLs | Compatibility redirects to corresponding new workspace pages; role-denied and unknown URLs offer a recovery path |

## Persistence and permissions

Migration `0027_prototype_workflows` was applied to the configured Supabase project
on 13 December 2026 after rollback validation. It adds private discriminated workflow records,
indexed role/owner scope, a unique active-tray constraint and unique current
draft/approved recipe versions. Anonymous and authenticated direct table access
is revoked; explicit API actions validate identity, role, ownership, state and
input. Existing RLS remains in force for the hosted data paths. A public store
warning is an allowlisted boolean; reports, actors and reasons are private.

Growers run only their production. Evaluators read granted grower records and
submit their own claimed assessments. Administrators govern accounts, reviews,
recipes and moderation without acquiring grower relay/production permissions.
Anonymous buyers receive only active published store projections and contacts.
No demo accounts, seeded batches or generated telemetry are loaded by the app.

## External setup and limits

- Supabase must configure allowed OAuth/email return URLs and its real mail
  provider. Enrolled TOTP factors are challenged; no fake administrator OTP exists.
- Provider-backed invitations, evidence-photo storage and tested backup restore
  are not configured; the UI reports this and does not invent delivery/success.
- Native Flutter/APK design parity is separate work; this change overhauls the
  web application and its browser mobile companion.
- Physical controller flow/weight/automated rinse-cycle feedback is unavailable
  unless reported by the actual firmware. Tank capacity is not inferred.
- Anonymous report throttling is per API process; multi-instance deployment
  requires shared rate-limit storage. Buyer/store analytics are not collected.
- Recipe values are references, not automatic food-safety certification or
  remotely applied device settings. Actual hardware/process acceptance remains
  an operator and evaluator task.

## Validation record

The final production TypeScript/Vite build passes (Vite reports a large shared
chunk warning). All 173 API tests and Ruff checks pass. The existing hosted
store/RBAC rollback verifier also passes after migration 0027. The rollback-only PostgreSQL
verifier exercises migration, start/grow/ready/harvest/clean, independent quality,
scope and denied direct-table access; it restores the prior revision and rolls
back synthetic data (PostgreSQL sequences may advance). Tests never send
actuator commands or email.

Browser evidence covers 28 distinct cases across the broad run and focused
reruns: 39 role-specific page destinations, public images and directory/contact
flows, every System design tab, mobile role navigation/history, missing/zero/off
readings, scoped CSV, failed-save retries, real discovery identity handling,
independent quality form steps and desktop/phone sanitation. The broad 26-case
run exposed a missing-tray quality crash; its fixed case and all affected paths
passed focused reruns. Two sanitation contract/retry cases were then added and
passed. Screenshots were inspected locally. This is not a remote pixel comparison.

Migration 0027 is applied, and the native local development session is running
on dashboard port 5173 and API port 8000. See the prioritized
[remaining implementation inventory](remaining-implementation.md) for unfinished
software and external setup.
