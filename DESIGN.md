# CS2 Analyst — Design System (Violet Lime)

> Paleta **Violet Lime (Esport Neon)** wybrana przez właściciela projektu 12.10.2026.
> Styl **A „Studio taktyczne”** wybrany 23.12.2026: układ ekranów, zwijanie i teksty opisuje `docs/zespol/styl/STYL.md` (ważniejszy, gdy coś się różni). Ten plik to kolory, litery i klocki.
> Tokeny: `src/styles/globals.css`. Klocki: `src/components/studio/` (ekrany) i `src/components/ui/` (podstawowe), nawigacja: `src/components/layout/`.

## 1. Visual Theme & Atmosphere

An **esport neon interface**: near-black violet-tinted surfaces, data glowing out of the dark in two signal colors — **violet** for structure and interaction, **lime** for the one thing that matters most on a screen (the main CTA, the best number, the "do this next" advice). It should feel like a broadcast overlay of a CS2 major, not a generic SaaS dashboard, while staying readable enough for a casual FACEIT player on a phone.

**Key Characteristics:**
- Dark-mode only: `#08070D` page, `#100E19` panel, `#181528` raised panel
- Two accents with distinct jobs: violet `#9B6BFF` (interactive, active, focus), lime `#C6FF3D` (primary CTA, highlights, "best")
- Fonts: **Chakra Petch** (headings, angular esport feel) + **Geist** (body) + **Geist Mono** (every number)
- Game colors with fixed meaning: CT `#5AA9FF`, T `#FFC23D`, mistake `#FF4D6A`, good decision `#3DF5A0`, warning `#FFB020`
- Violet-tinted hairlines `rgba(190,160,255,0.12)` instead of white borders
- Flat: one surface split by hairlines, small radius (4–8px), no shadows or glows on cards and buttons, no frame inside a frame
- Dense: numbers first, explanations under the (i) (`InfoPopover`)
- **Mobile first-class:** every screen works from 360 px with no horizontal page scroll

## 2. Color Palette & Roles

Token names match `src/styles/globals.css`. Values are the Violet Lime targets.

### Background Surfaces
| Token | Value | Use |
|---|---|---|
| `--canvas` | `#08070D` | Page background |
| `--surface-1` | `#100E19` | Panels, cards, sidebar |
| `--surface-2` | `#181528` | Inputs, hovered table rows, dropdowns, popovers |
| `--surface-3` | `#211C36` | Hover / selected rows |
| `--surface-4` | `#2A2442` | Tracks (progress, scrubber) |

### Text
| Token | Value | Contrast on `#100E19` | Use |
|---|---|---|---|
| `--text-primary` | `#F3F0FF` | 17:1 | Headlines, key numbers, names |
| `--text-secondary` | `#B9B2D6` | 9.5:1 | Body, descriptions |
| `--text-tertiary` | `#8A83A8` | 5.4:1 | Metadata, timestamps, labels |
| `--text-disabled` | `#7A7399` | 4.3:1 | Disabled, separators; never content or placeholders |

### Accents
| Token | Value | Use |
|---|---|---|
| `--accent` | `#9B6BFF` | Violet: links, active nav, selected tab, focus, secondary-weight buttons |
| `--accent-hover` | `#B08CFF` | Violet hover |
| `--accent-active` | `#8150F0` | Violet pressed |
| `--accent-muted` | `rgba(155,107,255,0.15)` | Selected row / badge background |
| `--accent-glow` | `rgba(155,107,255,0.35)` | Selected replay player |
| `--accent-2` (new) | `#C6FF3D` | Lime: the primary CTA of a screen, "best" value, top advice |
| `--accent-2-hover` (new) | `#D6FF73` | Lime hover |
| `--accent-2-muted` (new) | `rgba(198,255,61,0.14)` | Lime badge background |

Text on violet or lime fills is dark `#08070D` (5.7:1 on violet, 17:1 on lime). White on violet is only 3.5:1 — don't.

