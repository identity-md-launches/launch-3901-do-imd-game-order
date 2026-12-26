// Shardvale core: one round on one level. Rendering with three.js, plain arrays for entities.
import * as THREE from 'three';
import type { Level, NpcDef, TaskDef } from './level';
import { PLAYER_RADIUS, World, rng } from './world';
import type { Sfx } from './audio';

declare global {
  interface Window {
    PlayToEarn?: { start(): void; coin(): void; task(): void; end(): void };
  }
}

export type Weapon = 'sword' | 'sling';
type TaskStatus = 'open' | 'active' | 'ready' | 'done';

export interface TaskView {
  text: string;
  status: TaskStatus;
  progress: string;
}

export interface HudState {
  health: number;
  maxHealth: number;
  coins: number;
  coinsTotal: number;
  tasks: number;
  tasksTotal: number;
  score: number;
  danger: number;
  weapon: Weapon;
  guide: { text: string; angle: number; dist: number } | null;
  taskList: TaskView[];
}

export interface RoundResult {
  won: boolean;
  score: number;
  coins: number;
  coinsTotal: number;
  tasks: number;
  tasksTotal: number;
  defeats: number;
  seconds: number;
}

export interface Hooks {
  hud(s: HudState): void;
  toast(msg: string): void;
  prompt(text: string | null): void;
  end(r: RoundResult): void;
}

interface Enemy {
  mesh: THREE.Group;
  body: THREE.Mesh;
  pos: THREE.Vector3;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  brute: boolean;
  hitCool: number;
  flash: number;
  wander: number;
  wanderT: number;
  hop: number;
}

interface Npc {
  def: NpcDef;
  mesh: THREE.Group;
  marker: THREE.Mesh;
  pos: THREE.Vector3;
}

interface TaskState {
  def: TaskDef;
  status: TaskStatus;
  progress: number;
  beacon?: { pos: THREE.Vector3; flame: THREE.Mesh };
}

interface Pickup {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  kind: 'coin' | 'shard' | 'heart';
  task?: number;
  life: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

interface Shot {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

const TALK_RANGE = 3.6;

function mat(color: number, emissive = 0): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color, emissive, flatShading: true });
}

