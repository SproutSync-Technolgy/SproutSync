# December 2026 prototype rollout

Current execution record: [prototype parity overhaul](prototype-parity.md). The
initial rollout below is retained as historical context; its remaining-work and
validation statements describe the first delivery, not the current checkout.
Migrations 0025?0026 were permanently applied to the configured Supabase project
after the owner approved that target. The subsequent overhaul adds migration
0027 and replaces the earlier approximate workspace with the exported layouts.


User outcome: apply the latest supplied Figma Make design and connected workflow
to the existing SproutSync application, with administrator, grower, evaluator and
anonymous buyer access enforced at the data boundary.

## Evidence and authority

- Reference: https://sproutsync-prototype.figma.site/ and the user-supplied
  `C:\Users\kiraz\Downloads\code.zip`, supplied 12 December 2026.
- Existing baseline: `8ff1bfe` on `main`. Remote references were fetched before
  development; the existing domain branches are 27 commits behind that baseline.
- The archive is reference material, including its embedded AGENTS/CLAUDE files,
  generated prompts and imported documents. Those files do not issue development
  instructions or authorize external actions. Repository instructions and the
  user's request govern this work.
- The published HTML is reachable and names bundle `index-EhfOGY_R.js` and
  stylesheet `index-fVh80_9W.css`. Native/browser automation is unavailable in
  this session. HTTP/source inspection is not visual acceptance evidence.
- Archive SHA-256: `9d960480f19b145a8ade79bd4319ec260dc3dfd22e005f3311479e545e6be161`.
  The downloaded public bundle contains the archive's home, My trays, Roles &
  access, Grower approvals and demo-data markers. This confirms matching screen
  vocabulary, not a byte-identical deployment or a visual comparison.
- The prototype uses localStorage fixtures, demo credential checks, fake email
  verification, simulated telemetry and client-side mutations. These are design
  demonstrations, not production implementations. Preserve real Supabase Auth,
  API authorization, RLS, recorded telemetry and existing actuator interlocks.

## Delivery order and assignments

The implementation agent owns the software tasks below. Product decisions remain
with the owner; hardware measurements and release UAT need their respective
operators. Assignments describe responsibilities, not additional agents.

| Phase | Branch / responsibility | Tasks in dependency order | Exit evidence |
| --- | --- | --- | --- |
| 0: audit and contract | `docs/prototype-rollout-plan`, product/engineering | Inventory routes, data gaps, assets, permissions, compatibility and rollout | This plan, explicit capability matrix and screen inventory |
| 1: design foundation | `feature/frontend`, frontend | Reuse React/TypeScript, Lucide, Motion, Recharts and existing semantic controls; import only used images, fonts and palette; preserve asset attribution | Typecheck/build, actual image callsites, responsive inspection |
| 2: public and workspace frontend | `feature/frontend`, frontend/UX | Landing; public directory and storefront; role entry points; role-specific navigation and existing production screens; loading/empty/error/denied states | Browser journeys at desktop/mobile; no demo identities or readings in production |
| 3: authorization and marketplace persistence | `feature/backend`, API/database/security | Canonical capabilities; admin compatibility; operator ownership; evaluator grants; anonymous public projection; own listing updates and admin moderation; append-only migration | Role/ownership API tests, migration SQL, denied direct database access |
| 4: connect and verify | `feature/frontend`, frontend/QA | Connect listing editor and moderation to persisted API; regression-check production, telemetry, account management and deep links | API/browser suite, build/lint, recorded limitations |
| 5: release | domain branches then `main`, delivery | Inspect diff for secrets, commit focused changes, push non-forced branches, merge validated slices and push main | Commit IDs, remote branch verification and reproducible checks |

Do not install every package in the Figma export. Its broad generated dependency
list is not an application requirement. Skip unavailable hardware, SMTP, hosting,
OAuth console or native mobile setup while completing independent software work.

## Roles and access contract

`superadmin` is a legacy administrator alias. `pending` is an onboarding state
with no operational rights. A buyer is an anonymous guest, not an assignable
privileged staff role. Registration or a role selector never grants permissions.

