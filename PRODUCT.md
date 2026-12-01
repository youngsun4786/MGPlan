# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Front-desk staff and therapists (3–5 person flat team) at **Maison**, a massage and wellness salon operating across two locations (~250–300 store-credit customers). Staff operate primarily on bright front-desk laptops and iPads during daytime shifts, with quick follow-up checks on iOS/Android mobile phones via the installed PWA.

## Product Purpose

Maison is the central operations CRM for every customer medium so zero booking leads, schedule changes, phone conversations, or store-credit obligations fall through the cracks. Staff log in/out to triage unified customer requests, review AI-summarized incoming/outgoing work-phone calls, maintain 360-degree customer histories, and track CAD store credits migrating from legacy Google Sheets ahead of merging the Apple/Google Wallet pass system (`~/Developer/wallet-generator`).

## Positioning

Unlike generic SaaS CRMs or Fresha's booking calendar alone, Maison unifies multi-medium studio intake (work-phone AI call summaries, KakaoTalk screenshots, walk-in/manual notes, and CAD store-credit ledgers) into a single real-time front-desk queue built specifically for a small flat team where every staff member can see and finish any open customer item immediately.

## Operating Context

- **Lighting & Devices**: Predominantly bright daytime front-desk desktop and iPad environments, plus mobile phone checks between appointments.
- **Language**: English UI labels and navigation; customer names, phone notes, transcripts, and KakaoTalk screenshots may contain English or Korean text.
- **Booking & Credits Ecosystem**: Appointments are booked externally in Fresha; Maison tracks pre-booking follow-ups, call records, customer profiles, and CAD integer-cent store credits (bridging legacy Google Sheets until `wallet-generator` merges into this app).
- **Auth & Realtime**: Email-allowlisted Supabase Auth with flat team permissions and live Postgres Realtime updates across active front-desk and mobile sessions.

## Capabilities and Constraints

- **Stack**: TanStack Start (React 19 + Vite 7 + Nitro), Supabase (Postgres, Auth, Realtime, Storage), Tailwind CSS v4, shadcn/ui, Vite PWA.
- **Mandatory A2UI v1.0 Layer**: Declarative/agent-driven UI surfaces (KPI summaries, AI call summaries, customer briefs, store-credit cards, and future remote agent surfaces) render through `@a2ui/react` + `@a2ui/web_core/v1_0` (`app/lib/a2ui/` + `<MaisonA2uiSurface />`).
- **Currency**: Canadian Dollars (**CAD ($)**) stored and calculated exclusively as integer cents (`balance_cents`, `delta_cents`, `currency = 'CAD'`).
- **`wallet-generator` Merge Contract**: `public.customers` retains its immutable `identity_key` (`^[a-z0-9][a-z0-9_-]{2,63}$`) and reserves `wallet-generator` table names for Phase 2 merge.
- **Routes**: `/` (Control Tower Queue), `/customers` & `/customers/$customerId` (CRM Directory & 360° Detail), `/calls` (Work Phone AI Call Log + `POST /api/webhooks/calls`), `/credits` (CAD Store Credits & Google Sheets/CSV Import), `/login`, `/signup`.

## Brand Commitments

- Brand name: **Maison**
- No separate legacy logo asset is required; typography and wordmark are open to redesign.

## Evidence on Hand

- Live multi-route TanStack Start application (`app/routes/_auth/`, `app/components/`, `app/lib/a2ui/`) with 132 passing unit/component tests.
- Existing Supabase migrations (`0001`–`0004`) and `~/Developer/wallet-generator` schema contract.
- No commercial marketing claims, testimonials, or pricing tables apply (internal staff web app).

## Product Principles

1. **Zero dropped leads**: Every call, message, and credit request surfaces in one scannable queue with immediate status progression.
2. **Built for daylight front-desk speed**: Clarity, scannability, tabular precision, and predictable controls outrank decoration.
3. **Calm hospitality craft**: The tool belongs in a real massage studio, not a cyberpunk terminal or generic SaaS dashboard.
4. **Honest ledger & state truth**: CAD balances, call processing states, and customer links are always legible, verifiable, and never obscured by visual ornament.
5. **A2UI-native extensibility**: Agent-generated call summaries and future AI surfaces blend seamlessly into the studio's own design language.
