// The spells, and how a drawn shape is recognised as one of them.

import type { Species } from './builds.ts';

export interface Spell { name: string; shape: string; does: string; mana: number; rest: number; color: string }
/** `mana` is the price. Everyone has 100, and it comes back over time. `rest` is how many seconds before you can cast that one again. */
export const SPELLS = {
  comet:   { name: 'Fireball',   shape: 'Line',      does: 'Flies the way you drew it',       mana: 18, rest: 2.5, color: '#ffa03a' },
  zap:     { name: 'Lightning',  shape: 'Zigzag',    does: 'Stuns the nearest foe in sight',  mana: 30, rest: 6, color: '#ffef5a' },
  meteor:  { name: 'Meteor',     shape: 'Triangle',  does: 'A giant boulder. Its middle stuns', mana: 30, rest: 8, color: '#ff5a3a' },
  shield:  { name: 'Shield',     shape: 'Circle',    does: 'Blocks a hit, but fades fast',    mana: 25, rest: 10, color: '#5fd4ff' },
  wall:    { name: 'Stone Wall', shape: 'Arrow up',  does: 'Rises where you draw it, near you', mana: 20, rest: 7, color: '#c9c2b4' },
  heal:    { name: 'Heal',       shape: 'V',         does: 'Brings back some health',         mana: 45, rest: 14, color: '#ff6ad5' },
  special: { name: 'Special',    shape: 'Star',      does: 'Every monkey has its own',        mana: 25, rest: 10, color: '#7dff8a' },
} as const satisfies Record<string, Spell>;
/** What the star does for each monkey. How strong they are is at the top of brawl.ts. */
export const SPECIALS: Record<Species, { name: string; does: string }> = {
  gorilla:   { name: 'Ground Pound', does: 'Hops and stomps, stunning everyone close by' },
  orangutan: { name: 'Vine Yank',   does: 'Pulls in the nearest foe and tangles their feet' },
  chimp:     { name: 'Vanish',      does: 'Turns invisible. Your first slap hurts twice as much' },
  gibbon:    { name: 'Long Arms',   does: 'Even longer arms for 7 seconds' },
  capuchin:  { name: 'Fire Frenzy', does: 'For 6 seconds: only fireballs, but half price and no rest' },
};
export type SpellName = keyof typeof SPELLS;
export const SPELL_LIST = Object.keys(SPELLS) as SpellName[];

export interface Point { x: number; y: number }
const length = (p: Point[]) => p.reduce((sum, q, i) => (i ? sum + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);

/** The same path as `count` evenly spaced points, so drawing fast or slowly makes no difference. */
function resample(path: Point[], count: number): Point[] {
  const gap = length(path) / (count - 1);
  const out = [path[0]];
  let left = gap;
  for (let i = 1; i < path.length; i++) {
    let from = path[i - 1];
    const to = path[i];
    let far = Math.hypot(to.x - from.x, to.y - from.y);
    while (far >= left && out.length < count) {
      from = { x: from.x + ((to.x - from.x) * left) / far, y: from.y + ((to.y - from.y) * left) / far };
      out.push(from);
      far = Math.hypot(to.x - from.x, to.y - from.y);
      left = gap;
    }
    left -= far;
  }
  while (out.length < count) out.push(path.at(-1)!);
  return out;
}

/** The points where a path really bends (Ramer-Douglas-Peucker). Wobbles smaller than `slack` are ignored. */
function corners(path: Point[], slack: number): Point[] {
  const [a, b] = [path[0], path.at(-1)!];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  let worst = 0;
  let at = 0;
  for (let i = 1; i < path.length - 1; i++) {
    const p = path[i];
    const off = chord < 1e-6 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / chord;
    if (off > worst) { worst = off; at = i; }
  }
  if (worst <= slack) return [a, b];
  return [...corners(path.slice(0, at + 1), slack).slice(0, -1), ...corners(path.slice(at), slack)];
}

/** How far each step of a path turns from the last, in radians: positive one way, negative the other. */
function turns(p: Point[]): number[] {
  const out: number[] = [];
  for (let i = 2; i < p.length; i++) {
    let t = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x) - Math.atan2(p[i - 1].y - p[i - 2].y, p[i - 1].x - p[i - 2].x);
    t -= Math.round(t / (Math.PI * 2)) * Math.PI * 2;
    out.push(t);
  }
  return out;
}

function area(loop: Point[]): number {
  return Math.abs(loop.reduce((sum, p, i) => { const q = loop[(i + 1) % loop.length]; return sum + p.x * q.y - q.x * p.y; }, 0)) / 2;
}
/** How often a loop comes in toward its middle and goes out again: never for a circle, three times for a triangle, five for a star. */
function dips(loop: Point[]): number {
  const middle = { x: loop.reduce((s, p) => s + p.x, 0) / loop.length, y: loop.reduce((s, p) => s + p.y, 0) / loop.length };
  const far = loop.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y));
  const most = Math.max(...far);
  let count = 0;
  let out = false;
  for (const f of [...far, ...far]) { // twice around, so it does not matter where the line starts
    if (f > most * 0.74) out = true;
    else if (f < most * 0.62 && out) { out = false; count++; }
  }
  return count / 2;
}
/** The area of the smallest box, at any angle, that the points fit in. */
function tightestBox(points: Point[]): number {
  let best = Infinity;
  for (let a = 0; a < Math.PI / 2; a += Math.PI / 48) {
    const u = points.map((p) => p.x * Math.cos(a) + p.y * Math.sin(a));
    const v = points.map((p) => p.y * Math.cos(a) - p.x * Math.sin(a));
    best = Math.min(best, (Math.max(...u) - Math.min(...u)) * (Math.max(...v) - Math.min(...v)));
  }
  return best;
}

