# Published stores and role access

Migration `0025_store_rbac` follows `0024_telemetry_history_compat`. It adds
`store_listings` and private `store_moderation` history, narrows `is_operator()`
to active growers, and requires active evaluator identity plus an explicit grant
for both PostgREST assessment writes and `rate_batch_inline`.

Migration `0026_store_directory` adds a shared allowlisted projection and direct
store lookup so a shared storefront link works independently of directory pages.
The view itself remains inaccessible to anonymous and authenticated callers.

Administrator and legacy superadmin identities retain fleet oversight and account
management; they cannot create/update/archive batches or submit QA ratings as a
side effect of elevated access. Pump/valve control remains restricted to the
owning grower and its existing safety checks. Pending/unknown roles have no
operational rights. Explicit grant identity takes precedence over an old email.

Store records default to unpublished. A grower provides separate public contact
fields; private profile contact details are never copied or returned. Publication
requires at least one contact. Inactive/non-grower accounts and hidden stores
are absent from the public projection. Restoring moderation eligibility does
not publish a draft. Editing a hidden store does not restore eligibility.

| Consumer | Hosted RPC | HTTP equivalent |
| --- | --- | --- |
| Anonymous buyer | `public_store_directory(page_limit, page_offset)`, `public_store_details(target_store_id)` | `GET /api/v1/public/stores`, `GET /api/v1/public/stores/{id}` |
| Owning grower | `own_store_listing()`, `save_store_listing(listing)` | `GET/PUT /api/v1/operator/store` |
| Administrator | `admin_store_listings(page_limit, page_offset)`, `moderate_store_listing(store_id, new_moderation, decision_reason)` | `GET /api/v1/admin/stores`, `PATCH /api/v1/admin/stores/{id}/moderation` |
| Signed-in client | Existing verified session/role | `GET /api/v1/auth/capabilities` |

Public DTOs allowlist the store ID/name, location/pickup/hours, prices in PHP/kg,
minimum kg, availability, next-harvest timestamp, public contacts, description,
illustration key, update time and aggregate assessment count/mean. They exclude
owner identity, private profile/auth fields, moderation reasons, raw operational
records and individual evaluator identity. Quality aggregates count independent
active evaluators, not grower self-ratings or administrator ratings. These scores
are not food-safety certifications.

RPCs use fixed search paths and explicit authorization. Anonymous roles have no
direct table privileges. Staff can read only their own store or administrative
review records through RLS; writes use guarded RPCs. API writes use the verified
identity, strict input models and audit rows. Owners cannot supply another owner
ID or a moderation state. Moderation decisions retain actor/time/reason privately.

Validation: `python -m pytest backend/api/tests -q` covers API permissions,
ownership, publication, unsafe values, aggregate ratings and anonymous projection.
`python scripts/verify_store_rbac.py` validates 0025–0026 from an existing 0024 database
inside an outer rollback transaction. It checks actual authenticated/anonymous
PostgreSQL roles and restores schema/table presence. This is not a committed
upgrade. Run it only against the intended development project.

Rollout: validate against a dedicated test project; apply Alembic through 0026;
deploy the matching API/frontend; verify directory and private staff screens.
Existing accounts are not promoted or renamed. No stores are seeded and no
equipment is operated. A missing migration produces an unavailable store service.
Recover by rolling back application commits first and forward-fixing the additive
schema; downgrade intentionally refuses to discard history or weaken roles.
