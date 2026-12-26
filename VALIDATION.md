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
| Accessibility | Checked (source) | Native `button`, `select`, `label`, `details`; `aria-label` on icon buttons; `aria-pressed` on mute; `role="status"` polite toast and level note; `:focus-visible` 3px ring; focus moved to Resume / Play again / Start on screen changes; full keyboard play (move, look with Z/X, attack, talk, swap, pause, mute); `prefers-reduced-motion` removes UI transitions; targets 44px+ (icon buttons 44, buttons and select 48, touch buttons 64 and 88). **Not performed:** screen-reader session, rendered keyboard walk, forced-colors and 200% zoom. |
| Layout | Checked (source and geometry estimate) | Panel centring that cannot clip (`margin: auto`), menu art hidden under 560px height, HUD as a wrapping column, safe-area insets, no page scroll (`overflow: hidden`, `touch-action: none`). **Not performed:** rendered checks at 320, 390 and 1440. |
| Writing | Checked | Verb-first buttons ("Start adventure", "Play again", "Leave to menu", "Restart level"); one sentence of how to play beside the controls; sentence case; skipped-level and load-failure messages say what happened and what to do. |
| Typography | Checked (source) | 5 sizes (14, 16, 20, 28, clamp 40 to 56); weights 400/600/800; no all-caps or tracking above 0.04em (h1 is -0.02em); `text-wrap: balance/pretty`; tabular numbers in the HUD. **Not performed:** rendered wrapping. |
| Colors | Checked (computed from tokens) | Contrast computed from declared hex pairs by `test/scratch/verify.mjs` (table below). The HUD overlay was computed over pure white, the worst case for its alpha; any other sky colour gives more contrast. **Not performed:** contrast measured in a browser. |
| UI | Checked (source) | Hover gated by `(hover: hover)`, press scale 0.96 over 150ms, exact transition properties, no border plus shadow on one surface, no nested cards, disabled and loading state on Start. **Not performed:** watching motion slowed down in a browser. |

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

## 4. Verification commands and results

All run on the final source. TMPDIR pointed at tmpfs because the disk was full.

| Command | Result |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit -p .` (same as `npm run typecheck`) | exit 0, no errors |
| `node tools/build.mjs` (the bundling step of `npm run build`) | exit 0; `dist/assets/game.js` 596.1 KiB, `game.css` 8.1 KiB, 4 level files copied |
| `node tools/validate-level.mjs levels/<each>.json` and `dist/levels/<each>.json` | `ok` for index, greenhollow, sunreach, frostmere |
| `node tools/validate-level.mjs` on a broken file (`coins: 99`, fields missing) | names 13 problems, exit 1 |
| Headless gameplay suite (`test/scratch/headless.ts`, bundled for Node, real `Game` class with a stub renderer) | **44 PASS, 0 FAIL** |
| WebP check (`test/scratch/verify.mjs`, a separate VP8L decoder) | `cover.webp` 1280x800, 103,536 bytes, all 1,024,000 pixels match the render |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **Did not run.** Without `IMD_PLAYWRIGHT` it reports Playwright not found. With `IMD_PLAYWRIGHT` set it exits 2: Chromium fails to launch, `libglib-2.0.so.0: cannot open shared object file`. |
| Playwright play test (`test/scratch/play.mjs`) | **Did not run**, same Chromium launch failure |

What the headless suite covers on the real game code:

- For each level: villagers, beacons and the spawn point are on land; all coins are placed on land;
  every villager, beacon and coin can be reached on foot (flood fill).
- Movement from input.
- Coin pickup is counted, reported to `PlayToEarn.coin()` and paid only once.
- The talk prompt appears near a villager, and the guide points at the delivery target.
- All four task types: deliver, gather (6 glowshards spawn on land, return to the giver), beacon
  (prompt, lighting) and defeat progress.
- Talking to a villager again does not pay a second time.
- The sword and the sling each defeat a thornling.
- Danger rises over time (2 to 4); standing still loses after 149 simulated seconds.
- `end()` is reported exactly once per round: on losing, not again on leaving after the end, and on
  leaving mid-round. A restart reports `start()` again.
- Finishing every task wins.
- Every level pays at most 1000.

Not performed, because no browser could run here: rendered first screen at 320, 390 and 1440,
console and resource errors in a real page, frame rate, real WebGL output, keyboard focus walk,
touch on a device, and audio playback. The cover image is a software render of the real scene
graph (same geometry, colours, lights and fog, without shadows or text labels), not a WebGL
screenshot.

## 5. Completion

**Incomplete: the required browser checks could not run.** The game, levels, validator, docs,
cover and the `dist/` export are built and checked as far as this machine allows: typecheck, build,
level validation, 44 headless gameplay checks and the WebP decode all pass. The design probe and
every rendered, browser or touch check remain unperformed because the machine's Chromium cannot
start (missing `libglib-2.0.so.0`) and the full disk leaves no room to install one. These are the
first checks to run on a machine with a working browser.
