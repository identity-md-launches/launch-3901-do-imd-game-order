// Procedural low-poly island built from a level's seed: terrain, water, trees and rocks.
import * as THREE from 'three';
import type { Level } from './level';

export interface Palette {
  sky: number;
  water: number;
  sand: number;
  low: number;
  high: number;
  rock: number;
  peak: number;
  leaf: number;
  trunk: number;
}

export const PALETTES: Record<string, Palette> = {
  meadow: { sky: 0x9fd3f0, water: 0x3f8fc9, sand: 0xe2cf8f, low: 0x6fae4f, high: 0x4f8a3c, rock: 0x8a8a80, peak: 0xb5b5aa, leaf: 0x3f8f3f, trunk: 0x7a5233 },
  dunes: { sky: 0xf3d9ab, water: 0x2fa3a8, sand: 0xe9c983, low: 0xdcb36d, high: 0xc99a58, rock: 0xa8775a, peak: 0xbf8a62, leaf: 0x5e9a46, trunk: 0x8a6a3a },
  frost: { sky: 0xcfe3f2, water: 0x4f7ea3, sand: 0xc9d2d6, low: 0xe9f1f5, high: 0xd7e3ea, rock: 0x7f8a96, peak: 0xffffff, leaf: 0x2f6b4f, trunk: 0x5e4630 },
};

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

