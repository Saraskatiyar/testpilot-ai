-- ===========================================================================
-- TestPilot AI — Grants (Phase 1, follow-up)
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Fixes: "permission denied for table ..." (42501) for the API roles.
-- ===========================================================================

-- Schema usage
grant usage on schema public to anon, authenticated, service_role;

-- Authenticated users (RLS still restricts rows to their own data)
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Service role (server-side / Edge Functions only; bypasses RLS)
grant select, insert, update, delete on all tables in schema public to service_role;

-- Future tables created in public should inherit the same grants
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;

-- Sequences (not required for uuid PKs, but harmless and future-proof)
grant usage, select on all sequences in schema public to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
