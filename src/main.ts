// Screens, HUD and input wiring for Shardvale.
import './style.css';
import { Game, type HudState, type RoundResult } from './game';
import { Sfx } from './audio';
import { loadIndex, loadLevel, type IndexEntry, type Level } from './level';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('scene');
const menu = $('menu');
const hud = $('hud');
const pauseScreen = $('pause');
const endScreen = $('end');
const touch = $('touch');
const levelSelect = $<HTMLSelectElement>('level');
const levelNote = $('level-note');
const startBtn = $<HTMLButtonElement>('start');
const toast = $('toast');
const prompt = $('prompt');
const muteBtn = $<HTMLButtonElement>('mute');
const taskPanel = $<HTMLDetailsElement>('task-panel');

const sfx = new Sfx();
let entries: IndexEntry[] = [];
let current: Level | null = null;
let toastTimer = 0;
let lastTasksKey = '';

const bestKey = (id: string) => `shardvale.best.${id}`;
const getBest = (id: string) => Number(localStorage.getItem(bestKey(id)) || 0);

const game = new Game(canvas, sfx, {
  hud: renderHud,
  toast: showToast,
  prompt: (text) => {
    prompt.hidden = !text;
    if (text) prompt.textContent = isTouch() ? text : `E: ${text}`;
    $('t-talk').classList.toggle('ready', !!text);
  },
  end: showEnd,
});

// ------------------------------------------------------------------ screens

function show(screen: 'menu' | 'play' | 'pause' | 'end'): void {
  menu.hidden = screen !== 'menu';
  hud.hidden = screen === 'menu';
  pauseScreen.hidden = screen !== 'pause';
  endScreen.hidden = screen !== 'end';
  touch.hidden = !(screen === 'play' && isTouch());
  document.body.dataset.screen = screen;
}

function isTouch(): boolean {
  return document.body.classList.contains('touch');
}

async function init(): Promise<void> {
  show('menu');
  try {
    entries = await loadIndex();
    levelSelect.innerHTML = '';
    entries.forEach((e, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = e.name;
      levelSelect.append(o);
    });
    const saved = Number(localStorage.getItem('shardvale.level') || 0);
    levelSelect.value = String(Math.min(entries.length - 1, Math.max(0, saved)));
    levelSelect.disabled = false;
    startBtn.disabled = false;
    updateNote();
  } catch (err) {
    levelNote.textContent = `Levels could not load (${err instanceof Error ? err.message : err}). Reload the page to try again.`;
  }
}

function updateNote(): void {
  const e = entries[Number(levelSelect.value)];
  if (!e) return;
  const best = getBest(e.id);
  levelNote.textContent = best > 0 ? `Best score here: ${best}` : 'No best score here yet';
}

async function startSelected(): Promise<void> {
  sfx.unlock();
  startBtn.disabled = true;
  const first = Number(levelSelect.value);
  localStorage.setItem('shardvale.level', String(first));
  const skipped: string[] = [];
  for (let k = 0; k < entries.length; k++) {
    const e = entries[(first + k) % entries.length];
    const { level, problem } = await loadLevel(e.id);
    if (level) {
      startBtn.disabled = false;
      begin(level);
      if (skipped.length) showToast(`Skipped ${skipped.join(', ')}: the level file did not pass its checks.`);
      return;
    }
    console.warn(`Skipping level ${e.id}: ${problem}`);
    skipped.push(e.name);
  }
  startBtn.disabled = false;
  levelNote.textContent = 'No level passed its checks. See LEVELS.md for the rules.';
}

function begin(level: Level): void {
  current = level;
  show('play');
  taskPanel.open = window.innerWidth >= 720;
  lastTasksKey = '';
  game.resize();
  game.start(level);
  showToast(`${level.name}. ${level.summary}`);
  canvas.focus({ preventScroll: true });
}

function pause(): void {
  if (!game.playing) return;
  game.paused = true;
  show('pause');
  $('resume').focus();
}

function resume(): void {
  game.paused = false;
  show('play');
  canvas.focus({ preventScroll: true });
}

