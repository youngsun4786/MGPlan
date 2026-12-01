---
description: Mandatory A2UI v1.0 standard for all frontend UI planning and implementation in Maison Control Tower
globs:
  - "app/**/*.tsx"
  - "app/lib/a2ui/**"
  - "app/styles/**"
---

# Frontend & UI Standard — A2UI Required

- **ALWAYS load and follow the `a2ui` skill** for all UI planning, layout design, and frontend component work in this codebase.
- **NEVER write A2UI code from memory.** Read `node_modules/@a2ui/react/README.md` and check the installed `@a2ui/react` and `@a2ui/web_core` exports before writing or modifying A2UI code.
- Render all AI-generated summaries, KPI strips, call extractions, customer briefs, and declarative status/action cards through Maison's A2UI v1.0 catalog (`app/lib/a2ui/`) and `<MaisonA2uiSurface />` (`app/components/a2ui/MaisonA2uiSurface.tsx`).
- Register new reusable generative/declarative UI widgets in `app/lib/a2ui/catalog.tsx` and `app/lib/a2ui/catalog.json` using Maison's daylight-first **Gallery Registrar** tokens (`DESIGN.md` + `app/styles/globals.css` — flat surfaces, 1px hairlines, Geist Variable, zero glass blur, zero glow shadows, zero sparkle icons, zero gradient text).
- In A2UI v1.0 payloads, every component `id` must be a valid UAX #31 identifier (use `snake_case` like `kpi_open`, never hyphens).
- Never render untrusted HTML or execute code from remote agents or fetched transcripts/webhooks — pass declarative A2UI v1.0 messages only.
- Format all currency in **CAD ($)** via `formatCad()` from `app/lib/currency.ts` (integer cents only).
