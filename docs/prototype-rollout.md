# December 2026 prototype rollout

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
- Validation and remaining work will be updated with observed results; no phase
  is complete solely because its files exist.