function leaveToMenu(): void {
  game.leave();
  show('menu');
  updateNote();
  startBtn.focus();
}

function showEnd(r: RoundResult): void {
  if (!current) return;
  const prev = getBest(current.id);
  const best = Math.max(prev, r.score);
  localStorage.setItem(bestKey(current.id), String(best));
  $('end-title').textContent = r.won ? 'Adventure complete' : 'You were overwhelmed';
  $('end-line').textContent = r.won
    ? `Every villager on ${current.name} got their help.${r.score > prev ? ' New best score!' : ''}`
    : `The thornlings got the better of you.${r.score > prev ? ' Still, a new best score!' : ' Try again with what you learned.'}`;
  $('r-score').textContent = String(r.score);
  $('r-best').textContent = String(best);
  $('r-coins').textContent = `${r.coins} of ${r.coinsTotal}`;
  $('r-tasks').textContent = `${r.tasks} of ${r.tasksTotal}`;
  $('r-defeats').textContent = String(r.defeats);
  $('r-time').textContent = `${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}`;
  window.setTimeout(() => {
    show('end');
    $('again').focus();
  }, 700);
}

// ------------------------------------------------------------------ hud

function renderHud(s: HudState): void {
  $('hp-fill').style.transform = `scaleX(${Math.max(0, s.health / s.maxHealth)})`;
  $('hp-fill').classList.toggle('low', s.health / s.maxHealth < 0.3);
  $('hp-text').textContent = String(s.health);
  $('coins').textContent = `${s.coins}/${s.coinsTotal}`;
  $('tasks').textContent = `${s.tasks}/${s.tasksTotal}`;
  $('score').textContent = String(s.score);
  $('danger').textContent = String(s.danger);
  $('weapon').textContent = s.weapon === 'sword' ? 'Sword (Q to swap)' : 'Sling (Q to swap)';
  const swapBtn = $('t-swap');
  swapBtn.textContent = s.weapon === 'sword' ? 'Sword' : 'Sling';
  swapBtn.setAttribute('aria-label', `Swap weapon, holding ${s.weapon}`);
  const guide = $('guide');
  guide.hidden = !s.guide;
  if (s.guide) {
    $('guide-arrow').style.transform = `rotate(${s.guide.angle}rad)`;
    $('guide-text').textContent = `${s.guide.text}, ${s.guide.dist} m`;
  }
  const key = s.taskList.map((t) => t.status + t.progress).join('|');
  if (key !== lastTasksKey) {
    lastTasksKey = key;
    taskPanel.querySelector('summary')!.textContent = `Task list, ${s.tasks} of ${s.tasksTotal} done`;
    const list = $('task-list');
    list.innerHTML = '';
    for (const t of s.taskList) {
      const li = document.createElement('li');
      li.className = `task ${t.status}`;
      const text = document.createElement('span');
      text.textContent = t.text;
      const prog = document.createElement('span');
      prog.className = 'task-progress';
      prog.textContent = t.progress;
      li.append(text, prog);
      list.append(li);
    }
  }
}

function showToast(msg: string): void {
  toast.textContent = msg;
  toast.classList.add('on');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('on'), 4200);
}

// ------------------------------------------------------------------ input

const keys = new Set<string>();
const joy = { x: 0, z: 0 };

function syncInput(): void {
  const k = (c: string) => (keys.has(c) ? 1 : 0);
  const kx = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft');
  const kz = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown');
  game.input.x = Math.max(-1, Math.min(1, kx + joy.x));
  game.input.z = Math.max(-1, Math.min(1, kz + joy.z));
  game.input.turn = k('KeyZ') - k('KeyX');
}

window.addEventListener('keydown', (e) => {
  const playing = document.body.dataset.screen === 'play';
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (playing) pause();
    else if (document.body.dataset.screen === 'pause') resume();
    return;
  }
  if (e.code === 'KeyM') {
    toggleMute();
    return;
  }
  if (!playing) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Space' || e.code === 'KeyJ') game.attack();
  else if (e.code === 'KeyE' || e.code === 'Enter') game.interact();
  else if (e.code === 'KeyQ' || e.code === 'Digit1' || e.code === 'Digit2') game.swap();
  keys.add(e.code);
  syncInput();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  syncInput();
});
window.addEventListener('blur', () => {
  keys.clear();
  syncInput();
});

