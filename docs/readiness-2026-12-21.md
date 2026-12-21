# SproutSync readiness and gap tracker · 21 December 2026

**Overall acceptance estimate · 72.5%** across the connected software, deployment and physical MVP. This snapshot replaces the November estimate for planning. It measures demonstrated workflows. It does not measure lines of code, security assurance or the probability of a successful field trial.

## Scorecard

Twenty equally weighted acceptance areas use 1 for a demonstrated software boundary, 0.5 for a working subset with a material check open, and 0 for a required outcome without acceptance evidence. Each row is worth five percentage points. Eleven full, seven partial and two unproven give (11 + 3.5) / 20. Recalculate only when a reviewer links new evidence. Physical safety remains a separate release decision at any percentage.

| ID | Expected experience | Evidence and current gap | Credit |
| --- | --- | --- | ---: |
| 01 | Landing and sign-up routes | Public navigation, separate sign-in and account creation covered in browser tests | 1 |
| 02 | Buyer browsing | Public discovery, filtering, hidden listings, empty and error states exercised with fixtures | 1 |
| 03 | Staff registration | Role selection and verification UI covered. Real email, SMS, Google callback and recovery delivery pending | 0.5 |
| 04 | Admin console | Separate verified route, responsive access controls, lazy loading and recovery tested. Production admin MFA lifecycle pending | 0.5 |
| 05 | Grower batch management | PostgreSQL tray occupancy and lifecycle exercised, including duplicate and early-operation denials | 1 |
| 06 | Quality requests | Grower creates one request, authorized checker sees and claims it. Duplicate and cross-role denials tested | 1 |
| 07 | Scoring and completion | Four criteria, invalid score, completed state and duplicate submission tested | 1 |
| 08 | Harvest and sanitation records | PostgreSQL harvest and cleaning records release the tray | 1 |
| 09 | Sharing boundaries | Sharing, revocation, direct table denial and separate owner packet filtering demonstrated | 1 |
| 10 | In-app notices | Both participants saw evaluation notices in the transaction. Read status covered by regression | 1 |
| 11 | Native entry | Android sign-in screen, tour, registration entry and buyer route rendered in a release install | 1 |
| 12 | Native staff experience | Checker account, queues, grower tray states and errors tested with fixtures. Physical signed-in run and profiling pending | 0.5 |
| 13 | Android delivery | Version, signature continuity, alignment, size, local HTTP and package checksum verified | 1 |
| 14 | Regression checks | Web builds, browser suite, API, mobile, launch checks and both firmware configurations have test evidence | 1 |
| 15 | Listings, moderation and evidence | Browser fixtures and API behavior covered. End-to-end private attachments and public moderation trial pending | 0.5 |
| 16 | Chamber discovery and readings | Firmware builds and current-state transport tested. No measured physical packet-to-screen trace | 0.5 |
| 17 | Alerts and delivery | Stored faults, preferences and in-app notices exist. Device attribution and external delivery need field evidence | 0.5 |
| 18 | Release operations | Automated checks and production probes exist. Restore rehearsal and rollback drill outstanding | 0.5 |
| 19 | Physical irrigation acceptance | Schedule and event records do not establish controller acknowledgement or measured water delivery | 0 |
| 20 | Offline local operation | No witnessed internet-loss, restart, local authority and reconnect sequence on the target installation | 0 |

## Work in priority order

Owners denote responsibilities, not named staffing commitments. Dates are planning targets in Singapore time. If equipment or provider access is unavailable, retain the open status and reserve a new test date.

| Priority and target | Owner | Small task and acceptance evidence |
| --- | --- | --- |
| P0 · Dec 21–22 | Release lead | Verify both Vercel origins and the Render revision against the same merge. Record the CI run, hosted checksum, readiness result and any remaining alerts. |
| P0 · Dec 22 | Identity QA | In staging, register one grower and one evaluator through the actual providers. Check expired code, resend, wrong code, denied application, approval, logout and recovery. Redact screenshots. |
| P0 · Dec 22–23 | Admin and security QA | Enroll a dedicated test admin, check MFA and role removal, then prove a revoked session loses privileged reads and actions. Confirm no cross-owner data in exports or notices. |
| P0 · Dec 23 | Field lead | Verify ownership and serial of a designated test chamber. Check assignment, three tray positions, first sample time and clear unlinked state after removal. Keep real accounts free of invented devices. |
| P1 · Dec 23–24 | Mobile QA | On a physical Android phone, install over 0.5.1, verify saved session or returning login, scan a test label, deny camera access, enter the serial, finish one check, change text size and retry under poor connectivity. Record launch time, janky frames and memory. |
| P1 · Dec 24 | Web QA | Walk the buyer, grower, checker and admin tasks with keyboard and screen reader. Verify phone rotation, long names, error focus, contrast, empty states and overlapping controls. Record any inaccessible action. |
| P1 · Dec 26 | Product and backend | Decide whether photos are required. Current evaluation and repair endpoints reject attachments. If required, add private storage, owner grants, size/type checks, deletion and unauthorized-read tests. Otherwise remove attachment promises. |
| P1 · Dec 26–27 | Market QA | Publish a clearly marked staging listing, compare its rating to completed checks, report it as a guest, moderate it, verify removal and clean staging data. Exclude checkout and payment from buyer scope. |
| P1 · Dec 27 | Notifications QA | Verify fault grouping, source, time and recovery. Choose in-app-only delivery or add tested external delivery, opt-out, expiry and an honest failure state. |
| P0 · Dec 28–29 | IoT and safety leads | ESP32 is the current test controller. Capture a genuine sensor event through ingestion, authorized storage, web and mobile. Require a qualified bench review before any energized test. Record command outcomes, independent stop behavior and failures separately from plans. |
| P0 · Dec 29–30 | Edge and data leads | Agree on a local source of truth and a durable event queue. Test WAN loss, restart, duplicate events and stale command refusal on an isolated simulator. Repeat on the Pi-only target once available. Avoid simultaneous control authority. |
| P0 · Dec 30 | Operations | Restore a backup into a separate environment. Check schema, roles, ownership and record totals. Rehearse application rollback and verify the matching clients and API again. |
| Dec 31 | Project lead | Review open P0s with the adviser. Sign off only on demonstrated scope. Carry forward any equipment, provider or recovery work without evidence. |

## Known misalignments

- The prototype shows populated chambers, ratings and stores. The live grower has no assigned non-demo chamber. Keep historical batches visible and offer assignment guidance instead of seeding fictional telemetry.
- The original architecture assumes an autonomous Raspberry Pi and local sync. Current validation covers a connected cloud application and ESP32 compilation. Maintain separate current and target architecture diagrams until the Pi is available and offline recovery is witnessed.
- The app accepts recorded activity and displays readings. A database write is insufficient evidence that water moved or that a device is safe. Keep the field demonstration supervised and retain measured evidence.
- The physical APK has mobile-specific scanning, guest browsing, tray rounds and independent checks. Keep access administration and bulk reporting on the web. Mobile permission failures and unavailable readings need clear fallbacks.

See [QA evidence](qa-2026-12-21.md) for the named-account cleanup, security boundaries and test limits.
