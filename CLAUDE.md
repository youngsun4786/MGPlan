# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) and all AI agents when working with code in this repository. See also `AGENTS.md`.

## Commands

```bash
npm run dev          # Start dev server on port 3000
npm run build        # Production build (vite build + service worker)
npm run test         # Run all tests (vitest)
npx tsc --noEmit     # TypeScript typecheck
npx vitest run tests/server/tasks.test.ts  # Run a single test file
```

## Mandatory Frontend & UI Architecture (A2UI)

> **CRITICAL RULE**: For **ALL UI building, redesign, and frontend planning** in this codebase, you MUST use the **`a2ui` skill**.

- **Do not write A2UI code from memory.** Always inspect `node_modules/@a2ui/react/README.md` and the installed `@a2ui/web_core` exports before editing A2UI code.
- Target **A2UI Protocol v1.0** (`@a2ui/react` + `@a2ui/web_core` + `@a2ui/markdown-it`). Never use deprecated `v0_8` APIs.
- All dynamic/declarative surfaces (Control Tower KPIs, AI phone call summaries & extracted actions, Customer 360° briefs, Store Credit KPIs & cards, and future remote-agent UI) MUST render through Maison's A2UI catalog in `app/lib/a2ui/` and `<MaisonA2uiSurface />` (`app/components/a2ui/MaisonA2uiSurface.tsx`).
- Extend `app/lib/a2ui/catalog.tsx` and `app/lib/a2ui/catalog.json` when adding new domain widgets, styled strictly with Maison's daylight-first **Gallery Registrar** tokens in `DESIGN.md` and `app/styles/globals.css` (Geist Variable, Tailwind CSS v4 + shadcn/ui, 1px hairlines, zero glass/glow/sparkles/gradients).

## Architecture

This is **Maison Control Tower**, a **TanStack Start** (React 19 + Vite) + **Supabase** full-stack CRM and multi-medium operations web app for Maison (deployed on Vercel as a PWA).

### Stack

- **Framework**: TanStack Start (file-based routing via TanStack Router) with Nitro server
- **UI & Generative Surfaces**: **A2UI v1.0** (`@a2ui/react`, `@a2ui/web_core`, `@a2ui/markdown-it`) + Tailwind CSS v4 + shadcn/ui (`~/components/ui/`)
- **Validation**: Zod schemas in `app/lib/schemas.ts`, used client-side and in server functions via `@tanstack/zod-adapter`
- **Database**: Supabase (Postgres + Realtime + Storage), typed via `app/lib/database.types.ts`
- **Auth**: Supabase Auth with SSR cookie handling. Email allowlist restricts signups (`ALLOWED_SIGNUP_EMAILS`).
- **PWA**: `vite-plugin-pwa` with `injectManifest` strategy, service worker at `app/sw.ts`

### Key Patterns & Domain Invariants

- **Server functions** live in `app/server/` using `createServerFn`. Every authenticated function calls `getSupabaseServerClient(request.headers)` and checks `supabase.auth.getUser()`.
- **Webhook API routes** live in `app/routes/api/webhooks/`. They verify `PHONE_AGENT_WEBHOOK_SECRET` (timing-safe) and write using `getSupabaseAdminClient()` (`app/lib/supabase.admin.ts`, server-only).
- **Route auth guard & Control Tower Shell**: `app/routes/_auth.tsx` enforces authentication and renders `<AppShell />` (desktop sidebar + mobile PWA bottom navigation). All protected routes nest under `_auth/`:
  - `/` — Control Tower Queue (unified tasks across Manual, Phone AI, KakaoTalk, Store Credit)
  - `/customers` & `/customers/$customerId` — CRM Customer Directory & 360° detail view
  - `/calls` — Work Phone AI Call Log, transcripts, A2UI summaries & manual upload
  - `/credits` — CAD Store Credit Requests, ledger, and Google Sheets/CSV migration wizard
- **Currency (CAD)**: Always store and compute money in integer cents (`balance_cents`, `delta_cents`, `currency = 'CAD'`). Never use floats. Format/parse via `app/lib/currency.ts`.
- **`wallet-generator` Merge Alignment**: `public.customers` keeps an immutable `identity_key` (`^[a-z0-9][a-z0-9_-]{2,63}$`) matching `~/Developer/wallet-generator`. Pre-merge store credits live in `store_credit_accounts` / `store_credit_transactions` so `wallet-generator`'s `customer_balances`, `ledger_transactions`, `wallet_passes`, `wallet_links`, and Apps Script sync merge cleanly later.
- **Path alias**: `~/` maps to `app/`.

### Environment Variables

- `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` — client-side (exposed)
- `SUPABASE_URL` / `SUPABASE_ANON_KEY` — server-side
- `SUPABASE_SERVICE_ROLE_KEY` — server-only (webhooks & admin operations; never `VITE_`)
- `PHONE_AGENT_WEBHOOK_SECRET` — server-only Bearer / `X-Webhook-Secret` for `POST /api/webhooks/calls`
- `OPENAI_API_KEY` — optional server-only key for Whisper call audio transcription
- `ANTHROPIC_API_KEY` — optional server-only key for Claude call summarization & task extraction
- `ALLOWED_SIGNUP_EMAILS` — comma-separated allowlist for employee signups

### Database Migrations

SQL migrations are in `supabase/migrations/`. Edge functions in `supabase/functions/`.

### Tests

Tests use Vitest with jsdom environment. Test files live in `tests/` mirroring the app structure. Setup file at `tests/setup.ts`.
