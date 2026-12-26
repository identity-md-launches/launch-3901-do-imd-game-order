// Level rules shared by the game (src/level.ts) and tools/validate-level.mjs.
// Plain ES module with no dependencies so it runs in the browser and in Node.

export const BIOMES = ['meadow', 'dunes', 'frost'];
export const TASK_TYPES = ['gather', 'defeat', 'deliver', 'beacon'];
export const MAX_ROUND_PAYOUT = 1000;
export const COIN_VALUE = 10;
export const TASK_VALUE = 50;

const ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function num(errors, obj, key, min, max, where, integer = false) {
  const v = obj[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    errors.push(`${where}${key} must be a number from ${min} to ${max}`);
    return;
  }
  if (integer && !Number.isInteger(v)) errors.push(`${where}${key} must be a whole number`);
  if (v < min || v > max) errors.push(`${where}${key} is ${v}, allowed ${min} to ${max}`);
}

function str(errors, obj, key, min, max, where) {
  const v = obj[key];
  if (typeof v !== 'string') {
    errors.push(`${where}${key} must be text of ${min} to ${max} characters`);
    return;
  }
  const len = v.trim().length;
  if (len < min || v.length > max) errors.push(`${where}${key} must be ${min} to ${max} characters, it has ${v.length}`);
}

/**
 * Check one level object. Returns a list of problems; an empty list means the level is valid.
 * @param {unknown} level
 * @param {string} [expectedId] the id taken from the file name, when known
 * @returns {string[]}
 */
