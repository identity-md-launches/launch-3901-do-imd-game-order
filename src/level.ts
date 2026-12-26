// Level data types and loading. Levels are JSON files in levels/, listed by levels/index.json.
import { validateLevel, validateIndex } from './levelRules.js';

export type Biome = 'meadow' | 'dunes' | 'frost';
export type TaskType = 'gather' | 'defeat' | 'deliver' | 'beacon';

export interface NpcDef {
  id: string;
  name: string;
  x: number;
  z: number;
  color: string;
  line: string;
}

export interface TaskDef {
  type: TaskType;
  giver: string;
  text: string;
  count?: number;
  to?: string;
  x?: number;
  z?: number;
}

export interface Level {
  id: string;
  name: string;
  summary: string;
  seed: number;
  size: number;
  biome: Biome;
  hills: number;
  trees: number;
  rocks: number;
  playerHealth: number;
  coins: number;
  enemies: { start: number; max: number; spawnEvery: number; speed: number; health: number; damage: number; rampEvery: number };
  npcs: NpcDef[];
  tasks: TaskDef[];
}

export interface IndexEntry {
  id: string;
  name: string;
}

export async function loadIndex(): Promise<IndexEntry[]> {
  const res = await fetch('./levels/index.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`levels/index.json answered ${res.status}`);
  const data: unknown = await res.json();
  const errors = validateIndex(data);
  if (errors.length) throw new Error(errors[0]);
  return (data as { levels: IndexEntry[] }).levels;
}

/** Loads and checks one level. Returns null with the reason when it does not pass. */
export async function loadLevel(id: string): Promise<{ level: Level | null; problem?: string }> {
  try {
    const res = await fetch(`./levels/${encodeURIComponent(id)}.json`, { cache: 'no-cache' });
    if (!res.ok) return { level: null, problem: `file answered ${res.status}` };
    const data: unknown = await res.json();
    const errors = validateLevel(data, id);
    if (errors.length) return { level: null, problem: errors[0] };
    return { level: data as Level };
  } catch (err) {
    return { level: null, problem: err instanceof Error ? err.message : String(err) };
  }
}
