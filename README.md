# SproutSync

See [the current field release guide](docs/field-release.md) for setup, account
approval, the native app, the local USB test server and database compatibility.
The [release checklist](docs/remaining-implementation.md) tracks field validation
and remaining integrations.

IoT-based mung bean sprout production, monitoring, and water-use optimization.

## Quick start

Follow **[SETUP.md](SETUP.md)** for the three-step first-time setup.
Once Node.js, Python, and `.env` are configured, start from one
PowerShell terminal:

```powershell
.\start.bat
```

Open **http://localhost:5173**. Press **Ctrl+C** to stop.
Or run **`.\stop.bat`** in another terminal. **`.\verify.bat`** reports installed
and missing dependencies without installing anything. First startup installs
project packages; later starts reuse complete installations.
This Windows workflow uses hosted Supabase and does not require Docker.
On Linux, use `./start.sh`, `./stop.sh`, and `./verify.sh`; the shell launchers
provide the same native development workflow and reuse installed dependencies.
See [Linux quick start](SETUP.md#linux-quick-start) for prerequisites and archive
permissions.
For Docker, macOS/Linux, optional tools, and troubleshooting, see the
[advanced setup reference](docs/setup-reference.md).

## Repository layout

```text
frontend/dashboard/          React, Vite, TypeScript, Tailwind dashboard
backend/api/                 FastAPI, SQLAlchemy, Alembic, API tests
mobile/                      Flutter Android/iOS/web client
supabase/templates/          Hosted Auth email templates
packages/contracts/          Shared integration specifications
database/                    Data model and migration guidance
infrastructure/mosquitto/    Optional local MQTT broker configuration
iot/esp32/                   PlatformIO serial-only firmware starter
scripts/                     Setup, validation, and build utilities
docs/                        Architecture, product, and release documentation
compose.yaml                 API and optional standalone infrastructure
requirements.txt             Native Python development install entry point
SETUP.md                     Setup instructions and troubleshooting
```

## Validation

```sh
npm run test:setup
npm run test:dependencies
npm run build
node scripts/verify-repository.mjs
```

Use the virtual environment interpreter for `python -m ruff check backend/api`
and `python -m pytest backend/api/tests -q`. See SETUP.md for browser, mobile,
firmware, and migration checks. API liveness does not prove database readiness
or email delivery.

The web/mobile workspace implements Supabase sign-in, profiles, role-based access,
and persisted operational records. The [MQTT device flow](docs/mqtt-device-setup.md)
connects granted devices and saves live sensor telemetry. Physical irrigation
and production deployment remain separate work. Compilation does
not establish hardware safety. Local services bind to loopback by default.

Read [architecture](docs/architecture.md), [technology stack](docs/tech-stack.md),
[workspace release](docs/workspace-release.md), [testing](docs/testing.md),
[contribution rules](CONTRIBUTING.md), and [security](SECURITY.md).
Licensing remains a team decision; no open-source license is assumed.

The [December prototype rollout](docs/prototype-rollout.md) records the latest
source audit, phased tasks, branch strategy, acceptance evidence and remaining
design/workflow work. [Published stores and role access](docs/store-and-role-access.md)
documents public buyer projections, staff permissions and migrations 0025–0026.

For a complete explanation of implemented features and proposed additions, read
the [feature guide](docs/feature-guide.md). The [MVP readiness assessment](docs/mvp-readiness.md)
separates the working connected prototype from unfinished acceptance criteria.
The [API and free-service guide](docs/api-setup-and-free-services.md) lists current
routes, required configuration, and optional providers with their free limits.
The [Swagger and backend deployment guide](docs/backend-api-and-deployment.md)
explains endpoint testing, authentication, readiness and service connection checks.
The [mobile experience guide](docs/mobile-experience.md) explains the independent
Flutter app, its field workflows, design choices and realistic mobile roadmap.
