# Release and recovery checks

## Branches and automation

Use `feature/mobile` for the Flutter client plus its signed package and manifest, `feature/frontend` for browser changes, `feature/backend` for API changes and `docs` for QA records. Combine tested changes on a short-lived release branch before merging to `main`. Avoid force pushes. The 0.5.2 candidate passed [combined GitHub CI](https://github.com/SproutSync-Technolgy/SproutSync/actions/runs/50728426257).

The [CI definition](../.github/workflows/ci.yml) runs on pushes, pull requests and manual dispatch. It checks Linux startup, both production-format browser builds and Playwright journeys, npm advisories at high severity or above, API tests with SQLite and MQTT disabled, locked Flutter dependencies, Dart analysis, widget and transport tests and the ESP32 builds. Actions are pinned to revisions. Browser fixtures use dummy configuration. Signing stays outside public pull requests.

The deployment path uses the existing Git integrations. Both Vercel projects should track `main` and use the dashboard and admin roots respectively. Render should track `main` with the API configuration and its runtime secrets. Render supports waiting for CI checks. Repository workflow files alone do not configure a hosting account or enforce branch protection. Review provider settings separately if releases stop or previews differ. See [Vercel Git deployments](https://vercel.com/docs/git/vercel-for-github) and [Render deploy settings](https://render.com/docs/deploys).

After successful CI on a push to the current main revision, [Verify production](../.github/workflows/release.yml) checks the live origins. It can also be dispatched for current main. No provider write token is needed. Checks use the revision from [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables) and [Render environment variables](https://render.com/docs/environment-variables). An absent or different revision fails verification.

## Repeat a release check

From an up-to-date checkout with Python 3.12 or later, run these commands in PowerShell.

```powershell
git fetch origin main
$revision = git rev-parse origin/main
python scripts/verify_release.py $revision --wait 900
python scripts/check_backend.py --base-url https://sproutsync-sw6r.onrender.com --timeout 45
```

Use the same checked-out manifest and Flutter version as the deployment. For an isolated local build, set `GITHUB_SHA` to the checkout revision before building both apps, then pass `--local` to the release checker. Keep dummy browser configuration out of production. Never log session tokens.

| Probe | Passing evidence | If it fails |
| --- | --- | --- |
| Landing and admin | Both HTTPS pages serve their respective revision stamp and expected response headers | Check the production domain, root directory, exposed system variables and build log. Compare the exact Git commit. |
| API and proxies | Render and each Vercel API rewrite return healthy status and matching revision. Database readiness returns ready | Check deployment logs, origin rewrites and schema head. Keep changes on hold if the deployed schema differs. |
| Android | Flutter version, release manifest, attachment and MIME headers, byte count and SHA-256 agree | Rebuild with the authorized signing identity. Verify an update install over the previous version. Publish the manifest with the file. |
| Public access | Health, readiness and documentation respond. Protected endpoints reject unsigned requests | Investigate permissions before any privileged testing. A public health response proves only liveness. |

## Recovery

1. Record the failing job, expected SHA, observed revision, service and UTC time. Do not paste private responses into issues.
2. Check whether a newer main commit superseded the run. Retry transient checks after the rollout. Investigate a persistent failure on the first mismatching service.
3. For a regression, prepare a reviewed revert on a new branch or restore the known good provider release after validating schema compatibility. Preserve history. Treat data restoration separately and prove the backup on an isolated instance first.
4. Repeat all checks on the corrected revision. Record the actual result and remaining manual work. The verifier reports failures without rewriting production data or rolling back a deployment automatically.

See [QA results](qa-2026-12-21.md) and [current acceptance tracker](readiness-2026-12-21.md).
