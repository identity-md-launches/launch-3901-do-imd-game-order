// Production build: bundles src/main.ts with esbuild and writes a static site to dist/.
// Copies index.html, public/ and levels/ next to it. All URLs stay relative.
import { build } from 'esbuild-wasm';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';

const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/assets`, { recursive: true });
const result = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  outdir: `${out}/assets`,
  entryNames: 'game',
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
});
const html = readFileSync('index.html', 'utf8')
  .replace('<script type="module" src="./src/main.ts"></script>', '<script type="module" src="./assets/game.js"></script>')
  .replace('<!-- css -->', '<link rel="stylesheet" href="./assets/game.css" />');
writeFileSync(`${out}/index.html`, html);
cpSync('public', out, { recursive: true });
cpSync('levels', `${out}/levels`, { recursive: true });
for (const [f, o] of Object.entries(result.metafile.outputs)) console.log(`${f}  ${(o.bytes / 1024).toFixed(1)} KiB`);
console.log(`levels: ${readdirSync(`${out}/levels`).join(', ')}`);
