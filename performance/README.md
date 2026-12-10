# Performance — read-only load tests

Drives concurrent reads against the Supabase REST API as the demo user (so RLS
is exercised), then scores the run against three budgets and stores the outcome
in Supabase as `test_runs.kind = 'performance'`.

## Safety

- **Read-only.** The load target is `GET /rest/v1/requirements`; no writes,
  deletes, or AI calls are made under load.
- **Bounded.** Defaults are 5 connections for 10 seconds — light enough for the
  Supabase free tier.
- **Authenticated as a normal user**, not the service role, so PostgREST and RLS
  behave exactly as they do for the app.

## Run

```bash
cd performance
npm install
npm run run:perf
```

Requires the root `.env`:

```
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
TESTPILOT_EMAIL=demo@testpilot.local
TESTPILOT_PASSWORD=...
```

## What gets stored

One `test_runs` row (`kind = 'performance'`, `status = completed|failed`) and
three `test_results` rows — one per threshold:

| Check | Default budget |
|---|---|
| Error rate | ≤ 1% (errors + non-2xx / total) |
| Latency | p97.5 ≤ 1000 ms (autocannon's percentile) |
| Timeouts | exactly 0 |

The full autocannon summary (RPS, p50/p97.5/p99, throughput, counts) is stored
in `test_results.logs[0].metrics` and rendered on the **Performance** page and
the dashboard panel.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PERF_DURATION` | `10` | Seconds per run |
| `PERF_CONNECTIONS` | `5` | Concurrent connections |
| `PERF_LATENCY_MS` | `1000` | p97.5 latency budget |
| `PERF_MAX_ERROR_RATE` | `1` | Percent of failed requests allowed |
| `PERF_PATH` | `/rest/v1/requirements?select=id,title&limit=5` | Target path |

## CI

`Run Performance Tests` runs weekly (Monday 07:00 UTC) or manually, with
optional `duration` and `connections` inputs. It is never part of push CI.
