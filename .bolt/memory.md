# Project memory

## Product intent & audience

- Multi-tenant SaaS for brands, agencies, and retailers built from `master_product_build_specification.txt` (authoritative requirements doc): organizations → workspaces → roles with database-level workspace isolation; six core "engines" plus Ads Simulator.
- Phases 1–3 delivered. Phase 3 repair pass fully complete (all six requested tasks closed). Phase 4 must not start until reviewed/approved by the user; no rebuilds or redesigns of existing features.

## Brand personality & voice

- Specification-driven, honest reporting: never present unconfigured things as working; no placeholder/fake functionality or fabricated counts. Estimates clearly labelled with assumptions.
- Never claim guaranteed Google Merchant Center approval; internal audit score must not be framed as Google's official score.

## Visual design & UX direction

- Inter typography; aubergine primary accent, warm neutral surfaces, deep charcoal text; sage/teal positive, muted amber warnings, muted coral errors. No generic blue SaaS theme, gradients, or neon.
- Rounded cards/buttons, subtle shadows, full interaction states, entrance animations, reduced-motion support.
- App shell: sidebar (Profit, Opportunities, Simulator nav), workspace switcher, profile menu, mobile drawer, breadcrumbs; dashboard shows only real per-workspace data with honest "—"/empty states.
- Distinguish actual vs calculated vs simulated values; show units, labels, formula explanations; readable charts/tables; complete empty/loading/success/error states; responsive. Reuse existing components/spacing; no app redesign.

## Decisions, constraints & rationale

- Phase 1 & 2 verified (48 tests): DB schema (profiles, organizations, organization_members, workspaces, workspace_members, user_preferences, workflow_progress, notifications; two locked helper functions must stay executable by authenticated users — accepted advisor false-positives), roles (org_owner, workspace_admin, editor, analyst, viewer), email auth, onboarding, Try Demo; CSV catalogue import, 18-rule audit engine, batched bulk AI generation (50/batch), approval diffs with immutable RBAC-enforced history, CSV-injection-safe exports, honest XLSX-unsupported messaging.
- Phase 3 schema: `product_costs` (unique per product, costs nullable — missing ≠ zero), `product_cost_history` (immutable), `opportunity_scans`, `opportunities`, `opportunity_status_events`, `ad_scenarios` — all RLS via `is_ws_member`/`has_write_role`. Routes: `/app/profit`, `/app/opportunities`, `/app/simulator`.
- Key formulas: before-ad contribution = effective price − non-ad variable costs; after-ad = before-ad − ad cost per order; break-even CPA = before-ad contribution; break-even ROAS = price/before-ad contribution; division-by-zero safety in simulator.
- Prioritization: impact, severity, product count, profitability, feed quality, completeness, confidence, effort → Critical/High/Medium/Low with stated reasons; dedupe key persists across scans. Performance detection only with user-supplied data.
- Guided Workflow: Profit complete when cost records exist, Opportunities when scan run + items completed, Simulator when scenario saved — real data only.
- **Repair pass (complete; typecheck + production build pass; 28 targeted + 39 Phase 3 + 48 Phase 2 tests green):**
  - Secret leak fixed: `AI_PROVIDER` (plain label) vs `GEMINI_API_KEY` (server-only secret); status check returns configured/not-configured + provider name only.
  - Suggestion function on Google Gemini server-side with JSON output mode, validation, rate-limit handling, safety filter (strips invented GTINs/restricted fields).
  - Profitability thresholds: root cause of save failures was that `user_preferences` is one row per user with **no workspace column** — thresholds now stored per workspace inside the existing JSON column (no schema change needed). Validation: each 0–100, Champion ≥ Growth ≥ Stable ≥ Risk; invalid settings show clear message and trigger immediate classification recalculation. Preferences table is owner-only RLS.
  - Bulk cost import: file upload or pasted CSV, SKU/Product ID match selection, preview with matched counts / unmatched / invalid numbers / duplicate flags, explicit confirm step, existing records updated (never silently blanked), unchanged values skipped, all changes written to audit history; row-level error reporting.
  - Targeted tests added for threshold validation, persistence shape, recalculation with custom thresholds, and full import plan (matching, duplicates, invalid rows, no-silent-overwrite).
- Security: RLS everywhere, server-side authorization, workspace isolation; secrets via hosted environment variables only; never expose/log API keys; no secrets in repo or memory.
- Don't silently replace spec technologies; surface limitations instead. Never claim a phase complete without its full acceptance list passing.

## Open questions & assumptions

- **User manual action outstanding:** run one live AI suggestion in the app to confirm the rotated Gemini key end-to-end (sandbox has no network credentials for a live call).
- Role-restricted threshold editing (limiting who can edit thresholds) was not part of the repair scope and remains unspecified — clarify before Phase 4 if needed.
- Storage backend for uploaded catalogues still TBD.
- Exact Feed Doctor rule set/scoring derived from spec; policy rules needing source/date labelling not fully enumerated.
- Revert mechanism scope for edited-then-approved values needs definition.