function valueNoise(seed: number): (x: number, z: number) => number {
  const r = rng(seed);
  const perm = new Float32Array(512);
  for (let i = 0; i < 512; i++) perm[i] = r();
  const h = (x: number, z: number) => perm[((x * 73856093) ^ (z * 19349663)) & 511];
  return (x, z) => {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const xf = x - xi;
    const zf = z - zi;
    const u = xf * xf * (3 - 2 * xf);
    const v = zf * zf * (3 - 2 * zf);
    const a = h(xi, zi);
    const b = h(xi + 1, zi);
    const c = h(xi, zi + 1);
    const d = h(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

export interface Collider {
  x: number;
  z: number;
  r: number;
}

export const WATER_LEVEL = 0;
export const PLAYER_RADIUS = 0.45;
/** Metres between the spots tested by mapReach(). */
const REACH_STEP = 0.5;

export class World {
  readonly size: number;
  readonly half: number;
  readonly group = new THREE.Group();
  readonly palette: Palette;
  readonly colliders: Collider[] = [];
  private grid: Float32Array;
  private res: number;
  private cell: number;
  private colliderGrid = new Map<string, Collider[]>();
  private flats: { x: number; z: number; r: number }[];
  private reach: { mask: Uint8Array; cells: number[]; n: number } | null = null;

  constructor(level: Level, flats: { x: number; z: number; r: number }[], lowDetail: boolean) {
    this.size = level.size;
    this.half = level.size / 2;
    this.palette = PALETTES[level.biome];
    this.flats = flats;
    const noise = valueNoise(level.seed);
    const noise2 = valueNoise(level.seed + 99);
    this.res = lowDetail ? 72 : 110;
    this.cell = this.size / this.res;
    const n = this.res + 1;
    this.grid = new Float32Array(n * n);
    const amp = 3 + level.hills * 14;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -this.half + i * this.cell;
        const z = -this.half + j * this.cell;
        let h = (noise(x / 38, z / 38) - 0.5) * amp + (noise2(x / 13, z / 13) - 0.5) * amp * 0.25 + 2.5;
        // island falloff toward the edges
        const d = Math.max(Math.abs(x), Math.abs(z)) / this.half;
        const edge = THREE.MathUtils.smoothstep(d, 0.72, 0.98);
        h = h * (1 - edge) + (-4) * edge;
        for (const f of flats) {
          const dd = Math.hypot(x - f.x, z - f.z);
          const w = 1 - THREE.MathUtils.smoothstep(dd, f.r * 0.5, f.r);
          if (w > 0) h = h * (1 - w) + Math.max(1.6, Math.min(h, 6)) * w;
          // a raised land path from the village keeps every villager and beacon reachable on foot
          const len2 = f.x * f.x + f.z * f.z;
          if (len2 > 1) {
            const t = Math.min(1, Math.max(0, (x * f.x + z * f.z) / len2));
            const pd = Math.hypot(x - f.x * t, z - f.z * t);
            const pw = 1 - THREE.MathUtils.smoothstep(pd, 2, 5);
            if (pw > 0) h = Math.max(h, h * (1 - pw) + 1.3 * pw);
          }
        }
        this.grid[j * n + i] = h;
      }
    }
    this.buildTerrain(level, lowDetail);
  }

  height(x: number, z: number): number {
    const n = this.res + 1;
    const fx = Math.min(Math.max((x + this.half) / this.cell, 0), this.res - 0.001);
    const fz = Math.min(Math.max((z + this.half) / this.cell, 0), this.res - 0.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const a = this.grid[j * n + i];
    const b = this.grid[j * n + i + 1];
    const c = this.grid[(j + 1) * n + i];
    const d = this.grid[(j + 1) * n + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  walkable(x: number, z: number): boolean {
    if (Math.abs(x) > this.half - 2 || Math.abs(z) > this.half - 2) return false;
    return this.height(x, z) > WATER_LEVEL + 0.35;
  }

  /** Pushes a circle out of trees and rocks. */
  resolve(p: THREE.Vector3, r: number): void {
    const cx = Math.floor(p.x / 8);
    const cz = Math.floor(p.z / 8);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.colliderGrid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const c of list) {
          const ox = p.x - c.x;
          const oz = p.z - c.z;
          const d = Math.hypot(ox, oz);
          const min = c.r + r;
          if (d < min && d > 0.0001) {
            p.x = c.x + (ox / d) * min;
            p.z = c.z + (oz / d) * min;
          }
        }
      }
  }

  randomLand(r: () => number, minH = 0.8, tries = 60): THREE.Vector3 {
    for (let k = 0; k < tries; k++) {
      const x = (r() * 2 - 1) * (this.half - 8);
      const z = (r() * 2 - 1) * (this.half - 8);
      const h = this.height(x, z);
      if (h > minH) return new THREE.Vector3(x, h, z);
    }
    return new THREE.Vector3(0, this.height(0, 0), 0);
  }

  /**
   * Marks every spot the player can walk to from (x, z): a flood fill over walkable ground that
   * trees, rocks, huts and beacons block. Call it once all colliders are in place.
   */
  mapReach(x: number, z: number): void {
    const n = Math.floor(this.size / REACH_STEP) + 1;
    // 0 unseen, 1 reachable, 2 blocked
    const mask = new Uint8Array(n * n);
    const cell = (v: number) => (v + this.half) / REACH_STEP;
    const pos = (i: number) => i * REACH_STEP - this.half;
    const clamp = (i: number) => Math.min(n - 1, Math.max(0, i));
    for (const c of this.colliders) {
      const r = c.r + PLAYER_RADIUS;
      for (let j = clamp(Math.ceil(cell(c.z - r))); j <= clamp(Math.floor(cell(c.z + r))); j++)
        for (let i = clamp(Math.ceil(cell(c.x - r))); i <= clamp(Math.floor(cell(c.x + r))); i++)
          if (Math.hypot(pos(i) - c.x, pos(j) - c.z) < r) mask[j * n + i] = 2;
    }
    const cells: number[] = [];
    const visit = (i: number, j: number) => {
      if (i < 0 || j < 0 || i >= n || j >= n || mask[j * n + i]) return;
      const ok = this.walkable(pos(i), pos(j));
      mask[j * n + i] = ok ? 1 : 2;
      if (ok) cells.push(j * n + i);
    };
    // the spots around the start seed the fill, in case a hut or beacon covers the exact point
    const ci = Math.round(cell(x));
    const cj = Math.round(cell(z));
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) visit(ci + di, cj + dj);
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k] % n;
      const j = (cells[k] - i) / n;
      visit(i + 1, j);
      visit(i - 1, j);
      visit(i, j + 1);
      visit(i, j - 1);
    }
    this.reach = { mask, cells, n };
  }

  /** True when the player can walk to this spot. Needs mapReach() first. */
  reachable(x: number, z: number): boolean {
    if (!this.reach) return false;
    const { mask, n } = this.reach;
    const i = Math.round((x + this.half) / REACH_STEP);
    const j = Math.round((z + this.half) / REACH_STEP);
    return i >= 0 && j >= 0 && i < n && j < n && mask[j * n + i] === 1;
  }

  /** Moves a pickup clear of trees and rocks; null when the player could not walk to the result. */
  pickupSpot(x: number, z: number, clearance: number, minH: number): THREE.Vector3 | null {
    const p = new THREE.Vector3(x, 0, z);
    this.resolve(p, clearance);
    p.y = this.height(p.x, p.z);
    return p.y >= minH && this.reachable(p.x, p.z) ? p : null;
  }

  /** A random spot the player can walk to, at least `gap` away from `from`. */
  randomPickupSpot(r: () => number, clearance: number, minH: number, from: THREE.Vector3, gap: number): THREE.Vector3 {
    const far = (p: THREE.Vector3) => Math.hypot(p.x - from.x, p.z - from.z) >= gap;
    for (let k = 0; k < 60; k++) {
      const c = this.randomLand(r, minH, 1);
      const p = this.pickupSpot(c.x, c.z, clearance, minH);
      if (p && far(p)) return p;
    }
    // hardly any land: go through the reachable spots themselves, so the result is always reachable
    const { cells, n } = this.reach ?? { cells: [], n: 1 };
    const first = Math.floor(r() * cells.length);
    let p = from.clone();
    for (let k = 0; k < cells.length; k++) {
      const c = cells[(first + k) % cells.length];
      p = new THREE.Vector3((c % n) * REACH_STEP - this.half, 0, Math.floor(c / n) * REACH_STEP - this.half);
      p.y = this.height(p.x, p.z);
      if (far(p)) break;
    }
    return p;
  }

  private nearFlat(x: number, z: number, pad: number): boolean {
    if (Math.hypot(x, z) < 14) return true;
    return this.flats.some((f) => Math.hypot(x - f.x, z - f.z) < f.r + pad);
  }

  addCollider(c: Collider): void {
    this.colliders.push(c);
    const key = `${Math.floor(c.x / 8)},${Math.floor(c.z / 8)}`;
    const list = this.colliderGrid.get(key) ?? [];
    list.push(c);
    this.colliderGrid.set(key, list);
  }

  private buildTerrain(level: Level, lowDetail: boolean): void {
    const P = this.palette;
    const geo = new THREE.PlaneGeometry(this.size, this.size, this.res, this.res);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) pos.setY(k, this.height(pos.getX(k), pos.getZ(k)));
    const flat = geo.toNonIndexed();
    geo.dispose();
    const fp = flat.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(fp.count * 3);
    const col = new THREE.Color();
    const cSand = new THREE.Color(P.sand);
    const cLow = new THREE.Color(P.low);
    const cHigh = new THREE.Color(P.high);
    const cRock = new THREE.Color(P.rock);
    const cPeak = new THREE.Color(P.peak);
    const r = rng(level.seed + 7);
    for (let t = 0; t < fp.count; t += 3) {
      const y = (fp.getY(t) + fp.getY(t + 1) + fp.getY(t + 2)) / 3;
      const slope = Math.max(fp.getY(t), fp.getY(t + 1), fp.getY(t + 2)) - Math.min(fp.getY(t), fp.getY(t + 1), fp.getY(t + 2));
      if (y < 0.9) col.copy(cSand);
      else if (slope > this.cell * 0.9) col.copy(cRock);
      else if (y > 9.5) col.copy(cPeak);
      else if (y > 5.5) col.copy(cHigh);
      else col.copy(cLow);
      col.offsetHSL(0, 0, (r() - 0.5) * 0.04);
      for (let v = 0; v < 3; v++) colors.set([col.r, col.g, col.b], (t + v) * 3);
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    flat.computeVertexNormals();
    const ground = new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    ground.receiveShadow = !lowDetail;
    this.group.add(ground);

    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(this.size * 4, this.size * 4),
      new THREE.MeshLambertMaterial({ color: P.water, transparent: true, opacity: 0.85 }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = WATER_LEVEL;
    this.group.add(water);

    // Trees: trunk + foliage instanced meshes. Frost uses stacked pines, dunes use round shrubs.
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.4, 5);
    trunkGeo.translate(0, 0.7, 0);
    const leafGeo =
      level.biome === 'dunes' ? new THREE.IcosahedronGeometry(1.1, 0) : new THREE.ConeGeometry(1.3, level.biome === 'frost' ? 3.2 : 2.6, 6);
    leafGeo.translate(0, level.biome === 'dunes' ? 1.9 : 2.6, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: P.trunk, flatShading: true }), level.trees);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: P.leaf, flatShading: true }), level.trees);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    let placed = 0;
    for (let k = 0; k < level.trees * 4 && placed < level.trees; k++) {
      const p = this.randomLand(r, 1.2, 1);
      if (p.x === 0 && p.z === 0) continue;
      if (this.nearFlat(p.x, p.z, 2)) continue;
      const sc = 0.8 + r() * 0.7;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2);
      s.set(sc, sc, sc);
      m.compose(new THREE.Vector3(p.x, p.y - 0.1, p.z), q, s);
      trunks.setMatrixAt(placed, m);
      leaves.setMatrixAt(placed, m);
      this.addCollider({ x: p.x, z: p.z, r: 0.45 * sc });
      placed++;
    }
    trunks.count = placed;
    leaves.count = placed;
    trunks.castShadow = leaves.castShadow = !lowDetail;
    this.group.add(trunks, leaves);

    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: P.rock, flatShading: true }), level.rocks);
    placed = 0;
    for (let k = 0; k < level.rocks * 4 && placed < level.rocks; k++) {
      const p = this.randomLand(r, 0.6, 1);
      if (p.x === 0 && p.z === 0) continue;
      if (this.nearFlat(p.x, p.z, 2)) continue;
      const sc = 0.5 + r() * 1.2;
      q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
      s.set(sc * (1 + r() * 0.4), sc * 0.7, sc);
      m.compose(new THREE.Vector3(p.x, p.y + sc * 0.1, p.z), q, s);
      rocks.setMatrixAt(placed, m);
      this.addCollider({ x: p.x, z: p.z, r: sc * 0.9 });
      placed++;
    }
    rocks.count = placed;
    rocks.castShadow = !lowDetail;
    this.group.add(rocks);
  }
}
