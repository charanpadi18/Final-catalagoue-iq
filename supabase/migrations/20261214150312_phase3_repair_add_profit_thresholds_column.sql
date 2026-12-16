/*
# Add profit_thresholds preference column

1. Purpose
- The Profit Intelligence engine lets workspace owners/admins configure
  profitability classification thresholds. The UI already saves these to
  `user_preferences.profit_thresholds`, but the column did not exist, so
  saving failed at runtime. This migration adds the missing column.

2. Modified Tables
- `user_preferences`: adds nullable `profit_thresholds jsonb`. Null means
  "use the built-in defaults" (champion 30 / growth 20 / stable 10 / risk 0).
  Shape: { championMinMargin, growthMinMargin, stableMinMargin, riskMinMargin }
  as numbers 0-100. Validation (non-negative, non-contradictory ordering:
  champion >= growth >= stable >= risk >= 0) is enforced in the application
  layer before saving.

3. Security
- No new tables, no policy changes. `user_preferences` already has RLS with
  owner-only policies and authenticated-only grants; the new column inherits
  those automatically. No additional grants required (table-level grants
  already cover all columns).

4. Notes
- Additive, nullable column: no existing data is touched and the change is
  safe to re-run (idempotent via IF NOT EXISTS).
*/

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS profit_thresholds jsonb;