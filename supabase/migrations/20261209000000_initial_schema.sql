-- ===========================================================================
-- TestPilot AI — Initial schema (Phase 1)
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Helper: keep updated_at fresh on UPDATE
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. requirements
-- ---------------------------------------------------------------------------
create table if not exists public.requirements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  status text not null default 'draft'
    check (status in ('draft', 'analyzed', 'archived')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint requirements_title_not_blank
    check (length(btrim(title)) > 0),
  constraint requirements_description_not_blank
    check (length(btrim(description)) > 0)
);

drop trigger if exists trg_requirements_updated_at on public.requirements;
create trigger trg_requirements_updated_at
before update on public.requirements
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. requirement_analyses  (Module 2 — AI requirement analysis)
-- ---------------------------------------------------------------------------
create table if not exists public.requirement_analyses (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid not null references public.requirements (id) on delete cascade,
  functional_requirements jsonb not null default '[]'::jsonb,
  business_rules jsonb not null default '[]'::jsonb,
  conditions jsonb not null default '[]'::jsonb,
  expected_behaviours jsonb not null default '[]'::jsonb,
  assumptions jsonb not null default '[]'::jsonb,
  ambiguities jsonb not null default '[]'::jsonb,
  clarification_questions jsonb not null default '[]'::jsonb,
  model text,
  raw_response jsonb,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 3. test_cases  (Modules 3 + 4 — generation + human review/approval)
-- ---------------------------------------------------------------------------
create table if not exists public.test_cases (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid not null references public.requirements (id) on delete cascade,
  test_case_id text not null,
  scenario text not null,
  preconditions text,
  steps jsonb not null default '[]'::jsonb,
  test_data jsonb,
  expected_result text not null,
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'critical')),
  test_type text not null
    check (test_type in ('positive', 'negative', 'boundary', 'edge', 'functional', 'validation', 'api', 'performance')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  is_ai_generated boolean not null default true,
  regenerated_from uuid references public.test_cases (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint test_cases_unique_case_id unique (requirement_id, test_case_id)
);

drop trigger if exists trg_test_cases_updated_at on public.test_cases;
create trigger trg_test_cases_updated_at
before update on public.test_cases
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. automation_scripts  (Module 5 — generated Playwright scripts)
-- ---------------------------------------------------------------------------
create table if not exists public.automation_scripts (
  id uuid primary key default gen_random_uuid(),
  test_case_id uuid not null references public.test_cases (id) on delete cascade,
  language text not null default 'javascript',
  framework text not null default 'playwright',
  file_path text,
  script_content text not null,
  validation_status text not null default 'pending'
    check (validation_status in ('pending', 'valid', 'invalid')),
  validation_errors jsonb not null default '[]'::jsonb,
  approved_for_execution boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_automation_scripts_updated_at on public.automation_scripts;
create trigger trg_automation_scripts_updated_at
before update on public.automation_scripts
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. test_runs  (Module 6 — execution sessions)
-- ---------------------------------------------------------------------------
create table if not exists public.test_runs (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid references public.requirements (id) on delete set null,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  environment text not null default 'local',
  triggered_by text not null default 'manual',
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 6. test_results  (Module 6 — per-test outcomes + evidence)
-- ---------------------------------------------------------------------------
create table if not exists public.test_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.test_runs (id) on delete cascade,
  test_case_id uuid references public.test_cases (id) on delete set null,
  script_id uuid references public.automation_scripts (id) on delete set null,
  status text not null
    check (status in ('passed', 'failed', 'skipped', 'flaky')),
  duration_ms integer,
  error_message text,
  stack_trace text,
  screenshot_url text,
  logs jsonb not null default '[]'::jsonb,
  console_errors jsonb not null default '[]'::jsonb,
  network_failures jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 7. failure_analyses  (Module 7 — AI failure analysis)
-- ---------------------------------------------------------------------------
create table if not exists public.failure_analyses (
  id uuid primary key default gen_random_uuid(),
  test_result_id uuid not null references public.test_results (id) on delete cascade,
  probable_cause text not null,
  evidence jsonb not null default '[]'::jsonb,
  debugging_steps jsonb not null default '[]'::jsonb,
  corrective_action text,
  confidence text not null default 'probable'
    check (confidence in ('confirmed', 'probable')),
  model text,
  raw_response jsonb,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 8. evaluations  (Module 8 — AI testing & evaluation)
-- ---------------------------------------------------------------------------
create table if not exists public.evaluations (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid not null references public.requirements (id) on delete cascade,
  total_generated integer not null default 0,
  scenario_coverage numeric(5, 2) check (scenario_coverage between 0 and 100),
  relevance_score numeric(5, 2) check (relevance_score between 0 and 100),
  duplicate_count integer not null default 0,
  invalid_count integer not null default 0,
  missing_scenarios jsonb not null default '[]'::jsonb,
  precision numeric(5, 2) check (precision between 0 and 100),
  recall numeric(5, 2) check (recall between 0 and 100),
  f1_score numeric(5, 2) check (f1_score between 0 and 100),
  reference_set jsonb,
  model text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_requirements_created_by on public.requirements (created_by);
create index if not exists idx_requirements_status on public.requirements (status);
create index if not exists idx_requirement_analyses_requirement_id on public.requirement_analyses (requirement_id);
create index if not exists idx_test_cases_requirement_id on public.test_cases (requirement_id);
create index if not exists idx_test_cases_status on public.test_cases (status);
create index if not exists idx_test_cases_test_type on public.test_cases (test_type);
create index if not exists idx_automation_scripts_test_case_id on public.automation_scripts (test_case_id);
create index if not exists idx_test_runs_requirement_id on public.test_runs (requirement_id);
create index if not exists idx_test_results_run_id on public.test_results (run_id);
create index if not exists idx_test_results_status on public.test_results (status);
create index if not exists idx_failure_analyses_test_result_id on public.failure_analyses (test_result_id);
create index if not exists idx_evaluations_requirement_id on public.evaluations (requirement_id);

-- ---------------------------------------------------------------------------
-- Row Level Security — owner-only access for authenticated users
-- (created_by defaults to auth.uid(); the service role bypasses RLS)
-- ---------------------------------------------------------------------------
do $$
declare
  tbl text;
  owned_tables text[] := array[
    'requirements',
    'requirement_analyses',
    'test_cases',
    'automation_scripts',
    'test_runs',
    'test_results',
    'failure_analyses',
    'evaluations'
  ];
begin
  foreach tbl in array owned_tables
  loop
    execute format('alter table public.%I enable row level security', tbl);

    execute format('drop policy if exists %I on public.%I', tbl || '_owner_select', tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (created_by = auth.uid())',
      tbl || '_owner_select', tbl
    );

    execute format('drop policy if exists %I on public.%I', tbl || '_owner_insert', tbl);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (created_by = auth.uid())',
      tbl || '_owner_insert', tbl
    );

    execute format('drop policy if exists %I on public.%I', tbl || '_owner_update', tbl);
    execute format(
      'create policy %I on public.%I for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid())',
      tbl || '_owner_update', tbl
    );

    execute format('drop policy if exists %I on public.%I', tbl || '_owner_delete', tbl);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (created_by = auth.uid())',
      tbl || '_owner_delete', tbl
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage policies — users can manage only their own folder in test-artifacts
-- Path convention: <user_id>/<run_id>/<filename>
-- ---------------------------------------------------------------------------
drop policy if exists "test_artifacts_owner_insert" on storage.objects;
create policy "test_artifacts_owner_insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'test-artifacts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "test_artifacts_owner_select" on storage.objects;
create policy "test_artifacts_owner_select"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'test-artifacts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "test_artifacts_owner_update" on storage.objects;
create policy "test_artifacts_owner_update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'test-artifacts'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'test-artifacts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "test_artifacts_owner_delete" on storage.objects;
create policy "test_artifacts_owner_delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'test-artifacts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Grants for API roles
-- (RLS still restricts authenticated users to their own rows)
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
