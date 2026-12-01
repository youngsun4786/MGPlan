---
name: Maison Studio Desk (Gallery Registrar)
description: Daylight-first architectural CRM design system for Maison front-desk operations and A2UI v1.0 surfaces.
colors:
  canvas: "#fafafa"
  stone-rail: "#f1f1ee"
  surface-card: "#ffffff"
  surface-subtle: "#f6f6f3"
  surface-row-alt: "#fcfcfb"
  ink-primary: "#141517"
  ink-muted: "#64666b"
  hairline: "#e2e2dc"
  input-border: "#d6d6cf"
  cobalt-primary: "#1d4ed8"
  state-open: "#b45309"
  state-open-bg: "#fffbeb"
  state-open-border: "#f59e0b"
  state-progress: "#1d4ed8"
  state-progress-bg: "#eff6ff"
  state-progress-border: "#93c5fd"
  state-success: "#15803d"
  state-success-bg: "#f0fdf4"
  state-success-border: "#86efac"
  state-danger: "#b91c1c"
  state-danger-bg: "#fef2f2"
  state-danger-border: "#fca5a5"
  selection-bg: "#dbeafe"
  selection-dark-bg: "#1e3a8a"
  scrollbar-dark: "#333740"
typography:
  headline:
    fontFamily: "Geist Variable, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  metric:
    fontFamily: "Geist Variable, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Geist Variable, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  summary:
    fontFamily: "Geist Variable, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Geist Variable, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
  micro:
    fontFamily: "Geist Variable, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.35
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-primary}"
    textColor: "{colors.surface-card}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 14px"
  sidebar-rail:
    backgroundColor: "{colors.stone-rail}"
    textColor: "{colors.ink-primary}"
    width: "228px"
  kpi-strip-cell:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.ink-primary}"
    padding: "16px 28px"
---

## Overview

**Gallery Registrar** is Maison's daylight-first operational design system, crafted for bright front-desk laptops, iPads, and quick mobile PWA shifts at a massage and wellness studio. It prioritizes scannability, hairline architectural structure, strict tabular numeric alignment (CAD integer cents, phones, timestamps), and zero visual ornament.

All declarative KPI strips, AI call summaries, customer 360° briefs, and store credit cards render through **A2UI Protocol v1.0** (`app/lib/a2ui/catalog.tsx` + `<MaisonA2uiSurface />`) styled directly with these tokens.

## Colors

- **Ground & Shell**: Matte daylight gallery canvas (`#fafafa`) paired with a 228px cool stone-plaster navigation rail (`#f1f1ee`), pure white active surfaces (`#ffffff`), and 1px hairline borders (`#e2e2dc`).
- **Ink**: Deep graphite (`#141517`) for primary text and data; stone slate (`#64666b`, >5.4:1 contrast) for metadata and column headers.
- **Primary Accent**: Decisive Prussian cobalt (`#1d4ed8`) reserved strictly for primary actions, active links, active credit figures, and focus rings.
- **Semantic State Palette**:
  - Open / Requested: Amber ochre `#b45309` on `#fffbeb` (`#f59e0b` border)
  - In Progress / Phone AI: Cobalt `#1d4ed8` on `#eff6ff` (`#93c5fd` border)
  - Active / Success: Forest `#15803d` on `#f0fdf4` (`#86efac` border)
  - Depleted / Error: Crimson `#b91c1c` on `#fef2f2` (`#fca5a5` border)
- **Channel Indicator Dots** (8px circles linking Queue → Customers → Calls → Credits):
  - Phone AI: `--state-progress` (`#1d4ed8`)
  - KakaoTalk: `--state-open` (`#b45309`)
  - Store Credit: `--state-success` (`#15803d`)
  - Manual / Walk-in: `--muted-foreground` (`#64666b`)
- **Dark Mode**: Optional evening-shift override (`html.dark`) using flat matte graphite (`#141517` / `#111214` / `#1a1c1f`) with zero neon or glass blur.

## Typography

- **Single UI Family**: `Geist Variable` (`@fontsource-variable/geist`) across headings, labels, buttons, body, and tables.
- **Fixed Scale**: 20px page titles (`font-semibold`, `-0.02em`), 24px strip metrics (`font-semibold`, `tabular-nums`), 14px primary row text, 13px summary/phone text, 12px column headers and badges.
- **Numeric Discipline**: `tabular-nums` applied to every CAD currency value (`formatCad`), phone number, duration, timestamp, and row counter. Monospace is reserved strictly for immutable `identity_key` strings, sheet row IDs, and API curl snippets.

## Layout

- **Desktop (`md+`)**: Fixed `228px` stone-plaster left rail (`#f1f1ee`) + full-bleed fluid right workspace opening with a `64px` header bar, flush 4-column A2UI hairline status strip, compact single-row filter toolbar, and flat tabular data rows.
- **Mobile (`<md`)**: Compact `56px` stone top bar + fixed `bg-card` 4-tab bottom navigation bar (`Queue`, `Customers`, `Calls`, `Credits`) with single-column responsive row grids.
- **Prose Measure**: Summaries and call transcripts are constrained to `68ch–75ch` for effortless reading.

## Elevation & Depth

- **Flat Tonal Layering**: Hierarchy comes from surface contrast (`#f1f1ee` rail → `#fafafa` canvas → `#ffffff` active rows/sheets) and crisp `1px` hairlines (`#e2e2dc`), not drop shadows or backdrop blur.
- **Overlays Only**: Dropdowns and dialogs use clean solid `bg-popover`/`bg-card` surfaces with a subtle `1px` border and standard offset shadow (`shadow-md`).

## Shapes

- **Architectural `6px` (`rounded-md`)** radius on buttons, inputs, segmented controls, badges, and dialogs.
- **Flush `0px`** radius on full-width A2UI status strips, table headers, and hairline-divided queue rows.
- **Full circle (`rounded-full`)** reserved strictly for 8px channel/status dots and user avatar initials.

## Components

- **A2UI Status Strip (`KpiGrid` + `KpiMetricCard`)**: Flush horizontal bar separated by `1px` vertical dividers (`divide-x divide-border`) directly below each 64px page header — never floating boxed KPI cards.
- **Queue & Directory Rows (`TaskRow`, `CustomerDirectory`)**: Flat `bg-card` / `even:bg-[var(--surface-row-alt)]` tabular rows with channel micro-dot on the leading edge and single-click status/action button on the trailing right edge.
- **Segmented Filter Controls**: Grouped `border border-input bg-card divide-x divide-border rounded-md` toggles with high-contrast `#141517` active fill.
- **Browser Surfaces**: Themed `::selection` (`#dbeafe`), `caret-color: var(--primary)`, slim custom scrollbars, `text-underline-offset: 3px`, and crisp `2px` cobalt `focus-visible` outlines.

## Do's and Don'ts

- **Do** keep every primary screen opening with a flush 64px header + flush A2UI hairline status strip + single-row filter bar + flat tabular list.
- **Do** route all KPI strips, AI call summaries, customer briefs, and credit cards through `app/lib/a2ui/catalog.tsx` and `<MaisonA2uiSurface />`.
- **Don't** add `backdrop-filter`/glassmorphism, neon glow shadows, gradient text, sparkle icons, pulsing dots, or colored left borders thicker than `1px`.
- **Don't** place kickers or uppercase eyebrows above page headings, or wrap flat lists in nested cards.