export function validateLevel(level, expectedId) {
  const errors = [];
  if (!isObj(level)) return ['the level must be a JSON object'];
  const L = /** @type {Record<string, any>} */ (level);

  const known = ['id', 'name', 'summary', 'seed', 'size', 'biome', 'hills', 'trees', 'rocks', 'playerHealth', 'coins', 'enemies', 'npcs', 'tasks'];
  for (const k of Object.keys(L)) if (!known.includes(k)) errors.push(`unknown field "${k}"`);

  if (typeof L.id !== 'string' || !ID_RE.test(L.id)) errors.push('id must be 2 to 32 characters of a-z, 0-9 and -, starting with a letter or digit');
  else if (expectedId && L.id !== expectedId) errors.push(`id "${L.id}" does not match the file name "${expectedId}"`);
  str(errors, L, 'name', 1, 40, '');
  str(errors, L, 'summary', 1, 120, '');
  num(errors, L, 'seed', 1, 999999, '', true);
  num(errors, L, 'size', 120, 400, '', true);
  if (!BIOMES.includes(L.biome)) errors.push(`biome must be one of ${BIOMES.join(', ')}`);
  num(errors, L, 'hills', 0, 1, '');
  num(errors, L, 'trees', 0, 400, '', true);
  num(errors, L, 'rocks', 0, 200, '', true);
  num(errors, L, 'playerHealth', 50, 200, '', true);
  num(errors, L, 'coins', 10, 60, '', true);

  if (!isObj(L.enemies)) errors.push('enemies must be an object');
  else {
    const E = L.enemies;
    const w = 'enemies.';
    for (const k of Object.keys(E)) if (!['start', 'max', 'spawnEvery', 'speed', 'health', 'damage', 'rampEvery'].includes(k)) errors.push(`unknown field "enemies.${k}"`);
    num(errors, E, 'start', 0, 20, w, true);
    num(errors, E, 'max', 4, 40, w, true);
    num(errors, E, 'spawnEvery', 2, 30, w);
    num(errors, E, 'speed', 1, 8, w);
    num(errors, E, 'health', 1, 10, w, true);
    num(errors, E, 'damage', 1, 50, w, true);
    num(errors, E, 'rampEvery', 20, 180, w);
    if (typeof E.start === 'number' && typeof E.max === 'number' && E.start > E.max) errors.push('enemies.start must not be larger than enemies.max');
  }

  const half = typeof L.size === 'number' ? (L.size / 2) * 0.85 : 0;
  const inWorld = (obj, where) => {
    num(errors, obj, 'x', -half, half, where);
    num(errors, obj, 'z', -half, half, where);
  };

  const npcIds = new Set();
  if (!Array.isArray(L.npcs) || L.npcs.length < 1 || L.npcs.length > 10) errors.push('npcs must be a list of 1 to 10 villagers');
  else {
    L.npcs.forEach((n, i) => {
      const w = `npcs[${i}].`;
      if (!isObj(n)) {
        errors.push(`npcs[${i}] must be an object`);
        return;
      }
      for (const k of Object.keys(n)) if (!['id', 'name', 'x', 'z', 'color', 'line'].includes(k)) errors.push(`unknown field "${w}${k}"`);
      if (typeof n.id !== 'string' || !ID_RE.test(n.id)) errors.push(`${w}id must be 2 to 32 characters of a-z, 0-9 and -`);
      else if (npcIds.has(n.id)) errors.push(`${w}id "${n.id}" is used twice`);
      else npcIds.add(n.id);
      str(errors, n, 'name', 1, 20, w);
      str(errors, n, 'line', 1, 100, w);
      if (typeof n.color !== 'string' || !COLOR_RE.test(n.color)) errors.push(`${w}color must look like #a1b2c3`);
      inWorld(n, w);
    });
  }

  const givers = new Set();
  if (!Array.isArray(L.tasks) || L.tasks.length < 1 || L.tasks.length > 10) errors.push('tasks must be a list of 1 to 10 tasks');
  else {
    L.tasks.forEach((t, i) => {
      const w = `tasks[${i}].`;
      if (!isObj(t)) {
        errors.push(`tasks[${i}] must be an object`);
        return;
      }
      const allowed = ['type', 'giver', 'text'];
      if (t.type === 'gather' || t.type === 'defeat') allowed.push('count');
      if (t.type === 'deliver') allowed.push('to');
      if (t.type === 'beacon') allowed.push('x', 'z');
      for (const k of Object.keys(t)) if (!allowed.includes(k)) errors.push(`field "${w}${k}" is not used by a ${t.type} task`);
      if (!TASK_TYPES.includes(t.type)) errors.push(`${w}type must be one of ${TASK_TYPES.join(', ')}`);
      if (typeof t.giver !== 'string' || !npcIds.has(t.giver)) errors.push(`${w}giver must be the id of a villager in npcs`);
      else if (givers.has(t.giver)) errors.push(`${w}giver "${t.giver}" already gives a task; each villager gives one`);
      else givers.add(t.giver);
      str(errors, t, 'text', 1, 60, w);
      if (t.type === 'gather') num(errors, t, 'count', 1, 12, w, true);
      if (t.type === 'defeat') num(errors, t, 'count', 1, 30, w, true);
      if (t.type === 'deliver') {
        if (typeof t.to !== 'string' || !npcIds.has(t.to)) errors.push(`${w}to must be the id of a villager in npcs`);
        else if (t.to === t.giver) errors.push(`${w}to must be a different villager from the giver`);
      }
      if (t.type === 'beacon') inWorld(t, w);
    });
  }

  if (typeof L.coins === 'number' && Array.isArray(L.tasks)) {
    const pay = L.coins * COIN_VALUE + L.tasks.length * TASK_VALUE;
    if (pay > MAX_ROUND_PAYOUT) errors.push(`coins x ${COIN_VALUE} + tasks x ${TASK_VALUE} is ${pay}, the most a round may pay is ${MAX_ROUND_PAYOUT}`);
  }
  return errors;
}

/**
 * Check levels/index.json. Returns a list of problems.
 * @param {unknown} index
 * @returns {string[]}
 */
export function validateIndex(index) {
  if (!isObj(index) || !Array.isArray(index.levels) || index.levels.length < 1) return ['index must be an object with a non-empty "levels" list'];
  const errors = [];
  const seen = new Set();
  index.levels.forEach((e, i) => {
    if (!isObj(e) || typeof e.id !== 'string' || !ID_RE.test(e.id)) errors.push(`levels[${i}].id is not a valid level id`);
    else if (seen.has(e.id)) errors.push(`levels[${i}].id "${e.id}" is listed twice`);
    else seen.add(e.id);
    if (!isObj(e) || typeof e.name !== 'string' || e.name.length < 1 || e.name.length > 40) errors.push(`levels[${i}].name must be 1 to 40 characters`);
  });
  return errors;
}