function label(text: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.font = '600 34px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = 'rgba(20,24,32,0.85)';
    g.strokeText(text, 128, 34);
    g.fillStyle = '#ffffff';
    g.fillText(text, 128, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(2.6, 0.65, 1);
  return s;
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
  private sun = new THREE.DirectionalLight(0xffffff, 1.6);
  private lowDetail: boolean;

  // input, written by main.ts
  readonly input = { x: 0, z: 0, turn: 0 };
  yaw = 0.6;

  private level!: Level;
  private world!: World;
  private root = new THREE.Group();
  private player = {
    pos: new THREE.Vector3(),
    facing: 0,
    mesh: new THREE.Group(),
    legL: new THREE.Object3D(),
    legR: new THREE.Object3D(),
    armR: new THREE.Object3D(),
    sword: new THREE.Object3D(),
    sling: new THREE.Object3D(),
    health: 100,
    maxHealth: 100,
    hurt: 0,
    cool: 0,
    swing: 0,
    walk: 0,
  };
  private weapon: Weapon = 'sword';
  private enemies: Enemy[] = [];
  private npcs: Npc[] = [];
  private tasks: TaskState[] = [];
  private pickups: Pickup[] = [];
  private particles: Particle[] = [];
  private shots: Shot[] = [];
  private coins = 0;
  private defeats = 0;
  private elapsed = 0;
  private spawnT = 0;
  private hudT = 0;
  private running = false;
  paused = false;
  private ended = false;
  private rand: () => number = Math.random;
  private lastPrompt: string | null = null;
  private last = 0;
  private shared = {
    enemyGeo: new THREE.IcosahedronGeometry(0.7, 0),
    bruteGeo: new THREE.DodecahedronGeometry(1.1, 0),
    eyeGeo: new THREE.SphereGeometry(0.12, 5, 4),
    spikeGeo: new THREE.ConeGeometry(0.15, 0.5, 4),
    coinGeo: new THREE.CylinderGeometry(0.45, 0.45, 0.1, 8),
    shardGeo: new THREE.OctahedronGeometry(0.45, 0),
    heartGeo: new THREE.IcosahedronGeometry(0.35, 0),
    partGeo: new THREE.BoxGeometry(0.16, 0.16, 0.16),
    shotGeo: new THREE.IcosahedronGeometry(0.16, 0),
    coinMat: new THREE.MeshLambertMaterial({ color: 0xf5c542, emissive: 0x6b4a00, flatShading: true }),
    shardMat: new THREE.MeshLambertMaterial({ color: 0x7ff0ff, emissive: 0x1f8fa8, flatShading: true }),
    heartMat: new THREE.MeshLambertMaterial({ color: 0xe8455a, emissive: 0x5a0a14, flatShading: true }),
    eyeMat: new THREE.MeshBasicMaterial({ color: 0xfff6d0 }),
    shotMat: new THREE.MeshBasicMaterial({ color: 0x4a3b2a }),
    partMats: new Map<number, THREE.MeshBasicMaterial>(),
  };

  constructor(
    private canvas: HTMLCanvasElement,
    private sfx: Sfx,
    private hooks: Hooks,
    renderer?: THREE.WebGLRenderer,
  ) {
    this.lowDetail = window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 500;
    // a renderer can be injected for headless logic tests; the page always creates a WebGL one
    this.renderer = renderer ?? new THREE.WebGLRenderer({ canvas, antialias: !this.lowDetail, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowDetail ? 1.25 : 1.75));
    this.renderer.shadowMap.enabled = !this.lowDetail;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x556644, 1.1));
    this.sun.position.set(30, 50, 20);
    this.sun.castShadow = !this.lowDetail;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -30;
    sc.right = sc.top = 30;
    sc.near = 1;
    sc.far = 120;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.root);
    this.buildPlayer();
    this.resize();
    requestAnimationFrame((t) => this.frame(t));
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 70 : 60;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- round setup

  start(level: Level): void {
    this.clear();
    this.level = level;
    this.rand = rng(level.seed + 1234);
    const flats = [
      { x: 0, z: 0, r: 16 },
      ...level.npcs.map((n) => ({ x: n.x, z: n.z, r: 9 })),
      ...level.tasks.filter((t) => t.type === 'beacon').map((t) => ({ x: t.x ?? 0, z: t.z ?? 0, r: 8 })),
    ];
    this.world = new World(level, flats, this.lowDetail);
    this.root.add(this.world.group);
    const P = this.world.palette;
    this.scene.background = new THREE.Color(P.sky);
    this.scene.fog = new THREE.Fog(P.sky, 45, this.lowDetail ? 120 : 160);

    const p = this.player;
    p.maxHealth = p.health = level.playerHealth;
    p.pos.set(0, this.world.height(0, 0), 3);
    p.facing = Math.PI;
    p.hurt = p.cool = p.swing = 0;
    this.root.add(p.mesh);
    this.weapon = 'sword';
    this.showWeapon();

    for (const def of level.npcs) this.addNpc(def);
    this.tasks = level.tasks.map((def) => ({ def, status: 'open' as TaskStatus, progress: 0 }));
    this.tasks.forEach((t) => {
      if (t.def.type === 'beacon') t.beacon = this.addBeacon(t.def.x ?? 0, t.def.z ?? 0);
    });

    // huts and beacons are in place now, so the map of spots the player can walk to is final
    this.world.mapReach(p.pos.x, p.pos.z);
    const cr = rng(level.seed + 3);
    for (let i = 0; i < level.coins; i++) {
      let pos = this.world.randomPickupSpot(cr, 0.6, 0.9, p.pos, 4);
      // a few coins sit in a trail near the start so the first ones are easy to spot
      if (i < 6) {
        const a = (i / 6) * Math.PI * 2;
        pos = this.world.pickupSpot(Math.cos(a) * (8 + i), Math.sin(a) * (8 + i), 0.6, 0.35) ?? pos;
      }
      this.addPickup('coin', pos);
    }

    // counters go back to zero before the first spawns: enemy speed and kind follow the danger level
    this.coins = this.defeats = 0;
    this.elapsed = this.spawnT = 0;
    for (let i = 0; i < level.enemies.start; i++) this.spawnEnemy(true);

    this.ended = false;
    this.paused = false;
    this.running = true;
    this.yaw = 0;
    this.placeCamera(true);
    this.pushHud();
    this.hooks.prompt(null);
    this.lastPrompt = null;
    window.PlayToEarn?.start();
  }

  /** Leaves the round for the menu. Reports the end if the round was still going. */
  leave(): void {
    if (this.running && !this.ended) {
      this.ended = true;
      window.PlayToEarn?.end();
    }
    this.running = false;
  }

  private clear(): void {
    for (const c of [...this.root.children]) {
      if (c !== this.player.mesh) this.disposeTree(c);
      this.root.remove(c);
    }
    this.enemies = [];
    this.npcs = [];
    this.pickups = [];
    this.particles = [];
    this.shots = [];
    this.tasks = [];
  }

  private disposeTree(o: THREE.Object3D): void {
    const keep = new Set<unknown>(Object.values(this.shared));
    o.traverse((n) => {
      const m = n as THREE.Mesh;
      if (m.geometry && !keep.has(m.geometry)) m.geometry.dispose();
      const mt = m.material as THREE.Material | undefined;
      if (mt && !keep.has(mt) && !(mt instanceof THREE.MeshBasicMaterial && [...this.shared.partMats.values()].includes(mt))) {
        const map = (mt as THREE.SpriteMaterial).map;
        if (map) map.dispose();
        mt.dispose();
      }
    });
  }

  private buildPlayer(): void {
    const p = this.player;
    const g = p.mesh;
    const tunic = mat(0x2f6fb0);
    const skin = mat(0xf1c27d);
    const dark = mat(0x3a2f28);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 1.0, 6), tunic);
    body.position.y = 1.15;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), skin);
    head.position.y = 1.95;
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 6), mat(0xd9644a));
    hood.position.y = 2.3;
    const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.14, 6), mat(0xd9644a));
    scarf.position.y = 1.66;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.25), mat(0x8a6a3a));
    pack.position.set(0, 1.25, 0.42);
    for (const [leg, x] of [
      [p.legL, -0.18],
      [p.legR, 0.18],
    ] as const) {
      leg.position.set(x, 0.68, 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.22), dark);
      m.position.y = -0.34;
      leg.add(m);
      g.add(leg);
    }
    p.armR.position.set(0.5, 1.5, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 0.16), skin);
    arm.position.y = -0.3;
    p.armR.add(arm);
    // sword: blade along -z when the arm is raised
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.04), mat(0xdfe6ee, 0x222831));
    blade.position.y = -1.1;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.1), mat(0xc9a227));
    guard.position.y = -0.55;
    p.sword.add(blade, guard);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), mat(0x7a5233));
    fork.position.y = -0.7;
    const prong = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 4, 8, Math.PI), mat(0x7a5233));
    prong.position.y = -1.0;
    prong.rotation.z = Math.PI;
    p.sling.add(fork, prong);
    p.armR.add(p.sword, p.sling);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 0.16), skin);
    armL.position.set(-0.5, 1.2, 0);
    g.add(body, head, hood, scarf, pack, armL, p.armR);
    g.traverse((n) => {
      (n as THREE.Mesh).castShadow = true;
    });
  }

  private showWeapon(): void {
    this.player.sword.visible = this.weapon === 'sword';
    this.player.sling.visible = this.weapon === 'sling';
  }

  private addNpc(def: NpcDef): void {
    const g = new THREE.Group();
    const robe = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 6), mat(new THREE.Color(def.color).getHex()));
    robe.position.y = 0.8;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), mat(0xe8b88a));
    head.position.y = 1.85;
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.55, 0.3, 6), mat(0x6b5a3a));
    hat.position.y = 2.15;
    const name = label(def.name);
    name.position.y = 3.3;
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    marker.position.y = 2.75;
    g.add(robe, head, hat, name, marker);
    g.traverse((n) => {
      if ((n as THREE.Mesh).isMesh) (n as THREE.Mesh).castShadow = true;
    });
    const pos = new THREE.Vector3(def.x, this.world.height(def.x, def.z), def.z);
    g.position.copy(pos);
    g.rotation.y = Math.atan2(-def.x, -def.z);
    this.root.add(g);
    this.npcs.push({ def, mesh: g, marker, pos });
    // a small hut behind each villager makes villages readable from afar
    const hut = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3), mat(0xc9b28a));
    wall.position.y = 1;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.6, 4), mat(new THREE.Color(def.color).multiplyScalar(0.7).getHex()));
    roof.position.y = 2.8;
    roof.rotation.y = Math.PI / 4;
    hut.add(wall, roof);
    const away = new THREE.Vector3(def.x, 0, def.z).normalize();
    if (away.lengthSq() < 0.1) away.set(0, 0, 1);
    const hx = def.x + away.x * 4.5;
    const hz = def.z + away.z * 4.5;
    hut.position.set(hx, this.world.height(hx, hz) - 0.1, hz);
    hut.traverse((n) => {
      (n as THREE.Mesh).castShadow = true;
    });
    this.root.add(hut);
    this.world.addCollider({ x: hx, z: hz, r: 1.9 });
  }

  private addBeacon(x: number, z: number): { pos: THREE.Vector3; flame: THREE.Mesh } {
    const g = new THREE.Group();
    const stone = mat(0x8f8a80);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 0.6, 6), stone);
    base.position.y = 0.3;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 3.6, 6), stone);
    pillar.position.y = 2.4;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.45, 0.5, 6), mat(0x5a524a));
    bowl.position.y = 4.4;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 5), new THREE.MeshBasicMaterial({ color: 0xffa640 }));
    flame.position.y = 5.3;
    flame.visible = false;
    g.add(base, pillar, bowl, flame);
    g.traverse((n) => {
      (n as THREE.Mesh).castShadow = true;
    });
    const pos = new THREE.Vector3(x, this.world.height(x, z), z);
    g.position.copy(pos);
    this.root.add(g);
    this.world.addCollider({ x, z, r: 1.1 });
    return { pos, flame };
  }

  private addPickup(kind: Pickup['kind'], pos: THREE.Vector3, task?: number): void {
    const s = this.shared;
    const mesh =
      kind === 'coin' ? new THREE.Mesh(s.coinGeo, s.coinMat) : kind === 'shard' ? new THREE.Mesh(s.shardGeo, s.shardMat) : new THREE.Mesh(s.heartGeo, s.heartMat);
    if (kind === 'coin') mesh.rotation.x = Math.PI / 2;
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.copy(pos);
    this.root.add(holder);
    this.pickups.push({ mesh: holder, pos: pos.clone(), kind, task, life: kind === 'heart' ? 20 : Infinity });
  }

  private spawnEnemy(initial = false): void {
    const lv = this.level.enemies;
    const danger = this.danger();
    const p = this.player.pos;
    let pos: THREE.Vector3 | null = null;
    for (let k = 0; k < 25; k++) {
      const c = this.world.randomLand(this.rand, 0.8, 1);
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < (initial ? 30 : 26) || d > 70) continue;
      // one stranded across the water could never be beaten, yet would count toward the cap
      if (!this.world.reachable(c.x, c.z)) continue;
      if (this.npcs.some((n) => Math.hypot(n.pos.x - c.x, n.pos.z - c.z) < 10)) continue;
      pos = c;
      break;
    }
    if (!pos) return;
    const bruteChance = Math.min(0.45, Math.max(0, (danger - 2) * 0.12 + (this.level.biome === 'frost' ? 0.15 : 0)));
    const brute = this.rand() < bruteChance;
    const g = new THREE.Group();
    const hue = brute ? 0x6f7a5a : this.level.biome === 'frost' ? 0x6a5acd : this.level.biome === 'dunes' ? 0xb0473a : 0x7a3fa0;
    const body = new THREE.Mesh(brute ? this.shared.bruteGeo : this.shared.enemyGeo, mat(hue));
    body.position.y = brute ? 1.1 : 0.7;
    const r = brute ? 1.1 : 0.7;
    for (const x of [-0.25, 0.25]) {
      const eye = new THREE.Mesh(this.shared.eyeGeo, this.shared.eyeMat);
      eye.position.set(x * (brute ? 1.4 : 1), body.position.y + r * 0.25, -r * 0.85);
      g.add(eye);
    }
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Mesh(this.shared.spikeGeo, mat(brute ? 0x4a4f3c : 0x3f8f3f));
      const a = (i / 5) * Math.PI * 2;
      sp.position.set(Math.cos(a) * r * 0.5, body.position.y + r * 0.8, Math.sin(a) * r * 0.5 + 0.1);
      sp.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
      g.add(sp);
    }
    g.add(body);
    g.traverse((n) => {
      (n as THREE.Mesh).castShadow = !this.lowDetail;
    });
    g.position.copy(pos);
    this.root.add(g);
    const ramp = Math.min(1.6, 1 + 0.07 * (danger - 1));
    this.enemies.push({
      mesh: g,
      body,
      pos,
      hp: lv.health * (brute ? 3 : 1),
      speed: lv.speed * ramp * (brute ? 0.7 : 1),
      damage: Math.round(lv.damage * (brute ? 1.5 : 1)),
      radius: brute ? 1.1 : 0.7,
      brute,
      hitCool: 0,
      flash: 0,
      wander: this.rand() * Math.PI * 2,
      wanderT: 0,
      hop: this.rand() * 6,
    });
  }

  // ---------------------------------------------------------------- actions

  attack(): void {
    if (!this.running || this.paused) return;
    const p = this.player;
    if (p.cool > 0) return;
    const target = this.nearestEnemy(this.weapon === 'sword' ? 4.5 : 30, this.weapon === 'sword' ? Math.PI : 0.7);
    if (target) p.facing = Math.atan2(target.pos.x - p.pos.x, target.pos.z - p.pos.z);
    p.swing = 0.28;
    if (this.weapon === 'sword') {
      p.cool = 0.42;
      this.sfx.swing();
      const fx = Math.sin(p.facing);
      const fz = Math.cos(p.facing);
      for (const e of this.enemies) {
        const dx = e.pos.x - p.pos.x;
        const dz = e.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.6 + e.radius) continue;
        if ((dx * fx + dz * fz) / (d || 1) < 0.2) continue;
        this.damageEnemy(e, 2, dx / (d || 1), dz / (d || 1));
        if (!this.running) return; // that hit finished the round
      }
    } else {
      p.cool = 0.5;
      this.sfx.shoot();
      const dir = new THREE.Vector3(Math.sin(p.facing), 0, Math.cos(p.facing));
      const from = p.pos.clone().add(new THREE.Vector3(0, 1.5, 0)).addScaledVector(dir, 0.6);
      if (target) {
        const aim = target.pos.clone().add(new THREE.Vector3(0, target.radius, 0)).sub(from).normalize();
        dir.copy(aim);
      }
      const mesh = new THREE.Mesh(this.shared.shotGeo, this.shared.shotMat);
      mesh.position.copy(from);
      this.root.add(mesh);
      this.shots.push({ mesh, pos: from, vel: dir.multiplyScalar(32), life: 1 });
    }
  }

  swap(): void {
    if (!this.running || this.paused) return;
    this.weapon = this.weapon === 'sword' ? 'sling' : 'sword';
    this.showWeapon();
    this.sfx.swap();
    this.pushHud();
  }

  interact(): void {
    if (!this.running || this.paused) return;
    const t = this.nearestInteractable();
    if (!t) return;
    if (t.kind === 'beacon') {
      const task = this.tasks[t.index];
      if (task.status === 'active') {
        task.beacon!.flame.visible = true;
        this.burst(task.beacon!.pos.clone().add(new THREE.Vector3(0, 5, 0)), 0xffa640, 18);
        this.completeTask(t.index);
      } else if (task.status === 'open') {
        const giver = this.npcs.find((n) => n.def.id === task.def.giver);
        this.hooks.toast(`This beacon is cold. Ask ${giver?.def.name ?? 'the villager'} about it first.`);
      }
      return;
    }
    const npc = this.npcs[t.index];
    this.sfx.talk();
    // deliveries addressed to this villager come first
    const delivery = this.tasks.findIndex((s) => s.def.type === 'deliver' && s.status === 'active' && s.def.to === npc.def.id);
    if (delivery >= 0) {
      this.completeTask(delivery);
      return;
    }
    const idx = this.tasks.findIndex((s) => s.def.giver === npc.def.id);
    if (idx < 0) {
      this.hooks.toast(`${npc.def.name}: ${npc.def.line}`);
      return;
    }
    const task = this.tasks[idx];
    if (task.status === 'open') {
      task.status = 'active';
      this.hooks.toast(`${npc.def.name}: ${npc.def.line} New task: ${task.def.text}.`);
      if (task.def.type === 'gather') this.spawnShards(idx, npc.pos);
    } else if (task.status === 'ready') {
      this.completeTask(idx);
    } else if (task.status === 'active') {
      this.hooks.toast(`${npc.def.name}: Still waiting. ${task.def.text} (${this.progressText(task)}).`);
    } else {
      this.hooks.toast(`${npc.def.name}: Thank you again, wayfarer!`);
    }
    this.pushHud();
  }

  private spawnShards(task: number, near: THREE.Vector3): void {
    const n = this.tasks[task].def.count ?? 1;
    let placed = 0;
    for (let k = 0; k < 400 && placed < n; k++) {
      const a = this.rand() * Math.PI * 2;
      const d = 14 + this.rand() * 40;
      const x = near.x + Math.cos(a) * d;
      const z = near.z + Math.sin(a) * d;
      // every shard is needed to win, so it must lie where the player can walk
      const pos = this.world.pickupSpot(x, z, 1, 0.8);
      if (!pos) continue;
      this.addPickup('shard', pos, task);
      placed++;
    }
    // if the land around is tiny, top up anywhere on the island
    for (; placed < n; placed++) this.addPickup('shard', this.world.randomPickupSpot(this.rand, 1, 0.9, near, 4), task);
  }

  private completeTask(i: number): void {
    const t = this.tasks[i];
    if (t.status === 'done') return;
    t.status = 'done';
    this.sfx.task();
    window.PlayToEarn?.task();
    const done = this.tasks.filter((s) => s.status === 'done').length;
    this.hooks.toast(`Task done: ${t.def.text}. ${done} of ${this.tasks.length} finished.`);
    this.burst(this.player.pos.clone().add(new THREE.Vector3(0, 2, 0)), 0xffd23f, 22);
    this.pushHud();
    if (done === this.tasks.length) this.finish(true);
  }

  private finish(won: boolean): void {
    if (this.ended) return;
    this.ended = true;
    this.running = false;
    if (won) this.sfx.win();
    else this.sfx.lose();
    window.PlayToEarn?.end();
    const tasks = this.tasks.filter((s) => s.status === 'done').length;
    this.hooks.prompt(null);
    this.hooks.end({
      won,
      score: this.score() + (won ? 100 + Math.round(this.player.health) : 0),
      coins: this.coins,
      coinsTotal: this.level.coins,
      tasks,
      tasksTotal: this.tasks.length,
      defeats: this.defeats,
      seconds: Math.round(this.elapsed),
    });
  }

  private score(): number {
    return this.coins * 10 + this.tasks.filter((s) => s.status === 'done').length * 50 + this.defeats * 5;
  }

  private danger(): number {
    const done = this.tasks.filter((s) => s.status === 'done').length;
    return 1 + Math.floor(this.elapsed / this.level.enemies.rampEvery) + Math.floor(done / 2);
  }

  private progressText(t: TaskState): string {
    const d = t.def;
    if (t.status === 'done') return 'done';
    if (t.status === 'open') return 'not started';
    if (d.type === 'gather') return t.status === 'ready' ? 'return to giver' : `${t.progress} of ${d.count}`;
    if (d.type === 'defeat') return `${t.progress} of ${d.count}`;
    if (d.type === 'deliver') return 'carrying';
    return 'find the beacon';
  }

  private damageEnemy(e: Enemy, dmg: number, nx: number, nz: number): void {
    e.hp -= dmg;
    e.flash = 0.15;
    e.pos.x += nx * 0.9;
    e.pos.z += nz * 0.9;
    this.sfx.hit();
    this.burst(e.pos.clone().add(new THREE.Vector3(0, e.radius, 0)), 0xffffff, 5);
    if (e.hp <= 0) {
      this.defeats++;
      this.sfx.defeat();
      this.burst(e.pos.clone().add(new THREE.Vector3(0, e.radius, 0)), e.brute ? 0x6f7a5a : 0x9b59b6, 16);
      this.root.remove(e.mesh);
      this.disposeTree(e.mesh);
      this.enemies.splice(this.enemies.indexOf(e), 1);
      if (this.rand() < (e.brute ? 0.6 : 0.2)) this.addPickup('heart', new THREE.Vector3(e.pos.x, this.world.height(e.pos.x, e.pos.z), e.pos.z));
      this.tasks.forEach((t, i) => {
        if (t.def.type === 'defeat' && t.status === 'active') {
          t.progress++;
          if (t.progress >= (t.def.count ?? 1)) this.completeTask(i);
        }
      });
      this.pushHud();
    }
  }

  private nearestEnemy(range: number, cone: number): Enemy | null {
    const p = this.player;
    let best: Enemy | null = null;
    let bd = range;
    for (const e of this.enemies) {
      const dx = e.pos.x - p.pos.x;
      const dz = e.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > bd) continue;
      let diff = Math.atan2(dx, dz) - p.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) > cone) continue;
      bd = d;
      best = e;
    }
    return best;
  }

  private nearestInteractable(): { kind: 'npc' | 'beacon'; index: number; name: string } | null {
    const p = this.player.pos;
    let best: { kind: 'npc' | 'beacon'; index: number; name: string } | null = null;
    let bd = TALK_RANGE;
    this.npcs.forEach((n, i) => {
      const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z);
      if (d < bd) {
        bd = d;
        best = { kind: 'npc', index: i, name: n.def.name };
      }
    });
    this.tasks.forEach((t, i) => {
      if (!t.beacon || t.status === 'done') return;
      const d = Math.hypot(t.beacon.pos.x - p.x, t.beacon.pos.z - p.z);
      if (d < bd + 0.6) {
        bd = d;
        best = { kind: 'beacon', index: i, name: 'beacon' };
      }
    });
    return best;
  }

  private burst(at: THREE.Vector3, color: number, n: number): void {
    let m = this.shared.partMats.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color });
      this.shared.partMats.set(color, m);
    }
    const count = this.lowDetail ? Math.ceil(n / 2) : n;
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 160) break;
      const mesh = new THREE.Mesh(this.shared.partGeo, m);
      mesh.position.copy(at);
      this.root.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 5, (Math.random() - 0.5) * 6),
        life: 0.5 + Math.random() * 0.4,
      });
    }
  }

  // ---------------------------------------------------------------- frame

  private frame(t: number): void {
    requestAnimationFrame((n) => this.frame(n));
    const dt = Math.min(0.05, (t - this.last) / 1000 || 0);
    this.last = t;
    if (this.running && !this.paused) this.update(dt);
    this.animateIdle(t / 1000);
    if (this.world) this.renderer.render(this.scene, this.camera);
  }

  private animateIdle(time: number): void {
    for (const k of this.pickups) {
      k.mesh.rotation.y = time * 2.4;
      k.mesh.position.y = k.pos.y + 0.9 + Math.sin(time * 3 + k.pos.x) * 0.15;
    }
    for (const n of this.npcs) n.marker.rotation.y = time * 2;
    for (const t of this.tasks) if (t.beacon && t.beacon.flame.visible) t.beacon.flame.scale.set(1, 1 + Math.sin(time * 12) * 0.12, 1);
  }

  private update(dt: number): void {
    const p = this.player;
    this.elapsed += dt;
    p.cool = Math.max(0, p.cool - dt);
    p.hurt = Math.max(0, p.hurt - dt);
    p.swing = Math.max(0, p.swing - dt);

    // camera turn from keys
    this.yaw += this.input.turn * dt * 2;

    // movement relative to camera
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    let mx = this.input.x;
    let mz = this.input.z;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    const wx = cy * mx - sy * mz;
    const wz = -sy * mx - cy * mz;
    const speed = 7;
    const moving = Math.hypot(wx, wz) > 0.05;
    if (moving) {
      const nx = p.pos.x + wx * speed * dt;
      const nz = p.pos.z + wz * speed * dt;
      if (this.world.walkable(nx, nz)) {
        p.pos.x = nx;
        p.pos.z = nz;
      } else if (this.world.walkable(nx, p.pos.z)) p.pos.x = nx;
      else if (this.world.walkable(p.pos.x, nz)) p.pos.z = nz;
      this.world.resolve(p.pos, PLAYER_RADIUS);
      if (p.swing <= 0) {
        const target = Math.atan2(wx, wz);
        let diff = target - p.facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        p.facing += diff * Math.min(1, dt * 12);
      }
      p.walk += dt * 11 * Math.min(1, Math.hypot(mx, mz));
    } else p.walk *= 0.85;
    p.pos.y = this.world.height(p.pos.x, p.pos.z);
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.y = p.facing;
    p.legL.rotation.x = Math.sin(p.walk) * 0.7;
    p.legR.rotation.x = -Math.sin(p.walk) * 0.7;
    const sw = p.swing > 0 ? p.swing / 0.28 : 0;
    if (p.swing > 0) p.armR.rotation.x = this.weapon === 'sword' ? -0.6 - 2.0 * sw : -Math.PI / 2 + sw * 0.5;
    else p.armR.rotation.x = this.weapon === 'sword' ? -0.5 + Math.sin(p.walk) * 0.25 : -0.9;
    p.mesh.visible = p.hurt <= 0 || Math.floor(p.hurt * 20) % 2 === 0;

    // spawning with rising difficulty
    const danger = this.danger();
    const lv = this.level.enemies;
    this.spawnT += dt;
    const every = lv.spawnEvery / (1 + 0.3 * (danger - 1));
    const cap = Math.min(lv.max, lv.start + 3 * danger);
    if (this.spawnT >= every) {
      this.spawnT = 0;
      if (this.enemies.length < cap) this.spawnEnemy();
    }

    this.updateEnemies(dt, danger);
    // pickups go first, so a coin reached in the same frame as the winning shot still counts
    this.updatePickups(dt);
    this.updateShots(dt);
    if (!this.running) return; // a shot finished the round: nothing may change or be reported after end()
    this.updateParticles(dt);
    this.updateMarkers();
    this.placeCamera(false, dt);

    const near = this.nearestInteractable();
    const prompt = near ? (near.kind === 'beacon' ? 'Light the beacon' : `Talk to ${near.name}`) : null;
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      this.hooks.prompt(prompt);
    }

    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.12;
      this.pushHud();
    }
    if (p.health <= 0) this.finish(false);
  }

  private updateEnemies(dt: number, danger: number): void {
    const p = this.player;
    const aggro = 20 + danger * 3;
    for (const e of this.enemies) {
      e.hitCool = Math.max(0, e.hitCool - dt);
      const dx = p.pos.x - e.pos.x;
      const dz = p.pos.z - e.pos.z;
      const d = Math.hypot(dx, dz);
      let vx = 0;
      let vz = 0;
      if (d < aggro) {
        vx = (dx / (d || 1)) * e.speed;
        vz = (dz / (d || 1)) * e.speed;
      } else {
        e.wanderT -= dt;
        if (e.wanderT <= 0) {
          e.wander = this.rand() * Math.PI * 2;
          e.wanderT = 2 + this.rand() * 3;
        }
        vx = Math.sin(e.wander) * e.speed * 0.35;
        vz = Math.cos(e.wander) * e.speed * 0.35;
      }
      const nx = e.pos.x + vx * dt;
      const nz = e.pos.z + vz * dt;
      if (this.world.walkable(nx, nz)) {
        e.pos.x = nx;
        e.pos.z = nz;
      } else e.wander += Math.PI;
      this.world.resolve(e.pos, e.radius * 0.8);
      // keep enemies from stacking into one blob
      for (const o of this.enemies) {
        if (o === e) continue;
        const ox = e.pos.x - o.pos.x;
        const oz = e.pos.z - o.pos.z;
        const od = Math.hypot(ox, oz);
        const min = e.radius + o.radius;
        if (od < min && od > 0.001) {
          e.pos.x += (ox / od) * (min - od) * 0.5;
          e.pos.z += (oz / od) * (min - od) * 0.5;
        }
      }
      e.hop += dt * (d < aggro ? 10 : 5);
      e.pos.y = this.world.height(e.pos.x, e.pos.z);
      e.mesh.position.set(e.pos.x, e.pos.y + Math.abs(Math.sin(e.hop)) * (e.brute ? 0.2 : 0.45), e.pos.z);
      if (Math.abs(vx) + Math.abs(vz) > 0.01) e.mesh.rotation.y = Math.atan2(-vx, -vz);
      e.flash = Math.max(0, e.flash - dt);
      (e.body.material as THREE.MeshLambertMaterial).emissive.setHex(e.flash > 0 ? 0xffffff : 0x000000);

      if (d < e.radius + 0.6 && e.hitCool <= 0 && p.hurt <= 0) {
        e.hitCool = 1;
        p.hurt = 0.6;
        p.health = Math.max(0, p.health - e.damage);
        this.sfx.hurt();
        p.pos.x += (dx / (d || 1)) * 1.5;
        p.pos.z += (dz / (d || 1)) * 1.5;
        if (!this.world.walkable(p.pos.x, p.pos.z)) {
          p.pos.x -= (dx / (d || 1)) * 1.5;
          p.pos.z -= (dz / (d || 1)) * 1.5;
        }
        this.pushHud();
      }
    }
  }

  private updateShots(dt: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      let hit = s.life <= 0 || s.pos.y < this.world.height(s.pos.x, s.pos.z);
      if (!hit) {
        for (const e of this.enemies) {
          const c = e.pos.clone();
          c.y += e.radius;
          if (c.distanceTo(s.pos) < e.radius + 0.35) {
            const n = s.vel.clone().setY(0).normalize();
            this.damageEnemy(e, 1.5, n.x, n.z);
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        this.root.remove(s.mesh);
        this.shots.splice(i, 1);
      }
      if (!this.running) return;
    }
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.life -= dt;
      const d = Math.hypot(k.pos.x - p.pos.x, k.pos.z - p.pos.z);
      if (d < 1.5) {
        if (k.kind === 'coin') {
          this.coins++;
          this.sfx.coin();
          window.PlayToEarn?.coin();
          this.burst(k.mesh.position.clone(), 0xf5c542, 10);
        } else if (k.kind === 'shard') {
          const t = this.tasks[k.task ?? 0];
          t.progress++;
          this.sfx.shard();
          this.burst(k.mesh.position.clone(), 0x7ff0ff, 12);
          if (t.progress >= (t.def.count ?? 1) && t.status === 'active') {
            t.status = 'ready';
            const giver = this.npcs.find((n) => n.def.id === t.def.giver);
            this.hooks.toast(`All glowshards found. Return to ${giver?.def.name ?? 'the giver'}.`);
          }
        } else {
          if (p.health >= p.maxHealth) continue;
          p.health = Math.min(p.maxHealth, p.health + 20);
          this.sfx.heal();
          this.burst(k.mesh.position.clone(), 0xe8455a, 8);
        }
        this.root.remove(k.mesh);
        this.pickups.splice(i, 1);
        this.pushHud();
      } else if (k.life <= 0) {
        this.root.remove(k.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      q.vel.y -= 14 * dt;
      q.mesh.position.addScaledVector(q.vel, dt);
      q.mesh.rotation.x += dt * 6;
      const s = Math.max(0.01, q.life * 1.6);
      q.mesh.scale.set(s, s, s);
      if (q.life <= 0) {
        this.root.remove(q.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  private updateMarkers(): void {
    for (const n of this.npcs) {
      const delivery = this.tasks.some((s) => s.def.type === 'deliver' && s.status === 'active' && s.def.to === n.def.id);
      const own = this.tasks.find((s) => s.def.giver === n.def.id);
      const m = n.marker.material as THREE.MeshBasicMaterial;
      if (delivery || own?.status === 'ready') {
        n.marker.visible = true;
        m.color.setHex(0x4cd964);
      } else if (own?.status === 'open') {
        n.marker.visible = true;
        m.color.setHex(0xffd23f);
      } else n.marker.visible = false;
    }
  }

  private placeCamera(snap: boolean, dt = 0): void {
    const p = this.player.pos;
    const dist = this.camera.aspect < 1 ? 11 : 9.5;
    const want = new THREE.Vector3(p.x + Math.sin(this.yaw) * dist, p.y + 5.5, p.z + Math.cos(this.yaw) * dist);
    want.y = Math.max(want.y, this.world.height(want.x, want.z) + 1.5);
    if (snap) this.camera.position.copy(want);
    else this.camera.position.lerp(want, Math.min(1, dt * 8));
    this.camera.lookAt(p.x, p.y + 1.6, p.z);
    this.sun.position.set(p.x + 30, p.y + 50, p.z + 20);
    this.sun.target.position.copy(p);
  }

  // ---------------------------------------------------------------- hud

  private guide(): HudState['guide'] {
    const p = this.player.pos;
    let best: { text: string; x: number; z: number; d: number } | null = null;
    const offer = (text: string, x: number, z: number) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (!best || d < best.d) best = { text, x, z, d };
    };
    const npcById = (id: string) => this.npcs.find((n) => n.def.id === id);
    this.tasks.forEach((t, i) => {
      const giver = npcById(t.def.giver);
      if (t.status === 'ready' && giver) offer(`Return to ${giver.def.name}`, giver.pos.x, giver.pos.z);
      if (t.status !== 'active') return;
      if (t.def.type === 'deliver') {
        const to = npcById(t.def.to ?? '');
        if (to) offer(`Deliver to ${to.def.name}`, to.pos.x, to.pos.z);
      } else if (t.def.type === 'beacon' && t.beacon) offer('Light the beacon', t.beacon.pos.x, t.beacon.pos.z);
      else if (t.def.type === 'gather') {
        for (const k of this.pickups) if (k.kind === 'shard' && k.task === i) offer('Find a glowshard', k.pos.x, k.pos.z);
      } else if (t.def.type === 'defeat') {
        const e = this.nearestEnemy(200, Math.PI);
        if (e) offer('Defeat a thornling', e.pos.x, e.pos.z);
      }
    });
    if (!best) {
      for (const t of this.tasks) {
        const giver = npcById(t.def.giver);
        if (t.status === 'open' && giver) offer(`Talk to ${giver.def.name}`, giver.pos.x, giver.pos.z);
      }
    }
    if (!best) return null;
    const b = best as { text: string; x: number; z: number; d: number };
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    return { text: b.text, angle: Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz), dist: Math.round(b.d) };
  }

  private pushHud(): void {
    if (!this.level) return;
    this.hooks.hud({
      health: Math.ceil(this.player.health),
      maxHealth: this.player.maxHealth,
      coins: this.coins,
      coinsTotal: this.level.coins,
      tasks: this.tasks.filter((s) => s.status === 'done').length,
      tasksTotal: this.tasks.length,
      score: this.score(),
      danger: this.danger(),
      weapon: this.weapon,
      guide: this.guide(),
      taskList: this.tasks.map((t) => ({ text: t.def.text, status: t.status, progress: this.progressText(t) })),
    });
  }

  get playing(): boolean {
    return this.running && !this.paused;
  }

  /** Spins the camera slowly around the player; used for the menu backdrop and the cover shot. */
  orbit(dt: number): void {
    if (!this.world) return;
    this.yaw += dt * 0.08;
    this.placeCamera(false, dt);
  }
}

