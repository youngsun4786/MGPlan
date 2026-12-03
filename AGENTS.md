# AGENTS.md

Repository-wide engineering instructions for all coding agents (Antigravity, Claude, Codex, OpenCode, Orca workers) working in `maison-plan`.

## 1. Mandatory Frontend & UI Rule — Always Use A2UI

For **ALL UI building, component design, and frontend planning** in this repository:

1. **Always invoke/follow the `a2ui` skill** before planning or writing frontend UI code.
2. **Never write A2UI code from memory.** Before editing or adding A2UI components, read `node_modules/@a2ui/react/README.md` and verify exact exports from `@a2ui/react` and `@a2ui/web_core`.
3. **Target A2UI Protocol v1.0** (`@a2ui/web_core/v1_0` or verified v1.0 entrypoints from the installed package). Never use deprecated `v0_8` paths.
4. **Use the Maison A2UI Catalog** (`app/lib/a2ui/catalog.tsx` + `app/lib/a2ui/catalog.json`) and `<MaisonA2uiSurface />` (`app/components/a2ui/MaisonA2uiSurface.tsx`) for all declarative KPI strips, AI-generated summaries, call extractions, customer briefs, credit summaries, and any agent-driven surfaces.
5. **Maintain Maison's design tokens (`DESIGN.md`)**: All custom A2UI catalog components and surrounding shell/form UI must follow the daylight-first **Gallery Registrar** design system in `DESIGN.md` and `app/styles/globals.css` (Tailwind CSS v4 + shadcn/ui `~/components/ui/`, Geist Variable, `#fafafa`/`#f1f1ee`/`#ffffff`, `#1d4ed8` cobalt, 1px hairlines, `rounded-md` 6px geometry — never glassmorphism, neon glow, gradient text, sparkle icons, or thick colored left borders).

## 2. Domain Invariants

- **Currency is CAD ($)**: All monetary values are stored and computed in **integer cents** (`balance_cents`, `delta_cents`, `amount_cents`, `currency = 'CAD'`). Never use floating-point dollars in database columns, RPCs, or arithmetic. Use `app/lib/currency.ts` (`formatCad`, `parseCadToCents`).
- **Phone Normalization**: Always normalize phone numbers via `app/lib/phone.ts` (`normalizePhone`) when matching/creating customers or ingesting webhook calls / spreadsheet imports.
- **`wallet-generator` Merge Compatibility**:
  - `public.customers` MUST retain its immutable `identity_key` column matching `^[a-z0-9][a-z0-9_-]{2,63}$` so `~/Developer/wallet-generator` can attach directly to `public.customers(id)` in a later merge.
  - Do NOT create tables named `customer_balances`, `ledger_transactions`, `wallet_passes`, `wallet_links`, `sheet_sources`, `sheet_row_imports`, `sheet_events`, `wallet_outbox_effects`, `redemption_receipts`, or `sheet_redemption_effects` — those table names are reserved for the `wallet-generator` merge. Pre-merge store credits live in `store_credit_accounts` and `store_credit_transactions`.
- **Security Boundaries**:
  - Never prefix server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `PHONE_AGENT_WEBHOOK_SECRET`, `CRON_SECRET`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) with `VITE_`.
  - Authenticated app server functions (`app/server/*.ts`) MUST validate `supabase.auth.getUser()` on every handler.
  - Webhook routes (`app/routes/api/webhooks/*`) and cron routes (`app/routes/api/cron/*`) MUST verify their shared secret (`PHONE_AGENT_WEBHOOK_SECRET` / `CRON_SECRET`) using timing-safe comparison and use `getSupabaseAdminClient()`.

## 3. Commands & Verification

```bash
npm run dev          # Start dev server on port 3000
npm run build        # Production build (vite build + service worker)
npm run test         # Run all tests (vitest run)
npx tsc --noEmit     # Strict TypeScript check
```

Every task must leave `npx tsc --noEmit` and `npm test` green before reporting completion.