/**
 * Works out which spell a drawing is, or null. It looks at how the line behaves (does it close, how far does it
 * turn, does it change direction) and not at a picture, so size, speed, direction and a bit of tilt do not matter.
 */
export function recognize(raw: Point[]): SpellName | null {
  if (raw.length < 2) return null;
  const total = length(raw);
  if (total < 1e-6) return null;
  const path = resample(raw, 48);
  const smooth = path.map((p, i) => {
    const near = path.slice(Math.max(0, i - 1), i + 2);
    return i === 0 || i === 47 ? p : { x: near.reduce((s, q) => s + q.x, 0) / near.length, y: near.reduce((s, q) => s + q.y, 0) / near.length };
  });
  const [xs, ys] = [path.map((p) => p.x), path.map((p) => p.y)];
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const ends = Math.hypot(path[47].x - path[0].x, path[47].y - path[0].y);

  if (ends / total > 0.9) return 'comet';

  // A star has at least four sharp points, all turning the same way. A zigzag's points take turns, a triangle only
  // has three, and the inside of a spiral has much shorter sides than the outside.
  const bent = corners(smooth, size * 0.11);
  const points = turns(bent).filter((t) => Math.abs(t) > 1.7);
  const sides = bent.slice(1).map((p, i) => Math.hypot(p.x - bent[i].x, p.y - bent[i].y)).slice(1, -1); // the first and last may be cut short
  const turned = Math.abs(points.reduce((a, b) => a + b, 0));
  if (points.length >= 3 && turned > 7 && ends / size < 0.65 && Math.min(...sides) > Math.max(...sides) * 0.45) return 'special';

  // Going round and round makes the turning pile up well past one full circle.
  const around = Math.abs(turns(resample(smooth, 32)).reduce((a, b) => a + b, 0));
  if (around > Math.PI * 2 * 1.45) return null;

  const bends = turns(bent).filter((t) => Math.abs(t) > 0.5);
  const flips = bends.filter((t, i) => i > 0 && Math.sign(t) !== Math.sign(bends[i - 1])).length;
  if (ends / size < 0.42 && dips(resample(raw, 96)) >= 4) return 'special'; // a star drawn around its outside
  if (flips >= 1 && ends / total > 0.12) return 'zap';

  // A loop. How much of its tightest box does it fill? A triangle half, a circle about 79%.
  if (ends / size < 0.42 && around > Math.PI * 0.95) {
    const fill = area(path) / tightestBox(path);
    if (fill > 0.64) return 'shield';
    return fill > 0.3 ? 'meteor' : null;
  }
  if (bends.length >= 1 && bends.length <= 2 && flips === 0 && around > 0.9 && around < Math.PI) {
    // One bend. Does it point up or down?
    const middle = (path[0].y + path[47].y) / 2;
    const tip = path.reduce((a, p) => (Math.abs(p.y - middle) > Math.abs(a - middle) ? p.y : a), middle);
    return tip > middle ? 'heal' : 'wall';
  }
  return null;
}

/** A tidy version of each shape, for the spellbook. Coordinates run from 0 to 1. */
export function outline(spell: SpellName): Point[] {
  const points = (list: number[][]) => list.map(([x, y]) => ({ x, y }));
  switch (spell) {
    case 'comet': return points([[0.12, 0.85], [0.88, 0.15]]);
    case 'heal': return points([[0.12, 0.15], [0.5, 0.88], [0.88, 0.15]]);
    case 'wall': return points([[0.12, 0.85], [0.5, 0.12], [0.88, 0.85]]);
    case 'special': return Array.from({ length: 6 }, (_, i) => ({ x: 0.5 + Math.sin(i * Math.PI * 0.8 + Math.PI * 1.2) * 0.45, y: 0.53 - Math.cos(i * Math.PI * 0.8 + Math.PI * 1.2) * 0.45 }));
    case 'meteor': return points([[0.5, 0.12], [0.92, 0.85], [0.08, 0.85], [0.5, 0.12]]);
    case 'zap': return points([[0.2, 0.1], [0.8, 0.36], [0.2, 0.64], [0.8, 0.9]]);
    case 'shield': return Array.from({ length: 33 }, (_, i) => ({ x: 0.5 + Math.sin((i / 32) * Math.PI * 2) * 0.4, y: 0.5 - Math.cos((i / 32) * Math.PI * 2) * 0.4 }));
  }
}
