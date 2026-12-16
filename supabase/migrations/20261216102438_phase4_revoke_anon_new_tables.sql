/*
# Phase 4 security: revoke anon privileges on Phase 4 tables

1. Purpose
- New tables (saved_reports, subscriptions) received the database's default
  table grants for the anon role. This application has no anonymous data
  access: every table is locked to authenticated users behind RLS policies.
  This migration revokes anon privileges on the two new tables to match the
  hardened posture of all Phase 1-3 tables (see the Phase 2 security pass).

2. Security changes
- REVOKE ALL ON saved_reports FROM anon.
- REVOKE ALL ON subscriptions FROM anon.
- RLS remains enabled; authenticated grants are unchanged. No data changes.

3. Notes
- Idempotent; safe to re-run. No columns are dropped or altered.
*/

REVOKE ALL ON public.saved_reports FROM anon;
REVOKE ALL ON public.subscriptions FROM anon;