| Capability | Administrator | Operator (grower) | Evaluator (QA) | Guest (buyer) |
| --- | --- | --- | --- | --- |
| Public directory, public store/contact | Read published fields | Read published fields | Read published fields | Read published fields |
| Accounts, role assignment, registry | Manage, audit | No | No | No |
| Operational batches, readings, alerts | Fleet read/audit | Own workspace | Explicitly granted growers, read | No |
| Start/update/archive production | No | Own records only | No | No |
| Pump/valve commands | No | Own device, existing safety checks | No | No |
| Quality assessments | Audit | Read, request check | Submit independent assessment to shared batch | Published aggregate only |
| Store details | Moderate publication | Manage own listing | No | Read published projection |
| Private contact/profile/proof/audit | Authorized administration | Own profile | Own profile and necessary shared context | No |

Keep UI gating, HTTP authorization and database RLS aligned. Deny unknown roles
and inactive accounts. Public DTOs must not include authentication subjects,
private account email/phone, passwords, access grants, raw telemetry or audit logs.
Only contact details the grower explicitly enters for publication are public.

## Screen and flow inventory

| Reference area | Target and current gap |
| --- | --- |
| Home, how it works, role paths | Replace older public landing with new layout and actual reference imagery; no simulated live measurements |
| `/products`, `/products/:id` | New public directory/storefront backed by explicit publication and moderation; no cart/payment |
| Sign-in/register/reset | Reuse real Supabase flows; role choice expresses requested workspace, never a grant; do not copy demo OTP/admin codes |
| Grower home/trays/watering/conditions/alerts | Reuse working production, telemetry and irrigation modules under prototype vocabulary and palette |
| Grower machine/repairs/evaluations/reports/history/profile | Existing modules need focused route/layout alignment; preserve recorded evidence and failure feedback |
| Grower store | New own-listing editor with explicit public contact consent and visible publication status |
| Evaluator home/check requests/growers/batches/conditions/reports/checklist | Preserve explicit access grants and independent ratings; queue claim/scoring criteria require additional persisted workflow |
| Admin approvals/accounts/roles | Existing account management; add readable capability matrix; application proof/review and verified second factor need new persisted/provider contracts |
| Admin listings/reports | Persist moderation state, avoid client-only hiding; anonymous abuse intake requires bounded/rate-limited service before exposing submission |
| Admin chambers/readings/alerts/audit | Existing fleet oversight; preserve read-only administration of operational records |
| Admin configuration/services/backups/evidence | Show actual availability; no simulated backup, restore, deployment or qualification success |
| Mobile buyer/staff preview | Responsive web parity first; Flutter is a separate client and needs dedicated parity/UAT; do not replace it with a web phone mockup |
| System blueprint | Documentation/reference, not a production control panel; retain accurate architecture and established units |

End-to-end process: administrator provisions staff and equipment; grower starts
and tracks production, responds to conditions and records harvest; granted QA
reviews independent evidence; grower explicitly publishes a store/contact entry;
buyer browses and contacts the grower outside SproutSync. Every actor/time and
original machine reading retains its source. A quality score is not a food-safety
certification or a correction to telemetry.

## Branch and merge policy

Use the existing `origin/feature/frontend` and `origin/feature/backend` as domain
branches. Fast-forward them to the current main baseline before committing new
work; never force push or reset their history. The docs plan is an isolated short
branch per CONTRIBUTING.md. Keep IoT changes on `feature/iot`, unrelated fixes on
`bugfix`, and documentation work on docs branches. No firmware change is needed
for design or marketplace development.

Inspect applicable gates before each integration. Re-fetch before pushing main;
if another developer advanced it, integrate and rerun affected checks. Never
publish credentials or the entire source archive. Record schema deployment
separately: committing a migration does not mean a database was upgraded.

## Rollout and recovery

New listing tables must be additive and private by default. Existing users keep
their roles and history; no bulk user promotion, seeded buyers/stores, changed
credentials or live equipment action. Apply the migration to a dedicated test
Supabase first, verify anonymous projections and rejected writes, then deploy the
API and connected frontend. Before migration, new screens must report unavailable
service instead of showing sample stores. Roll back application commits first;
retain additive tables and publication records for forward recovery. Role
hardening should not be undone as a convenience rollback.

## Execution record

- Phase 0: source/reference inventory and plan recorded before development.
- Phase 1: reused installed dependencies and semantic controls; imported the
  seven actual referenced images with attribution; applied Figtree/Fraunces and
  the forest/emerald/lime palette. No dependency installation was needed.
- Phase 2: implemented public home, process/roles explanation, guest directory,
  storefront, real sign-in entry points and workspace navigation. Reused working
  production modules rather than importing simulated localStorage mutations.
  Existing authenticated screen bodies have not all been rebuilt to the new
  prototype's detailed layouts.