### Game-Native & Meaning Colors (fixed — never reuse for decoration)
| Token | Value | Meaning |
|---|---|---|
| `--ct-blue` | `#5AA9FF` | Counter-Terrorist |
| `--ct-blue-muted` | `rgba(90,169,255,0.15)` | CT tint |
| `--t-gold` | `#FFC23D` | Terrorist |
| `--t-gold-muted` | `rgba(255,194,61,0.15)` | T tint |
| `--mistake` (new) / `--error` / `--kill-red` | `#FF4D6A` | Detected mistake, loss, kill marker, error |
| `--mistake-muted` / `--error-muted` / `--kill-red-muted` | `rgba(255,77,106,0.15)` | Mistake background |
| `--good` (new) / `--success` | `#3DF5A0` | Good decision, win, positive trend |
| `--good-muted` / `--success-muted` | `rgba(61,245,160,0.15)` | Good background |
| `--warning` | `#FFB020` | Warning, force buy, medium-severity finding |
| `--warning-muted` | `rgba(255,176,32,0.15)` | Warning background |
| `--info` | `#4DE1FF` | Informational badges, utility stats |
| `--info-muted` | `rgba(77,225,255,0.15)` | Info background |
| `--death-gray` | `#6E6890` | Dead / eliminated player |
| `--headshot-gold` | `#C6FF3D` | Headshot indicator (lime = exceptional) |
| `--flash-white` | `#F3F0FF` | Flash-assisted kill |

### Grenade Colors
| Token | Value |
|---|---|
| `--smoke` | `#A9A3C4` |
| `--molotov` | `#FF7A33` |
| `--flash` | `#FFF27A` |
| `--he` | `#FF4D6A` |
| `--decoy` | `#9B6BFF` |

### Borders
| Token | Value |
|---|---|
| `--border` | `rgba(190,160,255,0.12)` |
| `--border-hover` | `rgba(190,160,255,0.22)` |
| `--border-active` | `rgba(155,107,255,0.55)` |
| `--divider` | `rgba(190,160,255,0.06)` |

### Overlay
- **Overlay**: `rgba(4,3,8,0.80)` — modal backdrops
- **Glass**: `rgba(16,14,25,0.80)` + `backdrop-filter: blur(12px)` — floating panels, top bar, mobile bottom nav

### Finding Severity (report, session S10)
| Severity | Color | Tag |
|---|---|---|
| High | `--mistake` | filled `--mistake-muted`, text `--mistake` |
| Medium | `--warning` | filled `--warning-muted`, text `--warning` |
| Low / tip | `--accent` | filled `--accent-muted`, text `--accent` |
| Good play | `--good` | filled `--good-muted`, text `--good` |

Severity is never color-only: every tag also has a text label or icon.

## 3. Typography Rules

