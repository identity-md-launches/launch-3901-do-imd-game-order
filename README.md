# Shardvale

A low-poly open world adventure for the browser. Roam an island, help the villagers with their
tasks, grab the coins lying around and hold off the thornlings with a sword and a sling. Finish every
villager's task to win; run out of health and the round is lost. Danger rises the longer you play
and the more tasks you finish.

The published site is the static export in `dist/` (open `dist/index.html` through any static file
server; all paths are relative, so it also works from a sub-folder or gateway path).

## Controls

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move | W A S D or arrow keys | Left stick |
| Look around | Drag with the mouse, or Z and X | Drag on the scene |
| Attack | Click the scene, Space or J | Attack button |
| Swap sword and sling | Q, 1 or 2 | Sword/Sling button |
| Talk or light a beacon | E or Enter when the prompt shows | Talk button (gold when something is near) |
| Pause | Esc or P, or the pause button | Pause button |
| Sound on/off | M or the speaker button | Speaker button |

The sword hits everything in a short arc in front of you; the sling fires stones and aims at the
nearest thornling ahead. The gold arrow under the stats points to the nearest goal.

## Goal, score and rounds

- Talk to villagers with a gold diamond over their head to get a task. A green diamond means
  "come back to me". Task types: gather glowshards, defeat thornlings, deliver a parcel, light a beacon.
- Score: 10 per coin, 50 per task, 5 per thornling defeated, plus 100 and your remaining health when
  you win. The best score for each level is kept in this browser (`localStorage`).
- Coins and tasks for the round are shown in play and on the end screen.

## Play to earn hooks

The game holds no money and no address. It only reports events to an object the arcade may put on
the page: `window.PlayToEarn?.start()` when a round starts (also on restart), `.coin()` for each coin
collected, `.task()` for each task finished, and `.end()` once when a round ends (won, lost or left
for the menu). Without that object the game plays the same. Every level pays at most
`coins x 10 + tasks x 50 <= 1000`, checked by the level validator.

## Levels

Three levels ship in `levels/`: Greenhollow Isle, Sunreach Dunes and Frostmere Peaks. Levels are
JSON data; see [LEVELS.md](LEVELS.md) for every field and `tools/validate-level.mjs` to check one.

## Install, preview and rebuild

Requires Node 18 or newer.

```sh
npm ci                 # install three, typescript, esbuild-wasm, @types/three
npm run typecheck      # tsc --noEmit
npm run build          # typecheck, then bundle src/ into dist/ and copy public/ and levels/
npm run preview        # serve dist/ on http://localhost:4173 (Ctrl+C to stop)
node tools/validate-level.mjs levels/greenhollow.json
```

The bundler is esbuild (the portable `esbuild-wasm` build) driven by `tools/build.mjs`, which
writes `dist/index.html`, `dist/assets/game.js`, `dist/assets/game.css`, `dist/levels/*.json`,
`dist/favicon.svg` and `dist/cover.webp`. Commit `dist/` after rebuilding: the publisher serves it
as is.

## Project layout

| Path | What it holds |
| --- | --- |
| `index.html` | Page shell, screens and HUD markup, share tags |
| `src/main.ts` | Screens, HUD, keyboard, mouse and touch input |
| `src/game.ts` | The round: player, weapons, enemies, villagers, tasks, coins, camera |
| `src/world.ts` | Seeded low-poly island: terrain, water, trees, rocks, collisions |
| `src/audio.ts` | Sound effects synthesised with Web Audio; mute is remembered |
| `src/level.ts`, `src/levelRules.js` | Level types, loading, and the shared validation rules |
| `src/style.css` | Design tokens and all styles (see [DESIGN.md](DESIGN.md)) |
| `levels/` | Level data |
| `public/` | `favicon.svg` and `cover.webp` (1280x800 shot of the game in play) |
| `tools/` | Build, preview and level validator scripts |

## Checks run and limitations

See [VALIDATION.md](VALIDATION.md) for the exact commands and results. In short: typecheck and
production build pass; all level files validate; a scripted walker that uses ordinary movement
collects every coin, finishes every task and wins all three levels, on both the desktop and the
phone version of the terrain. The built site was played in headless Chromium at 1440, 390 and 360 px
wide without console errors, and the design probe passes. Not performed: tests on a physical phone,
frame rate on a real graphics card, and a screen-reader session.

## License

MIT, see [LICENSE](LICENSE). All code, art (generated geometry), sounds (synthesised) and level
content are original to this project.
