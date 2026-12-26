# Validation record

Worker's own report for the Shardvale build. It is not an independent certification.

## 1. Scope and assumptions

- Product: one static browser game (menu, play HUD, pause, end screens) exported to `dist/`.
- Stack: TypeScript + three.js, bundled by esbuild (`esbuild-wasm`) through `tools/build.mjs`.
  Vite, the usual default, was not used. The build machine's disk was full (0 bytes free on the
  volume), so the toolchain had to fit in a 64 MB tmpfs mounted `noexec`. That rules out native
  binaries (Vite's rolldown, native esbuild, TypeScript 7), so the pure-JS TypeScript 5.9.3 and
  esbuild-wasm 0.28.2 were used instead.
- Inferred choices: game name "Shardvale"; island setting with villagers, thornlings, sword and
  sling; win by finishing every task, lose at zero health; three levels paying at most 800, 900
  and 1000.
- Exclusions: no theming, localisation, wallet code or network requests (the only fetches are the
  game's own `./levels/*.json`).

## 2. Coverage (Better Interface, six domains)

| Domain | Status | What was checked |
| --- | --- | --- |
| Accessibility | Checked (source) | Native `button`, `select`, `label`, `details`; `aria-label` on icon buttons; `aria-pressed` on mute; `role="status"` polite toast and level note; `:focus-visible` 3px ring; focus moved to Resume / Play again / Start on screen changes; full keyboard play (move, look with Z/X, attack, talk, swap, pause, mute); `prefers-reduced-motion` removes UI transitions; targets 44px+ (icon buttons 44, buttons and select 48, touch buttons 64 and 88). Focus ring on Play again seen in the browser. **Not performed:** screen-reader session, full keyboard focus walk, forced-colors and 200% zoom. |
| Layout | Checked (source and browser) | Panel centring that cannot clip (`margin: auto`), menu art hidden under 560px height, HUD as a wrapping column, safe-area insets, no page scroll (`overflow: hidden`, `touch-action: none`). Rendered at 320, 390 and 1440 by the probe; play screens at 360, 390 and 1440 looked at, no horizontal overflow at 360 and 390. **Not performed:** short landscape phones in a browser. |
| Writing | Checked | Verb-first buttons ("Start adventure", "Play again", "Leave to menu", "Restart level"); one sentence of how to play beside the controls; sentence case; skipped-level and load-failure messages say what happened and what to do. |
| Typography | Checked (source and probe) | 5 sizes (14, 16, 20, 28, clamp 40 to 56); weights 400/600/800; no all-caps or tracking above 0.04em (h1 is -0.02em); `text-wrap: balance/pretty`; tabular numbers in the HUD. |
| Colors | Checked (computed from tokens) | Contrast computed from declared hex pairs by `test/scratch/verify.mjs` (table below). The HUD overlay was computed over pure white, the worst case for its alpha; any other sky colour gives more contrast. The probe's rendered contrast check of the first screen passes. |
| UI | Checked (source and probe) | Hover gated by `(hover: hover)`, press scale 0.96 over 150ms, exact transition properties, no border plus shadow on one surface, no nested cards, disabled and loading state on Start. **Not performed:** watching motion slowed down in a browser. |

Computed contrast (WCAG 2 formula, sRGB):

| Pair | Ratio |
| --- | --- |
| text `#f4f1ea` on surface `#1d2b3a` | 12.76:1 |
| muted `#b9c4cf` on surface `#1d2b3a` | 8.13:1 |
| muted on raised `#2a3d51` | 6.29:1 |
| text on raised `#2a3d51` | 9.88:1 |
| text on button hover `#36506a` | 7.41:1 |
| on-accent `#1a1406` on accent `#f5c542` | 11.29:1 |
| on-accent on accent hover `#ffd766` | 13.23:1 |
| text on menu gradient top `#2b4a66` | 8.19:1 |
| muted on HUD overlay over white | 6.05:1 |
| text on HUD overlay over white | 9.49:1 |
| text on attack button `#b8404f` | 4.79:1 |
| focus ring `#7ff0ff` on surface | 10.84:1 |
| select border `#8197ad` on surface (non-text, needs 3:1) | above 3:1 after the fix; the old `#4c6680` measured 2.41:1 |

## 3. Findings and fixes

| # | Severity | Location | Evidence | Fix | Recheck |
| --- | --- | --- | --- | --- | --- |
| 1 | High | `src/world.ts:100` | Headless reachability flood fill: in Sunreach the villager Yaro and a beacon, and in Frostmere a beacon, stood on islands that could not be reached on foot. Those rounds could not be won. | World generation now raises a land path from the village to every villager and beacon. | Flood fill passes on all three levels; all coins reachable. |
| 2 | Medium | `src/style.css:254`, `index.html` HUD | The stats chips wrap to about 110px at 360px wide, but the guide and task list were absolutely positioned at 96 and 140px, so they would overlap (worked out from chip widths). | The HUD is now a flowing column (`.hud-col`); chips tighten under 720px (`src/style.css:518`); the toast moved to bottom-centre (`:403`). | Source rechecked; rendered check not performed. |
| 3 | Medium | `src/style.css:120,130` | `.screen` used `place-items: center` with `overflow-y: auto`. On short landscape phones a taller panel would be cut off at the top. | `.panel { margin: auto }`, and the menu art is hidden under 560px of height. | Source rechecked. |
| 4 | Medium | `src/style.css:163` | Select border `#4c6680` measured 2.41:1 on the panel, under the 3:1 needed for a control boundary. | New token `--color-border-control: #8197ad`. | Recomputed: above 3:1. |
| 5 | Low | `src/main.ts:173` | On touch, the weapon chip in the bottom corner would sit under the touch buttons. | On touch the chip is hidden and the Swap button shows the current weapon, with an `aria-label`. | Source rechecked. |

Second round, from an independent review. Each was reproduced on the unchanged code first.

| # | Severity | Location | Evidence before | Fix | Recheck |
| --- | --- | --- | --- | --- | --- |
| 6 | High | `src/game.ts` `spawnShards` | Sunreach: two of Yaro's six glowshards lay 41.6 m and 28.8 m from the nearest spot the player can stand on. Over 40 random states, 23 of 520 Sunreach glowshards were out of reach (25 of 520 on the phone terrain). | `World.mapReach` flood-fills the ground the player can walk on, with obstacles; `pickupSpot` and `randomPickupSpot` only return spots inside it. The fallback uses the same check. | 0 out of reach on all levels and both terrains; count always complete. |
| 7 | Medium | `src/game.ts` `start` | One Greenhollow coin inside a rock was out of reach; 9 coins on the desktop terrain overlapped an obstacle. | Coins use the same helper: pushed clear of obstacles, then checked. | 0 out of reach, 0 overlapping. |
| 8 | Medium | `src/game.ts` `update`, `updateShots`, `attack` | Winning shot plus coin in one frame gave `start, task, end, coin`, 0 coins on the end screen and 1 in the HUD. Also found: a winning sword swing kept counting defeats after the end. | Pickups run before shots, and update, shots and the sword swing stop once the round is over. | `start, coin, task, end`; end screen and HUD agree. |
| 9 | Medium | `src/game.ts` `start` | After a loss at 151 s, Play again started thornlings at speed 3.648 instead of 3.2. | Counters are reset before the first spawns. | 3.2 on both rounds, also through the real Play again button. |
| 10 | Medium | `src/game.ts` `spawnEnemy` | Found while checking 6: with the player near each villager, about 2.4% of thornlings in Sunreach and Frostmere appeared on cut-off islands, where they fill the spawn cap that defeat tasks depend on. | Spawns use the same reach check. | 0 on all levels and both terrains. |

## 4. Verification commands and results

All run on the final source of the second round. The scratch scripts are not part of the delivery.

| Command | Result |
| --- | --- |
| `npm run build` (typecheck, then bundle) | exit 0; `dist/assets/game.js` 597.4 KiB, `game.css` 8.1 KiB, 4 level files copied |
| `node tools/validate-level.mjs levels/<each>.json` | `ok` for greenhollow, sunreach and frostmere |
| Reproduction script for findings 6 to 10 (real `Game` class in Node, stub renderer) | all four reported defects and finding 10 appear on the old source and are gone on the new one |
| Scripted walker (ordinary movement input, desktop and phone terrain) | wins all three levels with every coin and task: 50/50 and 6/6, 55/55 and 7/7, 60/60 and 8/8; one `start`, one `end`, and `end` is last |
| Fuzz: 60 crowded levels at sizes 120 to 400 | 4060 pickups, 0 missing or out of reach; villagers walled off in some, see limitations |
| Standing still in Greenhollow, 24 seeds, old and new source | same spread: lost after 34 to 192 s, median 105 s |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | all 16 checks pass at 320, 390 and 1440 |
| Playwright play test of `dist/` (headless Chromium, software WebGL) | 1440x900: start, move with W, win with a Space shot, end screen, Play again; Sunreach: Yaro's six glowshards in reach. 360x740 and 390x844 touch emulation: Start, stick, swap, attack. No console or resource errors. |

The walker takes thornlings out of the way except those a defeat task needs, so it proves that the
ground, coins and tasks can be completed, not that the fights are easy. Browser libraries missing on
the build machine were unpacked into a temporary directory outside the repository.

The first round's 44 headless checks (talk prompt, both weapons, all task types, pay once, `end()`
once per round, leaving mid-round) passed on that round's source. That script no longer exists and
was not rerun; the checks above cover most of the same ground.

## 5. Limitations

- Not performed: a physical phone, frame rate on a real graphics card, audio playback by ear, and
  the accessibility checks listed in section 2.
- A custom level may be valid and still crowd a villager in: with 200 rocks and 400 trees, fuzzing
  walled off villagers at sizes 120 and 160, not at 200, and not at 120 with 40 rocks and 100 trees.
  `LEVELS.md` gives the advice; the validator does not check it. Shipped levels are not affected.
- `cover.webp` is a software render of the real scene (same geometry, colours, lights and fog,
  without shadows or text labels), not a WebGL screenshot.
