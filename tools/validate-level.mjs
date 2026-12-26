#!/usr/bin/env node
// Usage: node tools/validate-level.mjs levels/<id>.json
// Prints "ok" and exits 0, or names each problem and exits 1. Uses the same rules as the game.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { validateLevel, validateIndex } from '../src/levelRules.js';

const file = process.argv[2];
if (!file) {
  console.error('usage: node tools/validate-level.mjs levels/<id>.json');
  process.exit(1);
}
let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (err) {
  console.error(`${file}: cannot read JSON: ${err.message}`);
  process.exit(1);
}
const name = basename(file, '.json');
const errors = name === 'index' ? validateIndex(data) : validateLevel(data, name);
if (errors.length) {
  for (const e of errors) console.error(`${file}: ${e}`);
  process.exit(1);
}
console.log('ok');
