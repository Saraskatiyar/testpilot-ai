# Supabase Setup — TestPilot AI

## Project

- **Project ref:** `dxdjllecqaqmdsaugcog`
- **Base URL:** `https://dxdjllecqaqmdsaugcog.supabase.co`
- **REST endpoint:** `https://dxdjllecqaqmdsaugcog.supabase.co/rest/v1/`

## Environment variables (frontend, later phase)

Create `frontend/.env.local` (never commit it):

```env
VITE_SUPABASE_URL=https://dxdjllecqaqmdsaugcog.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_7tFzTleuHDhTK__g6s3QaQ_zMJlcFFl
```

> The publishable/anon key is safe for the browser. **Never** put the secret /
> service_role key in frontend code or commit it anywhere.

## Running the migrations

Run them **in order** in the Supabase Dashboard → **SQL Editor** → **New query**:

1. `supabase/migrations/20261209000000_initial_schema.sql` — tables, triggers, RLS
2. `supabase/migrations/20261209000001_grants.sql` — role grants (fixes `42501`)
3. `supabase/migrations/20261209000002_run_kinds.sql` — `test_runs.kind` and
   `test_results.test_name` (UI / API / performance runs)

Confirm in **Table Editor** that these tables exist:

- `requirements`
- `requirement_analyses`
- `test_cases`
- `automation_scripts`
- `test_runs`
- `test_results`
- `failure_analyses`
- `evaluations`

## Prerequisites checklist

- [ ] Email auth enabled (Authentication → Sign In / Providers → Email)
- [ ] Storage bucket `test-artifacts` created (private)

## Edge Functions

| Function | Purpose |
|---|---|
| `analyze-requirement` | AI requirement analysis (rules, ambiguities, questions) |
| `generate-test-cases` | AI test case generation, validated and saved as `pending` |
| `generate-automation-script` | Approved test case → validated Playwright script (never auto-run) |
| `analyze-failure` | AI root-cause hypothesis for a failed test result |
| `evaluate-test-cases` | Independent reference set + deterministic precision/recall/F1 scoring |

Deploy (requires a Supabase access token, no Docker needed):

```bash
npx supabase functions deploy analyze-requirement generate-test-cases generate-automation-script analyze-failure evaluate-test-cases --use-api --remote=dxdjllecqaqmdsaugcog --yes
```

Set the AI provider secret (server-side only):

```bash
npx supabase secrets set OPENROUTER_API_KEY=<key> --remote=dxdjllecqaqmdsaugcog --yes
```

The functions read `OPENROUTER_API_KEY` from function secrets and never expose
it to the frontend. Generated test cases are always inserted with
`status = 'pending'` and require human approval.

## Security model

- Row Level Security (RLS) is enabled on every table.
- Authenticated users can only read/write rows where `created_by = auth.uid()`.
- `created_by` defaults to `auth.uid()`, so the client does not need to send it.
- The service role key (Edge Functions / server-side only) bypasses RLS.
