-- ===========================================================================
-- TestPilot AI — Run kinds and named results
-- Adds a kind to test_runs so UI (Playwright), API and performance runs can
-- coexist without polluting each other's metrics, and a human-readable
-- test_name for results that are not tied to a generated test_cases row.
-- ===========================================================================

alter table public.test_runs
  add column if not exists kind text not null default 'ui';

alter table public.test_runs
  drop constraint if exists test_runs_kind_check;

alter table public.test_runs
  add constraint test_runs_kind_check
  check (kind in ('ui', 'api', 'performance'));

alter table public.test_results
  add column if not exists test_name text;

create index if not exists idx_test_runs_kind
  on public.test_runs (kind);

create index if not exists idx_test_results_test_name
  on public.test_results (test_name);
