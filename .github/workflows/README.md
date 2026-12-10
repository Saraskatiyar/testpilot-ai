# CI/CD

Three GitHub Actions workflows automate the TestPilot AI pipeline.

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | push to `main`, pull requests, manual | Builds the frontend, type-checks Edge Functions with Deno, validates the API specs parse and runner syntax, smoke-tests the demo app |
| `deploy-functions.yml` | push to `main` touching `supabase/**`, manual | Deploys all Edge Functions with `--use-api` (no Docker) |
| `run-approved-tests.yml` | nightly schedule, manual | Runs human-approved Playwright scripts against the demo app, runs the Supabase API suite, and stores all results in Supabase; optionally evaluates a requirement |
| `run-performance.yml` | weekly schedule, manual | Runs a read-only load test against the Supabase REST API and stores threshold results in Supabase |

## Required repository secrets

Add these under **Settings → Secrets and variables → Actions**:

| Secret | Purpose |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | Supabase PAT (`sbp_...`) used by the CLI to deploy functions |
| `SUPABASE_PROJECT_REF` | Project ref, e.g. `dxdjllecqaqmdsaugcog` |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | Server-side secret key (`sb_secret_...`) used by the local runner |
| `SUPABASE_PUBLISHABLE_KEY` | Client key (`sb_publishable_...`) used for the CI evaluation login |
| `TESTPILOT_EMAIL` | Demo user email for the evaluation and API steps |
| `TESTPILOT_PASSWORD` | Demo user password for the evaluation and API steps |
| `TESTPILOT_EMAIL_2` | **Optional.** Second demo user for the API suite's RLS isolation checks (skipped when unset) |
| `TESTPILOT_PASSWORD_2` | **Optional.** Second demo user password, paired with `TESTPILOT_EMAIL_2` |

The frontend CI build also consumes `SUPABASE_URL` and
`SUPABASE_PUBLISHABLE_KEY` as `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`,
so the build artifact is correctly configured.

> The runner and evaluation scripts read these from environment variables, so
> no `.env` file is needed in CI. Locally they still fall back to the root
> `.env` (git-ignored).

## Manual runs

- **Deploy functions:** Actions → *Deploy Edge Functions* → Run workflow.
- **Run approved tests:** Actions → *Run Approved Tests* → Run workflow.
  Optionally provide a `requirement_id` to run the AI evaluation afterwards.
- **Nightly regression:** the approved-test workflow runs daily at 06:00 UTC.
- **Performance:** *Run Performance Tests* runs weekly (Monday 07:00 UTC) or
  manually, with optional `duration` / `connections` inputs.

## Notes

- Edge Functions deploy with `--use-api`, so no Docker is required on runners.
- The runner only executes scripts where `validation_status = 'valid'` **and**
  `approved_for_execution = true`.
- The live API suite runs in the nightly/manual workflow rather than on every
  push: it needs secrets and writes real `test_runs` / `test_results` rows
  (`kind = 'api'`). On push/PR, CI only validates that the specs parse
  (`playwright test --config playwright.api.config.js --list`).
- Performance runs are read-only and capped at 5 connections / 10 seconds by
  default, which is light for the free tier. They are never part of push CI.
