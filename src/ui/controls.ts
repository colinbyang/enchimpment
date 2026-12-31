import type { Input } from '../engine/brawl.ts';
import { recognize, type Point, type SpellName } from '../engine/spells.ts';
import { POWER_LIST, type PowerName } from '../engine/shop.ts';
import { ACTION_LIST, type Action, type Binds } from './binds.ts';

const MOVES: Partial<Record<Action, [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
type Button = 'hit' | 'swing' | 'dash';
const REACH = 46;  // how far a thumb travels for full speed, in pixels
const EARLY = 160; // a press this many milliseconds too early still counts
const TAP = 14;    // a stroke shorter than this many pixels is a tap

export interface Parts {
  area: HTMLElement;
  buttons: Record<Button, HTMLElement>;
  knob: HTMLElement;
  ink: SVGPolylineElement;
}

/**
 * Keyboard, mouse and touch, boiled down to a direction, three buttons and a drawn spell.
 * Keys and mouse buttons do whatever `binds` says. On a phone the left side of the screen moves you and the right side draws.
 */
export class Controls {
  private codes = new Map<string, Action>();
  private down = new Set<string>(); // keys, mouse buttons and thumb buttons being held
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private pressed: Record<Button, number> = { hit: -1000, swing: -1000, dash: -1000 };
  private stroke: { by: string; points: Point[] } | null = null; // `by` is the key, button or finger drawing it
  private mouse: Point = { x: innerWidth / 2, y: innerHeight / 2 };
  private spell: { name: SpellName; aim: number; far: number } | null = null;
  private order: PowerName | null = null;
  private ink: SVGPolylineElement;
  private tilt: number;
  private watch: (spell: SpellName | null, done: boolean) => void;
  private place: (at: Point, finger: boolean) => { aim: number; far: number };

  /** `watch` hears what the drawing looks like so far, and then what it turned out to be. `place` turns a spot on the screen into one on the ground, seen from the player. */
  constructor({ area, buttons, knob, ink }: Parts, binds: Binds, tilt: number, watch: (spell: SpellName | null, done: boolean) => void, place: Controls['place'], signal: AbortSignal) {
    this.ink = ink;
    this.tilt = tilt;
    this.watch = watch;
    this.place = place;
    for (const a of ACTION_LIST) for (const code of binds[a]) this.codes.set(code, a);

    // Keys and mouse buttons.
    const press = (code: string) => {
      const action = this.codes.get(code);
      if (!action) return false;
      this.down.add(code);
      if (action === 'draw') this.begin(code, this.mouse);
      else if (action in this.pressed) this.pressed[action as Button] = performance.now();
      else if (action.startsWith('make')) this.buy(POWER_LIST[Number(action.slice(4)) - 1]);
      return true;
    };
    const release = (code: string) => { this.down.delete(code); this.finish(code); };
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey) return;
      if (e.repeat ? this.codes.has(e.code) : press(e.code)) e.preventDefault(); // no page scrolling, and Space must not press a focused menu button
    }, { signal });
    addEventListener('keyup', (e) => release(e.code), { signal });
    area.addEventListener('mousedown', (e) => { e.preventDefault(); this.mouse = { x: e.clientX, y: e.clientY }; press(`Mouse${e.button}`); }, { signal });
    addEventListener('mouseup', (e) => { if (e.button > 2) e.preventDefault(); release(`Mouse${e.button}`); }, { signal }); // the side buttons would go back a page
    addEventListener('mousemove', (e) => {
      this.mouse = { x: e.clientX, y: e.clientY };
      if (this.stroke && !this.stroke.by.startsWith('finger')) this.extend(this.mouse);
    }, { signal });
    addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    addEventListener('blur', () => { this.down.clear(); this.cancel(); }, { signal });

    // Thumbs. Stopping the default keeps the browser from sending pretend mouse clicks as well.
    for (const b of ['hit', 'swing', 'dash'] as const) {
      buttons[b].addEventListener('pointerdown', (e) => { e.preventDefault(); this.pressed[b] = performance.now(); this.down.add(b); }, { signal });
      for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) buttons[b].addEventListener(type, () => this.down.delete(b), { signal });
    }
    area.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      if (e.clientX < innerWidth * 0.45) {
        if (this.stick) return;
        this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        knob.style.left = `${e.clientX}px`;
        knob.style.top = `${e.clientY}px`;
        knob.hidden = false;
      } else this.begin(`finger${e.pointerId}`, { x: e.clientX, y: e.clientY });
      try { area.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
    }, { signal });
    area.addEventListener('pointermove', (e) => {
      const s = this.stick;
      if (s?.id === e.pointerId) {
        const far = Math.max(1, Math.hypot(e.clientX - s.x, e.clientY - s.y) / REACH);
        s.dx = (e.clientX - s.x) / REACH / far;
        s.dy = (e.clientY - s.y) / REACH / far;
        knob.style.setProperty('--x', `${s.dx * REACH}px`);
        knob.style.setProperty('--y', `${s.dy * REACH}px`);
      }
      if (this.stroke?.by === `finger${e.pointerId}`) this.extend({ x: e.clientX, y: e.clientY });
    }, { signal });
    const drop = (e: PointerEvent) => {
      if (this.stick?.id !== e.pointerId) return;
      this.stick = null;
      knob.hidden = true;
      knob.style.setProperty('--x', '0px');
      knob.style.setProperty('--y', '0px');
    };
    addEventListener('pointerup', (e) => { drop(e); this.finish(`finger${e.pointerId}`); }, { signal });
    addEventListener('pointercancel', (e) => { drop(e); if (this.stroke?.by === `finger${e.pointerId}`) this.cancel(); }, { signal });
    signal.addEventListener('abort', () => { this.stroke = null; this.showInk(); });
  }

  private showInk() { this.ink.setAttribute('points', this.stroke?.points.map((p) => `${p.x},${p.y}`).join(' ') ?? ''); }
  private size() { const p = this.stroke!.points; return Math.max(...p.map((q) => Math.hypot(q.x - p[0].x, q.y - p[0].y))); }
  private begin(by: string, at: Point) { if (!this.stroke) this.stroke = { by, points: [at] }; }
  private cancel() {
    if (!this.stroke) return;
    this.stroke = null;
    this.showInk();
    this.watch(null, false);
  }
  private extend(at: Point) {
    const { points } = this.stroke!;
    const last = points.at(-1)!;
    if (Math.hypot(at.x - last.x, at.y - last.y) < 3) return;
    points.push(at);
    this.showInk();
    if (this.size() > TAP * 2) this.watch(recognize(points), false);
  }
  private finish(by: string) {
    if (this.stroke?.by !== by) return;
    const { points } = this.stroke;
    if (this.size() <= TAP) {
      this.cancel();
      if (by.startsWith('finger')) this.pressed.hit = performance.now(); // a tap slaps
      return;
    }
    this.stroke = null;
    this.showInk();
    const name = recognize(points);
    const end = points.at(-1)!;
    const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
    const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    if (name === 'wall') this.spell = { name, ...this.place(middle, by.startsWith('finger')) };
    else if (name) this.spell = { name, aim: Math.atan2(end.x - points[0].x, (end.y - points[0].y) / this.tilt), far: 0 };
    this.watch(name, true);
  }

  /** Orders a powerup, as pressing its key does. */
  buy(power: PowerName) { this.order = power; }

  /** What the player wants right now. A spell or an order is handed over once. */
  read(): Input {
    let x = this.stick?.dx ?? 0;
    let z = this.stick?.dy ?? 0;
    const held = new Set([...this.down].map((code) => this.codes.get(code) ?? code));
    for (const a of ACTION_LIST) if (MOVES[a] && held.has(a)) { x += MOVES[a][0]; z += MOVES[a][1]; }
    const now = performance.now();
    const recent = (b: Button) => now - this.pressed[b] < EARLY;
    const { spell, order } = this;
    this.spell = null;
    this.order = null;
    return { x, z, hit: held.has('hit') || recent('hit'), swing: held.has('swing') || recent('swing'), dash: recent('dash'), spell: spell?.name ?? null, aim: spell?.aim ?? 0, far: spell?.far ?? 0, buy: order };
  }
}