// drag to look, click or tap to attack
let look: { id: number; x: number; y: number; moved: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (document.body.dataset.screen !== 'play' || look) return;
  look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!look || e.pointerId !== look.id) return;
  const dx = e.clientX - look.x;
  look.moved += Math.abs(dx) + Math.abs(e.clientY - look.y);
  look.x = e.clientX;
  look.y = e.clientY;
  game.yaw -= dx * (e.pointerType === 'touch' ? 0.008 : 0.006);
});
const endLook = (e: PointerEvent) => {
  if (!look || e.pointerId !== look.id) return;
  if (look.moved < 8 && e.type === 'pointerup') game.attack();
  look = null;
};
canvas.addEventListener('pointerup', endLook);
canvas.addEventListener('pointercancel', endLook);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// on-screen stick
const stick = $('stick');
const knob = $('knob');
let stickId: number | null = null;
function moveStick(e: PointerEvent): void {
  const r = stick.getBoundingClientRect();
  const max = r.width / 2;
  let dx = e.clientX - (r.left + max);
  let dy = e.clientY - (r.top + max);
  const d = Math.hypot(dx, dy);
  if (d > max) {
    dx = (dx / d) * max;
    dy = (dy / d) * max;
  }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  joy.x = dx / max;
  joy.z = -dy / max;
  syncInput();
}
stick.addEventListener('pointerdown', (e) => {
  stickId = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  moveStick(e);
});
stick.addEventListener('pointermove', (e) => {
  if (e.pointerId === stickId) moveStick(e);
});
const releaseStick = (e: PointerEvent) => {
  if (e.pointerId !== stickId) return;
  stickId = null;
  joy.x = joy.z = 0;
  knob.style.transform = '';
  syncInput();
};
stick.addEventListener('pointerup', releaseStick);
stick.addEventListener('pointercancel', releaseStick);

const tap = (id: string, fn: () => void) =>
  $(id).addEventListener('pointerdown', (e) => {
    e.preventDefault();
    fn();
  });
tap('t-attack', () => game.attack());
tap('t-swap', () => game.swap());
tap('t-talk', () => game.interact());
// keyboard activation of the touch buttons still works through click
$('t-attack').addEventListener('click', (e) => e.detail === 0 && game.attack());

window.addEventListener(
  'touchstart',
  () => {
    if (!document.body.classList.contains('touch')) {
      document.body.classList.add('touch');
      if (document.body.dataset.screen === 'play') touch.hidden = false;
    }
  },
  { passive: true },
);
if (window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

// ------------------------------------------------------------------ buttons

function toggleMute(): void {
  sfx.setMuted(!sfx.muted);
  renderMute();
}
function renderMute(): void {
  muteBtn.setAttribute('aria-pressed', String(sfx.muted));
  muteBtn.setAttribute('aria-label', sfx.muted ? 'Sound off' : 'Sound on');
  muteBtn.classList.toggle('muted', sfx.muted);
}
renderMute();

muteBtn.addEventListener('click', () => {
  sfx.unlock();
  toggleMute();
});
$('pause-btn').addEventListener('click', pause);
$('resume').addEventListener('click', resume);
$('restart').addEventListener('click', () => {
  game.leave();
  if (current) begin(current);
});
$('leave').addEventListener('click', leaveToMenu);
$('again').addEventListener('click', () => {
  sfx.unlock();
  if (current) begin(current);
});
$('to-menu').addEventListener('click', () => {
  show('menu');
  updateNote();
  startBtn.focus();
});
startBtn.addEventListener('click', () => void startSelected());
levelSelect.addEventListener('change', updateNote);

window.addEventListener('resize', () => game.resize());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});

// for automated checks and the cover shot: a read-only peek at the current screen
(window as unknown as { __shardvale: unknown }).__shardvale = { game, screen: () => document.body.dataset.screen };

void init();