### Font Family
- **Display / headings**: `Chakra Petch` (600/700), via `next/font/google`, CSS var `--font-display`
- **Body**: `Geist`, via `geist/font/sans` (already loaded), fallbacks `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
- **Numbers**: `Geist Mono`, via `geist/font/mono` (already loaded), fallbacks `"SF Mono", "Roboto Mono", monospace`

Chakra Petch must load with `latin-ext` subset (Polish diacritics).

### Hierarchy

| Role | Font | Size | Weight | Notes |
|------|------|------|--------|-------|
| Display (landing) | Chakra Petch | 56 / 36px | 700 | |
| Screen title (`PageHeader`, `StudioHeader`) | Chakra Petch | 26 / 20px | 700 | uppercase, 0.04em |
| Section (`SectionTitle`) | Chakra Petch | 16px | 600 | uppercase, 0.06em |
| Panel / card title (`Panel`, `CardHeader`) | Chakra Petch | 14px | 600 | uppercase, 0.08em |
| Body | Geist | 14px | 400 | |
| Small | Geist | 13px | 400 | secondary lines |
| Label (`label-overline`, table header) | Chakra Petch | 12px | 600 | uppercase, 0.8px |
| Stat number (`stat-number`) | Geist Mono | 28 / 24px | 700 | 18px for long values |
| Stat small | Geist Mono | 16px | 600 | |

### Principles
- **Every number is Geist Mono** (stats, scores, ticks, money, times, percentages) with `tabular-nums`
- Chakra Petch only for headings and short labels — never for paragraphs or numbers
- Nothing below 12px; text to read is 13–14px
- Weight ladder: 400 reading → 500 emphasis → 600 headings → 700 display/stats

## 4. Component Stylings

### Buttons
| Variant | Look | Use |
|---|---|---|
| **cta** (lime) | `--accent-2`, text `--on-accent` | One per screen |
| **primary** (violet) | `--accent`, text `--on-accent` | Other main actions |
| **secondary** | `1px solid var(--border-hover)`, no fill | Neutral actions |
| **ghost** | text only | Toolbars |
| **danger** | `1px solid var(--mistake-muted)`, text `--mistake` | Delete, unlink |

Height 36px (`sm` 32, `lg` 44), at least 44px on touch; radius 6px; hover changes the fill only. The way into the 2D replay is always `ReplayLink`, never a button of your own.

### Cards, headers, empty states
- A new screen uses `Studio` + `Panel` (STYL.md §1–2), not a grid of cards. `Card` stays for screens not rebuilt yet and for real tiles.
- **Card**: `--surface-1`, `1px solid var(--border)`, radius 6px, padding 16px, no shadow. Its border reacts to the pointer only when the card is inside a link. Full-bleed content: `p-0`.
- **PageHeader**: one row (back arrow, title, (i), eyebrow, actions). `description` as a string goes under the (i); other content (score, date, links) stays visible, so pass facts as nodes. `CardHeader` and `EmptyState` follow the same rule.
- **StatCard**: small label, big mono number, comparison (`trend`, `hint`) beside it. `highlight` = lime number, one per screen. `accentColor` = a small square by the label, only for a colour with a meaning.
- **EmptyState**: one row with one sentence and one action; no frame inside a card.

### Inputs
- `--surface-2`, `1px solid var(--border-hover)`, radius 6px, placeholder `--text-tertiary`; focus: violet border
- Checkbox: 20px box, checked fill `--accent-2` with dark check

### Focus
- One ring for everything, from `globals.css`: `2px solid var(--accent)`, offset 2px. Don't switch it off; use a negative offset where a scroll box would clip it.

### Tables
- `<div className="table-scroll"><table className="data-table">`: hairlines, 12px header without a fill, 32px rows with a mouse and 44px on touch, hover `--surface-2`
- The name column is sticky, opaque and ends with a hairline on phones; the page itself never scrolls sideways
- Positive stats `--good`, negative `--mistake`, neutral `--text-secondary`; CT / T by colour of the number or a small badge

### Navigation
- **Sidebar (≥1024px)**: `--surface-1`, width `240px` (collapsible to `64px`), border-right `--border`. Expandable categories (header: category icon, Chakra Petch uppercase label, chevron; active category icon lime; items indented under a 1px `--border` guide line): **Mecze**, **Rozwój**, **Mapa i taktyka**, **Gracze**, **Drużyna**, **Pro i plan**. Open state is remembered; the current screen's category opens by itself; a closed category holding the current screen shows a lime dot. Collapsed (64px) shows every screen icon, categories separated by a line. The mobile drawer uses the same categories. Item padding `8px 12px`, radius `6px`; active `--accent-muted` bg + `--accent` text + 2px violet left bar; icons 18px.
- **Top bar**: glass, height `56px`, sticky, border-bottom `--border`
- **Mobile (<768px)**: bottom bar (glass, `64px` + safe-area inset) with 4–5 main destinations and a "Więcej" drawer for the rest; sidebar hidden

### Badges / Tags
- Radius 4px, padding `2px 6px`, Geist 12px/600
- Muted bg + bright text of the role color (win `--good`, loss `--mistake`, CT, T, severity)

### Tooltips
- `InfoPopover`: `--surface-2`, `1px solid var(--border-hover)`, `--shadow-md`, 13px `--text-primary`
- On touch devices tooltips must also open on tap

### Toast / Progress (S2)
- Toast: `--surface-2`, left bar in role color, bottom-center on mobile, bottom-right on desktop
- Progress: 4px, track `--surface-4`, fill `--accent` (analysis queue), `--accent-2` when complete

## 5. Layout Principles

### Spacing Scale
`4 · 8 · 12 · 16 · 20 · 24 · 32 · 48 · 64` px

### Grid
- Dashboard: `grid-template-columns: 240px 1fr` from 1024px
- Content max-width `1440px`, padding `0 32px` desktop, `0 16px` mobile
- Card grid: `repeat(auto-fill, minmax(min(320px, 100%), 1fr))`, gap `16px`
- Stat row: 4 columns desktop, 2 tablet, 2 mobile (1 below 360px)

### Responsive Breakpoints
- **Desktop** ≥1280px — full sidebar, 4-column stats
- **Laptop** 1024–1279px — collapsible sidebar
- **Tablet** 768–1023px — no sidebar, top bar with drawer, 2-column stats
- **Mobile** 360–767px — bottom nav, single column, stacked cards
- Test every screen at **360px**; no horizontal page scroll is a hard requirement

## 6. Depth & Elevation

- Surfaces are flat: hairlines (`--border`), never shadows. Radius: `rounded-sm` 4px, `rounded-md` / `rounded-lg` 6px, `rounded-xl` / `rounded-2xl` 8px.
- Shadows only for what floats: `--shadow-md` popovers and toasts, `--shadow-lg` / `--shadow-xl` dialogs and drawers.

## 7. Map & Replay Specific

### 2D Replay Canvas
- Background `--canvas`; radar image desaturated, ~30% opacity
- Player dots: 12px circles, CT `#5AA9FF` / T `#FFC23D` fill, 1px `#F3F0FF` outline
- Selected player: 14px + pulsing violet glow ring
- FOV cone (S10): team color at 12% alpha, 90° wide
- Death ×: `--mistake`, 16px
- Mistake marker on the timeline (S10): `--mistake` tick; good-play marker `--good`
- Names: Geist Mono 10px, `#F3F0FF` with dark outline
- Grenades: 2px dashed trajectories in grenade colors; smoke radial `rgba(169,163,196,0.3)`, molotov polygon `rgba(255,122,51,0.25)`
- Planted bomb: pulsing `--t-gold`
- Timeline scrubber: fill `--accent` on `--surface-4` track; thumb ≥ 24px on touch
- Controls are touch-friendly (S5): play/pause, speed, round picker usable with a thumb at 360px