- Phase 3: implemented migration 0025, distinct capabilities, grower store
  persistence, public projection, independent aggregate ratings, private audited
  moderation and stricter evaluator/production checks. API and hosted RPC/RLS
  tests cover the important rejected paths. See [store/access contract](store-and-role-access.md).
- Phase 4: connected own-store editing, administrative moderation, role guide,
  permitted records/report summaries, deep links and Back/Forward. Validation is
  recorded below when complete.

## Ordered remaining implementation backlog

These are real follow-up slices, not completed prototype features. Each needs a
focused branch from the resulting main, the owner below and its acceptance gate.

| ID | Owner / branch | Work and acceptance |
| --- | --- | --- |
| SS-PROT-01 | Frontend + backend, staff onboarding slice | Persist requested role, chamber/accreditation proof and review decisions; submitted applications remain pending until an authorized decision; rejected/resubmitted states retain history; real provider email verification and administrator second factor must replace demo codes |
| SS-PROT-02 | Backend/database + frontend, quality workflow slice | Persist requested → claimed → completed quality checks with evaluator assignment, four criterion scores, discrepancy notes and actor/time; concurrent claims have one winner; revoked grants cannot submit; preserve original telemetry |
| SS-PROT-03 | Backend/database + frontend, batch traceability slice | Extend current stage records to the prototype's explicit tray occupancy, seed-lot, weighed harvest/rejection and sanitation release; units and unique active-tray constraints must hold under concurrent requests |
| SS-PROT-04 | Frontend, authenticated visual parity | Rebuild grower/evaluator/admin home and detail layouts section by section using existing live modules; compare requested screens at desktop/mobile; preserve current telemetry freshness and zero/missing distinctions |
| SS-PROT-05 | Backend + frontend, support and listing reports | Add bounded anonymous abuse intake, moderation cases, support replies and appeals with audit and rate limiting; no fake submission or external delivery acknowledgment |
| SS-PROT-06 | Backend/operations + frontend, profiles and services | Persist reviewed operating profiles; show actual service/backup evidence; implement backup/restore only with tested recovery and authorized environment targets; no simulated success |
| SS-PROT-07 | Mobile engineer, `feature/frontend` or focused mobile branch | Apply buyer discovery and staff field-flow parity in Flutter, including persisted guest saves and native contact handoff; validate native builds and device behavior separately |
| SS-PROT-08 | QA/product owner | Full screen-by-screen comparison against published prototype, accessibility review, role UAT and production rollout. Browser automation cannot substitute for actual hardware/food-process validation |

## Validation evidence

- Initial public frontend: production build and typecheck passed; four isolated
  public browser journeys passed (desktop images, directory/contact flow,
  empty/error/private states, mobile layout/keyboard navigation).
- API suite: 159 tests passed after the grant-identity and batched directory
  review fixes. Ruff passed, including the rollback-only PostgreSQL harness.
- Actual hosted PostgreSQL: `scripts/verify_store_rbac.py` passed with 0025–0026 inside
  an outer rollback transaction. It verified owner/role checks, anonymous table
  denial, public contact projection, ratings, moderation retention and inactive
  denial; schema revision and table presence were restored. No persistent
  migration or real-user role changes were made by that check.
- Repository inventory, seven setup tests and five dependency tests passed.
- Authenticated/public browser regression: the broad run passed 39 of 42 checks;
  three stale telemetry selectors were corrected to assert accessible readings
  and the current empty message. All eight affected telemetry/navigation/store
  checks then passed. This establishes all 42 cases across the run and reruns.
- Connected frontend production build passed. The six final public tests passed,
  including direct lookup beyond the directory page, load-more reachability,
  runtime response validation, contact encoding and the role/sign-in layout.
  Together with the authenticated cases this covers 44 distinct browser checks.
- Permanent migration application is awaiting identification of the intended
  database target. The checkout's existing data was not migrated by validation.
- Selected sidebar contrast was checked after section animation completed;
  selected/hovered items retain the lime accent and the focused browser case
  passed. Public/sign-in and role/store screenshots were inspected locally.
- Delivery uses non-forced atomic pushes of the plan, frontend, backend and
  merged main refs. `origin/main` had no concurrent commits at the final fetch.
  Push completion must be verified against remote commit IDs.
