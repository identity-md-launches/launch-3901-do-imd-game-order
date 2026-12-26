# Shardvale design system

Source of truth: `src/style.css` (tokens on `:root` and all component classes), markup in
`index.html`, 3D colours in `src/world.ts` (`PALETTES`) and `src/game.ts`.

## Overview

Shardvale is a game for all ages played full screen on phones and desktops. The 3D scene owns the
whole window; interface chrome is a small set of dark, rounded, solid panels and chips that sit on
top of a bright low-poly world. Hierarchy is carried by size and weight, never by capitals or
letter-spacing. Screens (menu, pause, end) are one centred panel each; play shows only the HUD.
One gold accent marks the main action and the current goal.

## Colors

All UI colours are CSS custom properties in `src/style.css` `:root`, written in hex / `rgb()`.

| Token | Value | Use |
| --- | --- | --- |
| `--color-bg` | `#14202c` | Page background, bottom of the menu gradient |
| `--color-surface` | `#1d2b3a` | Panels (menu, pause, end), toast |
| `--color-surface-raised` | `#2a3d51` | Secondary buttons, select, result tiles |
| `--color-overlay` | `rgb(20 32 44 / 0.86)` | HUD chips, guide, task panel, icon buttons over the scene |
| `--color-text` | `#f4f1ea` | Body and heading text |
| `--color-text-muted` | `#b9c4cf` | Labels, notes, task progress |
| `--color-accent` | `#f5c542` | Primary button, interaction prompt, guide arrow, ready Talk button |
| `--color-accent-hover` | `#ffd766` | Primary button hover |
| `--color-on-accent` | `#1a1406` | Text on accent |
| `--color-focus` | `#7ff0ff` | Focus ring (`:focus-visible`, 3px outline) |
| `--color-border-control` | `#8197ad` | Select border |
| `--color-health` | `#4cd964` | Health bar |
| `--color-danger` | `#ff6b7d` | Health bar under 30% |
| `--color-done` | `#4cd964` | Finished task marker |

One-off values: menu gradient top `#2b4a66` (`#menu`), secondary button hover `#36506a`, health bar
track `#3a2a30`, open-task marker `#4c6680`, touch attack button `#b8404f`.
Measured contrast for these pairs is listed in `VALIDATION.md`.

3D palettes (`src/world.ts` `PALETTES`) per biome: sky/fog, water, sand, low and high grass, rock,
peak, leaves, trunk. Gameplay colours in `src/game.ts`: coins `#f5c542`, glowshards `#7ff0ff`,
hearts `#e8455a`, villager markers gold `#ffd23f` (has a task) and green `#4cd964` (come back).
Coins share the UI accent and glowshards share the focus colour on purpose.

## Typography

- Family: `--font-ui` system stack (`system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`). No web fonts are loaded.
- Weights: 400 body, 600 labels and buttons, 800 headings and result numbers.
- Scale (5 sizes): `--text-sm` 14px (HUD, notes, labels), `--text-md` 16px (body, toast, prompt),
  `--text-lg` 20px (lead line, primary button, result values), `--text-xl` 28px (h2),
  `--text-display` `clamp(40px, 10vw, 56px)` (h1, letter-spacing -0.02em).
- Line height 1.45 for text, 1.1 for headings; headings use `text-wrap: balance`, paragraphs `pretty`.
- Numbers in the HUD and results use `.num` (`font-variant-numeric: tabular-nums`).
- Sentence case everywhere; no all-caps labels.

## Layout

- Spacing tokens `--space-1..6`: 4, 8, 12, 16, 24, 32px.
- Screens (`.screen`) are fixed, full-window grids with 16px padding plus safe-area insets and
  `overflow-y: auto`; the `.panel` is centred with `margin: auto` so a tall panel scrolls instead of
  being cut at the top. Panel width `min(100%, 440px)`, padding 24px, 16px gap.
- The menu art hides below 560px of height so Start stays on the first screen on landscape phones.
- HUD (`#hud`): a top row with a left column (`.hud-col`: stats chips, guide, task list) and the
  icon buttons on the right. Chips wrap; under 720px wide the health bar shrinks to 48px and chips
  tighten. The task list (`details`) starts open from 720px wide, closed below.
- Toast sits bottom-centre (96px up; 256px up when touch controls show); the interaction prompt is
  bottom-centre (32px; 196px with touch controls).
- Touch controls (`#touch`) appear only with a touch pointer: 128px stick bottom-left, Talk / Swap
  (64px) and Attack (88px) bottom-right, all inside safe-area insets.
- Page never scrolls: `html, body { overflow: hidden }`, canvas `touch-action: none`.

## Elevation & Depth

Flat. Only `.panel` has a shadow (`--shadow-panel: 0 12px 40px rgb(0 0 0 / 0.35)`), and it has no
border. HUD elements separate from the scene by their solid dark overlay colour, not shadows.
Stacking: canvas, HUD (z 5), touch controls (z 6), screens (z 10).

## Shapes

Radii `--radius-sm` 8px (chips, select, weapon chip), `--radius-md` 12px (buttons, icon buttons,
task panel, toast, result tiles, menu art), `--radius-lg` 20px (panels). Pills (999px) for the guide
and prompt; circles for touch buttons and the stick.

## Components

- Buttons (`.btn`, `.btn.primary`; `index.html`): 48px tall, 600 weight. Primary uses the accent;
  one primary per screen. Hover only with `(hover: hover)`; press scales to 0.96 over 150ms with
  `--ease-out`; disabled at 60% opacity. Transitions name exact properties.
- Icon buttons (`.icon-btn`): 44x44, stroke icons at 24px, `aria-label` names; mute uses
  `aria-pressed` and swaps the wave for a cross.
- Field (`.field`): visible `label`, native `select` 48px tall, a polite live note under it.
- HUD chip (`.chip`): label in muted text plus a tabular number.
- Guide (`.guide`): rotating arrow plus "goal, distance". Task list (`.task-panel` with
  `.task.open|active|ready|done`): status shown by text (progress) and a coloured start border.
- Toast (`.toast`, `role="status"`): fades and slides 6px over 200ms; motion is removed under
  `prefers-reduced-motion`.
- Results (`.results`): two-column `dl` of tiles.

## Do's and Don'ts

- Do start a new screen from `section.screen > .panel`, with one `.btn.primary` and the rest `.btn`.
- Do use the tokens; add a role token before adding a raw colour.
- Do keep state readable without colour (task progress text, aria labels).
- Don't add borders to shadowed panels, nest panels, or use all-caps or tracked labels.
- Don't add a sixth type size; pick from the five.
- Recipe for another screen: copy `#pause` in `index.html`, give it an `h2` and `.actions`, and show
  it through `show()` in `src/main.ts`.
