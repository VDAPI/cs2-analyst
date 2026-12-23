---
name: design-system
description: CS2 Analyst design system quick reference (Violet Lime / Esport Neon) — colors, typography, component patterns, mobile rules and do/don't rules. Use when building or styling any UI component. Full spec in DESIGN.md.
---

# Design System — Quick Reference (Violet Lime)

**Style A „Studio taktyczne”** is the layout of every screen: read `docs/zespol/styl/STYL.md` first (one surface, collapsible `Panel`s, texts). Full spec of colours, type and components: `DESIGN.md`.

Style through token names (`var(--accent)`, `var(--ct-blue)` …), never hex. Screens: `src/components/studio/` (Studio, StudioHeader, Panel, StudioColumns, InsightList, RoundAxis, RoundPreview, ReplayLink). Basics: `src/components/ui/` (PageHeader, Card, StatCard, EmptyState, SectionTitle, Button, Badge, Input, Checkbox, Tabs, LinkTabs, Progress, FindingTag, InfoPopover, useToast). Don't build your own version of any of these.

## Core Tokens (target values)

```css
--canvas: #08070D;          /* Page background */
--surface-1: #100E19;       /* Panels, cards, sidebar */
--surface-2: #181528;       /* Inputs, row hover, dropdowns */
--surface-3: #211C36;       /* Hover / selected */
--surface-4: #2A2442;       /* Progress / scrubber track */
--text-primary: #F3F0FF;    /* Headlines, key numbers */
--text-secondary: #B9B2D6;  /* Body */
--text-tertiary: #8A83A8;   /* Metadata, labels */
--text-disabled: #7A7399;    /* Disabled, separators; never content */
--accent: #9B6BFF;          /* Violet: links, active nav, focus */
--accent-2: #C6FF3D;        /* new — Lime: the one CTA per screen, "best" */
--ct-blue: #5AA9FF;         /* CT */
--t-gold: #FFC23D;          /* T */
--mistake: #FF4D6A;         /* new — detected mistake (= --error / --kill-red value) */
--good: #3DF5A0;            /* new — good decision (= --success value) */
--warning: #FFB020;
--border: rgba(190,160,255,0.12);
```

Fixed meanings — never use CT, T, mistake, good or warning colors for decoration.

## Typography

- **Headings & short labels**: Chakra Petch 600/700 (`next/font/google`, `latin-ext` subset for Polish, CSS var `--font-display`, utility `font-display`)
- **Titles**: screen 26/20px, section 16px, panel/card 14px, all uppercase
- **Body**: Geist 14px, small 13px
- **All numbers/stats**: Geist Mono + `tabular-nums` — K/D, ADR, scores, money, ticks, times, %
- **Labels**: Chakra Petch 12px/600, uppercase, 0.8px tracking
- **Min text size**: 12px

## Component Patterns

- **PageHeader**: one row. A string `description` goes under the (i); pass facts (score, date, links) as nodes so they stay visible. Same rule in `CardHeader` and `EmptyState`.
- **Card**: flat, hairline, radius 6px, `p-4` (`p-0` for a table). No shadow, no card in a card, no coloured top bar. New screens use `Panel` instead.
- **StatCard**: number big, label small, `hint` / `trend` beside it; `highlight` = lime number, one per screen.
- **EmptyState**: one sentence, one action.
- **Button**: `cta` lime, one per screen; `primary` violet; `secondary` outline; `ghost`; `danger`. 44px on touch. Into the replay: `ReplayLink`.
- **Badge / FindingTag**: radius 4px, muted fill + bright text, always with a text label.
- **Table**: `table-scroll` + `data-table` (dense with a mouse, 44px rows on touch, sticky name column).
- **Focus**: global violet outline from `globals.css`; never remove it.

## Mobile (mandatory)

- Every screen works at **360px** with no horizontal page scroll
- `<768px`: bottom nav (glass, safe-area inset) + "Więcej" drawer; no sidebar
- Grids: `grid-cols-2` stats on mobile, `minmax(min(320px,100%),1fr)` card grids
- Tooltips must also open on tap; touch targets ≥ 44px

## Map & Canvas Rendering

### Replay Canvas
- Radar 30% opacity, grayscale; background `--canvas`
- Players: 12px circles, CT `#5AA9FF` / T `#FFC23D` (read from the token at runtime with `getComputedStyle` rather than hard-coding)
- Selected player: violet glow ring; dead: faded ×; kills: mistake-red ×
- Names: Geist Mono 10px, light with dark outline

### Heatmaps
- Gradient: `transparent → violet(0.25) → lime(0.45) → warning(0.6) → mistake(0.8)`
- Gaussian KDE + blur(6px); static, never animated

## Key Rules
- Dark-mode only
- Tokens, not hex
- One lime CTA per screen
- Team and meaning colors are sacred
- Glass: `rgba(16,14,25,0.80) + backdrop-blur(12px)` for top bar, bottom nav, floating panels
- Respect `prefers-reduced-motion`