### Heatmaps
- Gradient: `transparent → rgba(155,107,255,0.25) → rgba(198,255,61,0.45) → rgba(255,176,32,0.6) → rgba(255,77,106,0.8)`
- Canvas + Gaussian blur; radar grayscale at 50%
- Static — never animated

### Homepage Hero (S3)
- Canvas of neon soldier silhouettes (CT: helmet, backpack, M4; T: balaclava, AK) running map routes with a glowing trail in CT/T colors over a violet grid
- Pauses when the tab is hidden; static frame under `prefers-reduced-motion`

## 8. Do's and Don'ts

### Do
- ✅ Geist Mono for ALL numbers
- ✅ One lime CTA per screen; violet for everything else interactive
- ✅ Keep CT/T/mistake/good colors for their meaning only
- ✅ WCAG AA (4.5:1) for body text; dark text on violet and lime fills
- ✅ 150ms ease-out hovers, 200ms reveals; respect `prefers-reduced-motion`
- ✅ Empty states: one sentence, one action
- ✅ Skeletons shaped like the final layout
- ✅ Check every screen at 360px

### Don't
- ❌ No light theme
- ❌ No hard-coded hex in components — use tokens
- ❌ No white text on violet fills
- ❌ No lime for decoration or large areas — it loses its "look here" meaning
- ❌ No color-only meaning — add text or an icon
- ❌ No text under 12px
- ❌ No shadows, glows, coloured top bars or frames inside frames
- ❌ No animated heatmaps
- ❌ No horizontal page scroll on mobile

## 9. Agent Prompt Guide

### Quick Token Reference
```css
--canvas: #08070D;
--surface-1: #100E19;
--surface-2: #181528;
--surface-3: #211C36;
--surface-4: #2A2442;
--text-primary: #F3F0FF;
--text-secondary: #B9B2D6;
--text-tertiary: #8A83A8;
--accent: #9B6BFF;      /* violet */
--accent-2: #C6FF3D;    /* lime */
--ct-blue: #5AA9FF;
--t-gold: #FFC23D;
--mistake: #FF4D6A;
--good: #3DF5A0;
--warning: #FFB020;
--border: rgba(190,160,255,0.12);
```

### Ready-to-Use Prompts
- "Build a match scoreboard `Panel` in style A: CT/T row accents, Geist Mono stats (K/D/A, ADR, HLTV rating), horizontal scroll inside the card at 360px with a sticky name column."
- "Show the match's findings with `InsightList` and `RoundPreview`: number, title up to 5 words, rounds, 'pro X', advice under the (i)."
- "Design a mobile bottom navigation with 4 destinations and a 'Więcej' drawer, glass background, violet active state."
