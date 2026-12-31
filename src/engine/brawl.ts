import { BUILDS, type Species } from './builds.ts';
import { makeRandom } from './rng.ts';
import { POCKET, WILD, SHOPS, SHOP_REACH, canMake, emptyBag, priceOf, type Bag, type ItemName, type PowerName } from './shop.ts';
import { SPELLS, SPELL_LIST, type SpellName } from './spells.ts';

// The duel, as a simulation that moves in fixed steps ("ticks"), 60 per second.
// The same starting state and inputs always give the same result, so a server can run it
// and every player will agree on what happened.

export const TICKS = 60;
const DT = 1 / TICKS;
export const BODY = 0.34;      // radius of a monkey
export const WORLD = 11.5;     // radius of the clearing
export const MANA = 100;
const MANA_BACK = 8;           // mana per second, before a monkey's magic

/** The big trees you can hide behind and swing around. */
export const TREES = [
  { x: 0, z: 0, r: 0.95 }, { x: 4.2, z: 1.2, r: 0.6 }, { x: -3.6, z: 2.8, r: 0.65 }, { x: 2.2, z: -4.4, r: 0.6 },
  { x: -3.4, z: -3.6, r: 0.7 }, { x: 7.4, z: -2.8, r: 0.65 }, { x: -7.8, z: 0.2, r: 0.7 }, { x: 1.2, z: 6.2, r: 0.65 },
  { x: 8.2, z: 3.2, r: 0.6 }, { x: -3.2, z: 8.2, r: 0.6 }, { x: -1.2, z: -8.2, r: 0.65 }, { x: -8.6, z: -3.9, r: 0.6 }, { x: 3.6, z: -8.8, r: 0.65 },
];

/** The dash, in ticks. You can be hit as it starts; the end of it, and a moment after, is safe. */
export const DASH = { ticks: 12, safeAt: 6, grace: 8, rest: 90 };
/** Swinging: how long you can hold on, how high up you are, and the flight after you let go. */
export const SWING = { ticks: 100, height: 1.05, fling: 22, flingSpeed: 9.5, safe: 8, rest: 30, knocked: 75 }; // a hit up there costs you at least `knocked` ticks of stun
/**
 * Dashing in the middle of that flight shoots you to the next tree, which you catch by yourself. You have `grip` ticks to take hold of the
 * swing button again. That second tree makes you faster and your kick harder, but your arms get tired sooner. After `most` of these you have to land, and leave the trees alone for `rest` ticks.
 */
export const LEAP = { range: 6.5, wide: 1.05, speed: 13, grip: 30, most: 1, rest: 90, quicker: 0.1, kick: 9, harder: 4, tired: 0.75 };
/** A giant boulder from the sky. Whoever is within `core` of its middle gets stunned; at the edge it only hurts and shoves. */
export const METEOR = { ticks: 50, radius: 1.6, core: 0.7, stun: 90 };
/** Coconuts fall by themselves, `soonest` to `latest` seconds apart, which is about as often as one more twig, rock or mushroom turns up. They hit whoever is there. If one misses, it can be picked up. */
export const COCONUT = { ticks: 62, radius: 1.1, damage: 18, stun: 45, sniff: 5, soonest: 7, latest: 17 }; // it goes for monkeys this close to the tree
/** A wide wall that grinds its way up out of the ground. It stops things once it is half way. */
export const WALL = { ticks: 540, r: 0.36, stones: 6, rise: 32, near: 0.9, range: 2.6 }; // it can be put this far away: about two monkeys
/** Late in a duel the forest burns, from the outside in, so nobody can hide forever. Times in seconds. */
export const FIRE = { from: 50, until: 85, smallest: 2, damage: 14 };
/** The jetpack: ticks going up, the longest you can hang there aiming, and coming down. Landing leaves you dizzy. */
export const JET = { up: 36, aim: 210, drop: 32, height: 14, speed: 9, radius: 2, damage: 36, dizzy: 55 };
export const SMOOTHIE = { heal: 60 };
export const DUST = { ticks: 420, speed: 2.3 };
export const JELLY = { ticks: 480, hurt: 0.55 }; // `hurt` is the share of the damage that gets through
export const BURGER = { ticks: 480, hurt: 0.65, reach: 1.5, power: 1.7 };
/** Black pill: everyone this close to you is mogged, which leaves them this share of their speed and of the damage they do. */
export const MOG = { ticks: 480, radius: 3.6, slow: 0.5, weak: 0.5 };
const LITTER = 9;        // twigs, rocks and mushrooms lying around at once
const GROW = 4 * TICKS; // how often a new one turns up
const SHIELD = 150;
/** The star spells. Gorilla: a small hop, and a stomp that hits all around. Orangutan: a vine that pulls. Chimp: turning invisible. Gibbon: even longer arms. Capuchin: nothing but fireballs, without a rest. */
export const POUND = { ticks: 24, height: 0.8, radius: 2.6, damage: 18, stun: 120 };
export const YANK = { range: 8, damage: 8, stun: 45, tangle: 150, slow: 0.5 };
/** Slapping, kicking or casting gives you away. The slap that does it hurts `backstab` times as much. */
export const VEIL = { ticks: 270, backstab: 2 };
export const STRETCH = { ticks: 420, reach: 1.4 }; // slaps reach further, but hurt just the same
export const FRENZY = { ticks: 360, price: 0.5 };
/** The perfect dash: press it this many ticks before or after a hit lands and you dash right out of the stun. The hit still hurts. Presses less than `gap` ticks apart count as one, so hammering the button does not work. */
export const PERFECT = { early: 6, late: 12, gap: 20 };
/** Slaps in a row, less than `gap` ticks apart, stun less and push further each time. So a combo is strong, but it always ends. */
export const COMBO = { gap: 75, stun: 0.85, push: 0.12 };
/** Casting while you are being knocked about breaks you free, and nothing can touch you for this many ticks. */
export const FREE = 24;
const HEAL = { ticks: 90, amount: 20 };

export interface Fighter {
  id: number;
  species: Species;
  x: number; z: number; y: number; // y is height: above 0 while swinging
  vx: number; vz: number;
  facing: number;        // radians: 0 looks toward the camera
  health: number;
  mana: number;
  cool: Record<SpellName, number>; // ticks until each spell can be cast again
  bag: Bag;
  jet: 'up' | 'aim' | 'drop' | null; // flying on a jetpack; x and z are where it will land
  jetAt: number;         // ticks into that part of the flight
  stomped: boolean;      // stunned by a ground pound: no spell breaks it, but the next hit does
  daze: number;          // ticks of seeing spirals after landing; no hit can cut it short
  fast: number;          // ticks of mushroom dust left
  jelly: number;         // ticks of being jelly left
  burger: number;        // ticks of being big, strong and too full for magic left
  mog: number;           // ticks of being unbearably handsome left
  mogged: boolean;       // somebody like that is close by
  stun: number;          // ticks left without control
  slipping: boolean;
  act: 'slap' | null;
  at: number;            // ticks into that act
  arm: number;           // which arm slaps next, 0 or 1
  struck: number[];      // who this slap (or flying kick) has hit already
  swing: number;         // index of the tree it is swinging around, or -1
  swingAngle: number; swingFar: number; swingDir: number; swingLeft: number;
  swingRest: number;     // ticks until it can catch a tree again
  swingLast: number;     // the tree it let go of last
  leap: number;          // the tree it is shooting toward in the middle of a flight, or -1
  chain: number;         // trees caught in a row without landing, after the first
  grip: number;          // ticks it holds on without the button, just after such a catch
  dash: number;          // ticks left in the current dash
  dashX: number; dashZ: number;
  flung: boolean;        // the dash came from letting go of a tree, so it kicks whoever it meets
  safe: number;          // ticks left in which nothing can hit or trip this monkey
  rest: number;          // ticks until it can dash again
  dashAt: number;        // the tick on which the dash button went down
  dashSeen: number;      // the last tick on which it was down
  hitAt: number;         // the tick of a hit that a perfect dash can still get out of
  shield: number;        // ticks left
  pound: number;         // ticks until a ground pound lands
  tangled: number;       // ticks of having vines around its feet left
  combo: number;         // slaps taken in a row
  comboAt: number;       // the tick of the last one
  stretch: number;       // ticks of extra long arms left
  frenzy: number;        // ticks of quick, cheap fireballs left, and of no other spells
  veil: number;          // ticks of being invisible left
  ambush: boolean;       // this slap came out of nowhere
  healing: number;       // ticks of healing left
  out: boolean;          // no health left: now a ghost
  wait: number;          // ticks until a ghost can drop another peel
  lastHitBy: number | null;
  lastHitTick: number;
  stats: Stats;
}
export interface Stats { knockouts: number; damage: number; magic: number; swings: number; haunts: number; burnt: number; crafts: number }
export interface Peel { x: number; z: number; owner: number }
export interface Comet { key: number; x: number; z: number; vx: number; vz: number; left: number; owner: number }
export interface Meteor { key: number; x: number; z: number; left: number; owner: number }
export interface Coconut { key: number; x: number; z: number; left: number }
export interface Item { key: number; kind: ItemName; x: number; z: number }
export interface Wall { key: number; x: number; z: number; left: number; angle: number }
export interface BrawlState {
  tick: number;
  practice: boolean;     // no fire, and whoever is beaten comes back
  fighters: Fighter[];
  peels: Peel[];
  comets: Comet[];
  meteors: Meteor[];
  coconuts: Coconut[];
  nextCoconut: number;   // the tick on which one falls by itself; 0 until that is decided
  items: Item[];         // lying on the ground
  made: number;          // how many items there have been, to number them
  walls: Wall[];         // single stones; one spell makes several
  order: number[];       // who was beaten, first to last
  over: boolean;
  winner: number;        // -1 until it is over
}
/** `aim` is the way a fireball flies, or the way to where a wall was drawn, which is `far` away. If that is 0 the wall goes right in front.
 * `swing` is true for as long as the button is down: it catches a tree in reach, and letting go lets go. */
export interface Input { x: number; z: number; hit: boolean; swing: boolean; dash: boolean; spell: SpellName | null; aim: number; far: number; buy: PowerName | null }
export const IDLE: Input = { x: 0, z: 0, hit: false, swing: false, dash: false, spell: null, aim: 0, far: 0, buy: null };

export type Cause = 'slap' | 'kick' | 'slam' | 'comet' | 'meteor' | 'zap' | 'fire' | 'coconut' | 'crash' | 'block' | 'yank';
export type BrawlEvent =
  | { type: 'slap' | 'swing' | 'fling' | 'leap' | 'return' | 'healed' | 'free' | 'reveal'; id: number }
  | { type: 'dash'; id: number; angle: number }
  | { type: 'perfect'; id: number } // dashed right out of a hit
  | { type: 'dodge' | 'block'; id: number; by: number }
  | { type: 'mogged'; id: number }
  | { type: 'knocked'; id: number } // hit while hanging on a tree or shooting toward one
  | { type: 'feast'; id: number; health: number } // an orangutan got some health back
  | { type: 'hit'; by: number; id: number; x: number; z: number; force: number; damage: number; cause: Cause; jelly: boolean }
  | { type: 'fizzle'; id: number; why: 'mana' | 'rest' | 'items' | 'full' | 'healthy' | 'nobody' | 'stomped' | 'frenzy' }
  | { type: 'pickup'; id: number; kind: ItemName }
  | { type: 'craft'; id: number; power: PowerName }
  | { type: 'hurt'; id: number; damage: number; cause: Cause } // no attacker close by: trees and fire
  | { type: 'cast'; id: number; spell: SpellName }
  | { type: 'impact' | 'burst' | 'coconut' | 'crack' | 'land' | 'crash' | 'stomp'; x: number; z: number }
  | { type: 'peel'; owner: number; x: number; z: number }
  | { type: 'slip'; id: number; owner: number }
  | { type: 'beaten'; id: number; by: number | null; x: number; z: number }
  | { type: 'fire' }
  | { type: 'over'; winner: number };

export function startBrawl(species: Species[], practice = false): BrawlState {
  const state: BrawlState = {
    items: [], made: 0,
    tick: 0, practice, peels: [], comets: [], meteors: [], coconuts: [], nextCoconut: 0, walls: [], order: [], over: false, winner: -1,
    fighters: species.map((kind, id) => {
      const angle = ((id + 0.5) / species.length) * Math.PI * 2;
      const far = practice ? 4.6 : 9;
      const x = Math.sin(angle) * far;
      const z = Math.cos(angle) * far;
      return {
        id, species: kind, x, z, y: 0, vx: 0, vz: 0, facing: Math.atan2(-x, -z), health: BUILDS[kind].health, mana: MANA, stun: 0,
        cool: Object.fromEntries(SPELL_LIST.map((s) => [s, 0])) as Record<SpellName, number>, bag: emptyBag(), jet: null, jetAt: 0, stomped: false, daze: 0, fast: 0, jelly: 0, burger: 0, mog: 0, mogged: false, slipping: false,
        act: null, at: 0, arm: 0, struck: [],
        swing: -1, swingAngle: 0, swingFar: 0, swingDir: 1, swingLeft: 0, swingRest: 0, swingLast: -1, leap: -1, chain: 0, grip: 0,
        dash: 0, dashX: 0, dashZ: 0, flung: false, safe: 0, rest: 0, dashAt: -999, dashSeen: -999, hitAt: -999, shield: 0, pound: 0, tangled: 0, combo: 0, comboAt: -999, stretch: 0, frenzy: 0, veil: 0, ambush: false, healing: 0,
        out: false, wait: 0, lastHitBy: null, lastHitTick: -999,
        stats: { knockouts: 0, damage: 0, magic: 0, swings: 0, haunts: 0, burnt: 0, crafts: 0 },
      };
    }),
  };
  for (let i = 0; i < LITTER; i++) litter(state, i, true);
  return state;
}

/** How much of the clearing is not on fire. */
export function fireRadius(state: BrawlState): number {
  if (state.practice) return WORLD + 1;
  const t = (state.tick / TICKS - FIRE.from) / (FIRE.until - FIRE.from);
  return t <= 0 ? WORLD + 1 : WORLD - (WORLD - FIRE.smallest) * Math.min(1, t);
}

export const reachOf = (f: Fighter) => BUILDS[f.species].reach * (f.stretch > 0 ? STRETCH.reach : f.burger > 0 ? BURGER.reach : 1);
/** What a spell costs this monkey right now. */
/** During a fire frenzy, fireballs are the only spell there is. */
export const locked = (f: Fighter, spell: SpellName) => f.frenzy > 0 && spell !== 'comet';
export const manaFor = (f: Fighter, spell: SpellName) => SPELLS[spell].mana * (spell === 'comet' && f.frenzy > 0 ? FRENZY.price : 1);
/** The share of a hit that gets through. */
const soft = (f: Fighter) => Math.min(f.jelly > 0 ? JELLY.hurt : 1, f.burger > 0 ? BURGER.hurt : 1);
export const SLAP = { from: 0.28, to: 0.52 }; // the share of a slap in which it connects

interface Spot { x: number; z: number }
const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const turnTo = (from: number, to: number) => { const t = to - from; return t - Math.round(t / (Math.PI * 2)) * Math.PI * 2; };
const FIXED = [...TREES, ...SHOPS];
/** Everything solid: trees, huts, then conjured stones. */
export const solids = (state: BrawlState) => state.walls.length === 0 ? FIXED : [...FIXED, ...state.walls.filter((w) => w.left < WALL.ticks - WALL.rise / 2).map((w) => ({ x: w.x, z: w.z, r: WALL.r }))];

/** Is the straight line between two spots free of trees and walls? */
export function clear(state: BrawlState, a: Spot, b: Spot, width = 0.05): boolean {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const long = dx * dx + dz * dz || 1e-6;
  return solids(state).every((s) => {
    const t = Math.min(1, Math.max(0, ((s.x - a.x) * dx + (s.z - a.z) * dz) / long));
    return Math.hypot(a.x + dx * t - s.x, a.z + dz * t - s.z) > s.r + width;
  });
}
/** The nearest living monkey on the ground that can be seen, if any is close enough. */
export function nearestFoe(state: BrawlState, f: Fighter, within = 99, inSight = false): Fighter | null {
  const foes = state.fighters.filter((o) => o.id !== f.id && !o.out && !o.jet && o.veil === 0 && distance(o, f) < within && (!inSight || clear(state, f, o)));
  return foes.length ? foes.reduce((a, b) => (distance(a, f) <= distance(b, f) ? a : b)) : null;
}
/** The tree close enough to swing around, or -1. Long arms reach further. */
export function treeInReach(f: Fighter): number {
  let best = -1;
  let nearest = 0.85 + reachOf(f) * 0.6;
  TREES.forEach((t, i) => { const gap = distance(t, f) - t.r; if (gap < nearest) { nearest = gap; best = i; } });
  return best;
}
/** How far from the middle of a tree a monkey swings. */
const ringOf = (f: Fighter, tree: number) => TREES[tree].r + 0.7 + reachOf(f) * 0.25;
/** The tree a flying monkey would shoot to if it dashed toward `angle` now, and the way to fly so that it arrives already going around it. */
export function nextTree(state: BrawlState, f: Fighter, angle: number): { tree: number; angle: number; far: number } | null {
  if (!f.flung || f.dash === 0 || f.leap >= 0 || f.chain >= LEAP.most) return null;
  let best: { tree: number; angle: number; far: number } | null = null;
  let least = 99;
  TREES.forEach((t, tree) => {
    const gap = distance(t, f);
    const ring = ringOf(f, tree);
    if (tree === f.swingLast || gap > LEAP.range) return;
    const middle = Math.atan2(t.x - f.x, t.z - f.z);
    if (Math.abs(turnTo(angle, middle)) > LEAP.wide) return;
    const far = Math.sqrt(Math.max(0, gap * gap - ring * ring)); // 0 if it is right there
    for (const side of [1, -1]) { // pass it on the left or on the right
      const way = middle + side * Math.asin(Math.min(1, ring / gap));
      const cost = Math.abs(turnTo(angle, middle)) + Math.abs(turnTo(angle, way)) * 0.5 + gap * 0.2; // the nearer the better
      if (cost >= least || !clear(state, f, { x: f.x + Math.sin(way) * far, z: f.z + Math.cos(way) * far }, BODY * 0.8)) continue;
      least = cost;
      best = { tree, angle: way, far };
    }
  });
  return best;
}
export const atShop = (f: Fighter) => !f.out && !f.jet && f.y < 0.3 && SHOPS.some((s) => distance(s, f) < SHOP_REACH);
const up = (f: Fighter) => f.y > 0.45; // too high for hands and meteors

type Strike = (by: Fighter, to: Fighter, dx: number, dz: number, force: number, damage: number, cause: Cause, stun?: number) => boolean;

/** Moves everything forward by one tick. The old state is left alone. */
export function step(old: BrawlState, inputs: Input[]): { state: BrawlState; events: BrawlEvent[] } {
  const events: BrawlEvent[] = [];
  const state: BrawlState = {
    ...old, tick: old.tick + 1, peels: [...old.peels], order: [...old.order],
    comets: old.comets.map((c) => ({ ...c })), meteors: old.meteors.map((m) => ({ ...m })),
    coconuts: old.coconuts.map((c) => ({ ...c })), items: [...old.items],
    walls: old.walls.map((w) => ({ ...w, left: w.left - 1 })).filter((w) => w.left > 0),
    fighters: old.fighters.map((f) => ({ ...f, stats: { ...f.stats }, bag: { ...f.bag }, cool: { ...f.cool } })),
  };
  const { fighters, tick } = state;
  if (!state.practice && tick === FIRE.from * TICKS) events.push({ type: 'fire' });

  const feast = (f: Fighter, damage: number) => {
    const got = Math.min(BUILDS[f.species].health - f.health, damage * BUILDS[f.species].feast);
    if (got <= 0) return;
    f.health += got;
    events.push({ type: 'feast', id: f.id, health: Math.round(got) });
  };
  const wound = (to: Fighter, by: Fighter | null, damage: number) => {
    if (state.over) return; // the last one standing stays standing
    const lost = Math.min(to.health, damage);
    to.health -= lost;
    if (by && by !== to) { by.stats.damage += lost; if (to.tangled > 0 && !by.out) feast(by, lost); to.lastHitBy = by.id; to.lastHitTick = tick; }
  };
  /** Hurts and shoves someone, unless they dodge or block it. (dx, dz) is the direction and has length 1. */
  const strike: Strike = (by, to, dx, dz, force, damage, cause, stun = 0) => {
    if (to.safe > 0) { events.push({ type: 'dodge', id: to.id, by: by.id }); return false; }
    if (to.shield > 0) {
      to.shield = 0;
      events.push({ type: 'block', id: to.id, by: by.id });
      if (cause === 'slap' || cause === 'kick') strike(to, by, -dx, -dz, 5, 0, 'block'); // hitting a shield bounces you back
      return false;
    }
    damage *= soft(to) * (by.mogged ? MOG.weak : 1);
    wound(to, by, damage);
    if (cause === 'comet' || cause === 'meteor' || cause === 'zap' || cause === 'yank') by.stats.magic++;
    if (to.jelly > 0) { // it hurts, but that is all it does
      events.push({ type: 'hit', by: by.id, id: to.id, x: to.x, z: to.z, force: force * 0.5, damage: Math.round(damage), cause, jelly: true });
      return true;
    }
    if (to.stomped && cause === 'slap') stun = 0; // a slap knocks them right out of it
    to.stomped = false;
    const speed = force / BUILDS[to.species].weight;
    let [push, tired] = [1, 1];
    if (cause === 'slap') {
      to.combo = tick - to.comboAt < COMBO.gap ? to.combo + 1 : 0;
      to.comboAt = tick;
      push = 1 + COMBO.push * to.combo;
      tired = COMBO.stun ** to.combo;
    }
    const hanging = cause !== 'block' && (to.swing >= 0 || (to.flung && to.leap >= 0));
    to.vx = dx * speed * push;
    to.vz = dz * speed * push;
    to.stun = Math.round(Math.max(Math.max(stun, 8 + speed * 2.2) * tired, to.daze));
    if (hanging) { to.stun = Math.max(to.stun, SWING.knocked); events.push({ type: 'knocked', id: to.id }); }
    to.hitAt = cause === 'block' ? -999 : tick;
    to.slipping = false;
    to.act = null;
    to.pound = 0;
    to.dash = 0;
    to.flung = false;
    to.swing = -1;
    events.push({ type: 'hit', by: by.id, id: to.id, x: to.x, z: to.z, force: speed, damage: Math.round(damage), cause, jelly: false });
    return true;
  };

  // 0. Who is standing next to somebody far better looking? Two of them cancel out.
  for (const f of fighters) {
    const was = f.mogged;
    f.mogged = !f.out && !f.jet && f.mog === 0 && fighters.some((o) => o !== f && !o.out && o.mog > 0 && distance(o, f) < MOG.radius);
    if (f.mogged && !was) events.push({ type: 'mogged', id: f.id });
  }

  /** Takes hold of a tree, and goes round whichever way it was already heading. */
  const grab = (f: Fighter, tree: number, hx: number, hz: number) => {
    const t = TREES[tree];
    f.swing = tree;
    f.swingAngle = Math.atan2(f.x - t.x, f.z - t.z);
    f.swingFar = distance(f, t);
    f.swingLeft = Math.round(SWING.ticks * LEAP.tired ** f.chain);
    f.swingDir = Math.cos(f.swingAngle) * hx - Math.sin(f.swingAngle) * hz >= 0 ? 1 : -1;
    f.dash = 0;
    f.flung = false;
    f.leap = -1;
    f.stats.swings++;
    events.push({ type: 'swing', id: f.id });
  };

  // 1. Everyone acts and moves.
  for (const f of fighters) {
    const build = BUILDS[f.species];
    const input = inputs[f.id];
    let { x: ix, z: iz } = input;
    const push = Math.hypot(ix, iz);
    if (push > 1) { ix /= push; iz /= push; }
    if (f.out) { haunt(state, f, ix, iz, input.hit || input.swing, events); continue; }

    if (f.rest > 0) f.rest--;
    if (input.dash) {
      if (tick - f.dashSeen > PERFECT.gap) f.dashAt = tick;
      f.dashSeen = tick;
    }
    if (f.safe > 0) f.safe--;
    if (f.shield > 0) f.shield--;
    if (f.tangled > 0) f.tangled--;
    if (f.stretch > 0) f.stretch--;
    if (f.frenzy > 0) f.frenzy--;
    if (f.veil === 1) reveal(f, events); else if (f.veil > 0) f.veil--;
    if (f.swingRest > 0) f.swingRest--;
    if (f.healing > 0) { f.healing--; f.health = Math.min(build.health, f.health + HEAL.amount / HEAL.ticks); }
    if (f.fast > 0) f.fast--;
    if (f.jelly > 0) f.jelly--;
    if (f.burger > 0) f.burger--;
    if (f.mog > 0) f.mog--;
    if (f.daze > 0) f.daze--;
    if (f.stun === 0) f.stomped = false;
    for (const s of SPELL_LIST) if (f.cool[s] > 0) f.cool[s]--;
    if (f.jet) { fly(state, f, ix, iz, input.hit || input.dash, strike, events); continue; }
    f.mana = Math.min(MANA, f.mana + MANA_BACK * build.magic * (state.practice ? 2 : 1) * DT);
    if (input.spell && f.daze === 0) { // even in the middle of being beaten up
      if (f.stomped) events.push({ type: 'fizzle', id: f.id, why: 'stomped' });
      else if (f.burger > 0) events.push({ type: 'fizzle', id: f.id, why: 'full' });
      else if (locked(f, input.spell)) events.push({ type: 'fizzle', id: f.id, why: 'frenzy' });
      else if (f.cool[input.spell] > 0) events.push({ type: 'fizzle', id: f.id, why: 'rest' });
      else if (f.mana < manaFor(f, input.spell)) events.push({ type: 'fizzle', id: f.id, why: 'mana' });
      else if (input.spell === 'special' && !target(state, f)) events.push({ type: 'fizzle', id: f.id, why: 'nobody' });
      else {
        if (f.stun > 0) {
          Object.assign(f, { stun: 0, slipping: false, vx: f.vx * 0.3, vz: f.vz * 0.3, safe: Math.max(f.safe, FREE) });
          events.push({ type: 'free', id: f.id });
        }
        cast(state, f, input.spell, input.aim, input.far, strike, events);
      }
    }
    if (input.buy && f.stun === 0 && f.health > 0 && atShop(f)) {
      if (!canMake(f.bag, input.buy)) events.push({ type: 'fizzle', id: f.id, why: 'items' });
      else if (input.buy === 'smoothie' && f.health >= build.health) events.push({ type: 'fizzle', id: f.id, why: 'healthy' }); // nobody wants to waste bananas
      else {
        craft(f, input.buy, events);
        if (f.jet) continue;
      }
    }

    // A ground pound: up in the air, and down on everyone close by.
    if (f.pound > 0) {
      f.pound--;
      f.vx *= 0.9; f.vz *= 0.9;
      f.x += f.vx * DT; f.z += f.vz * DT;
      f.y = Math.sin((f.pound / POUND.ticks) * Math.PI) * POUND.height;
      if (f.pound === 0) { f.y = 0; slam(state, f, 'stomp', POUND.radius, 0.45, 7, POUND.damage, POUND.stun, strike, events); }
      continue;
    }

    // Swinging around a tree until the button is let go, then flying off the way you are pushing, or else in the direction of travel.
    if (f.swing >= 0) {
      const tree = TREES[f.swing];
      const speed = (5.6 + reachOf(f) * 1.1) * (1 + LEAP.quicker * f.chain);
      f.swingFar += (ringOf(f, f.swing) - f.swingFar) * 0.15;
      f.swingAngle += (f.swingDir * speed * DT) / f.swingFar;
      f.x = tree.x + Math.sin(f.swingAngle) * f.swingFar;
      f.z = tree.z + Math.cos(f.swingAngle) * f.swingFar;
      f.y += (SWING.height - f.y) * 0.18;
      const [tx, tz] = [Math.cos(f.swingAngle) * f.swingDir, -Math.sin(f.swingAngle) * f.swingDir];
      f.facing = Math.atan2(tx, tz);
      f.vx = tx * speed; f.vz = tz * speed;
      if (input.swing) f.grip = 0; else if (f.grip > 0) f.grip--;
      if ((input.swing || f.grip > 0) && --f.swingLeft > 0) continue;
      let [dx, dz] = [tx, tz];
      if (push > 0.15) { // you cannot fly through the trunk, so pushing toward it slides you past it
        const [nx, nz] = [Math.sin(f.swingAngle), Math.cos(f.swingAngle)];
        const into = Math.min(0, ix * nx + iz * nz);
        const [wx, wz] = [ix - nx * into, iz - nz * into];
        const size = Math.hypot(wx, wz);
        if (size > push * 0.3) { dx = wx / size; dz = wz / size; }
      }
      f.swingLast = f.swing;
      f.swing = -1;
      f.swingRest = f.chain >= LEAP.most ? LEAP.rest : SWING.rest;
      f.dash = SWING.fling; f.dashX = dx; f.dashZ = dz; f.flung = true;
      f.leap = -1;
      f.facing = Math.atan2(dx, dz);
      f.safe = SWING.safe;
      f.struck = [];
      events.push({ type: 'fling', id: f.id });
      continue;
    }
    if (f.y > 0) f.y = Math.max(0, f.y - 3.6 * DT);

    const perfect = f.stun > 0 && f.daze === 0 && f.hitAt >= 0 && f.dashAt >= f.hitAt - PERFECT.early && f.dashAt <= f.hitAt + PERFECT.late;
    if (perfect || (input.dash && f.rest === 0 && f.stun === 0 && !f.act && f.dash === 0)) {
      // Dash the way you are pushing. Standing still that is straight ahead, or away from whoever hit you.
      const angle = push > 0.15 ? Math.atan2(ix, iz) : perfect ? Math.atan2(f.vx, f.vz) : f.facing;
      if (perfect) {
        Object.assign(f, { stun: 0, slipping: false, hitAt: -999 });
        events.push({ type: 'perfect', id: f.id });
      }
      f.dash = DASH.ticks;
      f.flung = false;
      f.rest = DASH.rest;
      f.dashX = Math.sin(angle);
      f.dashZ = Math.cos(angle);
      f.facing = angle;
      events.push({ type: 'dash', id: f.id, angle });
    }
    const next = f.flung && f.stun === 0 && input.dash ? nextTree(state, f, push > 0.15 ? Math.atan2(ix, iz) : f.facing) : null;
    if (next) {
      f.leap = next.tree;
      f.dash = Math.ceil(next.far / LEAP.speed / DT) + 6; // a little spare, in case something is in the way
      f.dashX = Math.sin(next.angle);
      f.dashZ = Math.cos(next.angle);
      f.facing = next.angle;
      f.struck = [];
      events.push({ type: 'leap', id: f.id });
    }
    if (f.stun > 0) {
      f.stun--;
      const drag = 1 - (f.slipping ? 1.2 : 3.3) * DT;
      f.vx *= drag; f.vz *= drag;
      if (f.stun === 0) f.slipping = false;
    } else if (f.dash > 0) {
      if (!f.flung && f.dash === DASH.ticks - DASH.safeAt) f.safe = f.dash + DASH.grace;
      f.dash--;
      const speed = f.dash === 0 ? build.speed : f.leap >= 0 ? LEAP.speed : f.flung ? SWING.flingSpeed : 5.8 + build.speed * 0.8; // ends at running pace, so there is no slide
      f.vx = f.dashX * speed;
      f.vz = f.dashZ * speed;
      if (f.dash === 0) { f.flung = false; f.leap = -1; }
      else if (f.leap >= 0) {
        f.y += (SWING.height - f.y) * 0.25;
        const t = TREES[f.leap];
        if ((t.x - f.x) * f.dashX + (t.z - f.z) * f.dashZ <= LEAP.speed * DT && distance(f, t) < ringOf(f, f.leap) + 0.5) { // right beside it
          f.chain++;
          f.grip = LEAP.grip;
          grab(f, f.leap, f.dashX, f.dashZ);
          continue;
        }
      } else if (!f.flung && input.swing && f.swingRest === 0) { // a dash can end on a tree
        const tree = treeInReach(f);
        if (tree >= 0) { f.chain = 0; grab(f, tree, f.dashX, f.dashZ); continue; }
      }
    } else {
      const pace = build.speed * 1.18 * (f.act ? 0.5 : 1) * (f.fast > 0 ? DUST.speed : 1) * (f.mogged ? MOG.slow : 1) * (f.tangled > 0 ? YANK.slow : 1);
      const grip = Math.min(1, (f.fast > 0 ? 6 : 11) * DT); // too fast to turn sharply
      f.vx += (ix * pace - f.vx) * grip;
      f.vz += (iz * pace - f.vz) * grip;
      if (push > 0.15 && !f.act) f.facing += turnTo(f.facing, Math.atan2(ix, iz)) * Math.min(1, 16 * DT);
      const tree = input.swing && !f.act && f.swingRest === 0 ? treeInReach(f) : -1;
      if (tree >= 0) {
        f.chain = 0;
        if (push > 0.15) grab(f, tree, ix, iz); else grab(f, tree, Math.sin(f.facing), Math.cos(f.facing));
        continue;
      }
      if (!f.act && input.hit) {
        const foe = nearestFoe(state, f, reachOf(f) + BODY * 2);
        const turn = foe ? turnTo(f.facing, Math.atan2(foe.x - f.x, foe.z - f.z)) : 9;
        f.act = 'slap';
        f.ambush = f.veil > 0;
        reveal(f, events);
        f.at = 0;
        f.struck = [];
        f.arm = 1 - f.arm;
        f.safe = 0; // no attacking while untouchable
        if (Math.abs(turn) < 0.9) f.facing += turn; // lean toward someone nearly in front, which makes aiming kinder
        f.vx += Math.sin(f.facing) * 1.4;
        f.vz += Math.cos(f.facing) * 1.4;
        events.push({ type: 'slap', id: f.id });
      }
    }
    f.x += f.vx * DT;
    f.z += f.vz * DT;
  }

  // 2. Bodies push each other apart, except that a safe monkey slips straight through.
  const alive = fighters.filter((f) => !f.out && !f.jet); // everyone who can be touched
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i];
      const b = alive[j];
      if (a.safe > 0 || b.safe > 0 || up(a) || up(b)) continue;
      const gap = distance(a, b) || 0.001;
      const overlap = Math.min(0.12, BODY * 2 - gap); // capped, so ending a dash inside someone is not a jolt
      if (overlap <= 0) continue;
      const share = BUILDS[b.species].weight / (BUILDS[a.species].weight + BUILDS[b.species].weight); // heavy ones give less ground
      const [nx, nz] = [((b.x - a.x) / gap) * overlap, ((b.z - a.z) / gap) * overlap];
      a.x -= nx * share; a.z -= nz * share;
      b.x += nx * (1 - share); b.z += nz * (1 - share);
    }
  }
  // Trees and walls do not move at all. Being knocked into one hurts.
  const blocks = solids(state);
  for (const f of alive) {
    if (f.swing >= 0) continue;
    for (const s of blocks) {
      const gap = distance(f, s) || 0.001;
      if (gap >= s.r + BODY) continue;
      const [nx, nz] = [(f.x - s.x) / gap, (f.z - s.z) / gap];
      f.x = s.x + nx * (s.r + BODY);
      f.z = s.z + nz * (s.r + BODY);
      const into = -(f.vx * nx + f.vz * nz);
      if (into <= 0) continue;
      f.vx += nx * into; f.vz += nz * into;
      if (f.stun > 0 && !f.slipping && into > 2.6) {
        const damage = 7;
        f.vx += nx * into * 0.35; f.vz += nz * into * 0.35;
        wound(f, f.lastHitBy === null ? null : fighters[f.lastHitBy], damage);
        events.push({ type: 'hurt', id: f.id, damage, cause: 'slam' });
      }
    }
    const far = Math.hypot(f.x, f.z);
    if (far > WORLD) { f.x *= WORLD / far; f.z *= WORLD / far; }
  }

  // 3. Slaps and flying kicks. Find every contact first, then apply them, so nobody gets priority.
  const contacts: { by: Fighter; to: Fighter; kick: boolean }[] = [];
  for (const f of alive) {
    if (f.dash > 0 && f.flung) {
      for (const v of alive) if (v !== f && !f.struck.includes(v.id) && distance(f, v) < BODY * 2 + 0.3) { f.struck = [...f.struck, v.id]; contacts.push({ by: f, to: v, kick: true }); }
    }
    if (!f.act) continue;
    const build = BUILDS[f.species];
    if (f.at >= build.swing * SLAP.from && f.at <= build.swing * SLAP.to) {
      for (const v of alive) {
        if (v === f || up(v) || f.struck.includes(v.id) || distance(f, v) >= reachOf(f) + BODY || !clear(state, f, v, -0.1)) continue;
        if (Math.abs(turnTo(f.facing, Math.atan2(v.x - f.x, v.z - f.z))) >= (f.burger > 0 ? 1.35 : 0.95)) continue;
        f.struck = [...f.struck, v.id];
        contacts.push({ by: f, to: v, kick: false });
      }
    }
    f.at++;
    if (f.at >= build.swing) f.act = null;
  }
  for (const { by, to, kick } of contacts) {
    const build = BUILDS[by.species];
    const more = by.burger > 0 ? BURGER.power : 1;
    const gap = distance(by, to) || 0.001;
    const [dx, dz] = [(to.x - by.x) / gap, (to.z - by.z) / gap];
    if (kick) {
      reveal(by, events);
      strike(by, to, by.dashX, by.dashZ, 6.5 * Math.sqrt(more), (LEAP.kick + LEAP.harder * by.chain) * more, 'kick');
    } else {
      strike(by, to, dx, dz, build.shove * 1.15 * Math.sqrt(more), (4 + build.power * 1.5) * more * (by.ambush ? VEIL.backstab : 1), 'slap', build.stun);
    }
  }

  // 4. Magic already in flight. Trees and walls stop fireballs.
  for (const c of state.comets) {
    c.x += c.vx * DT; c.z += c.vz * DT; c.left--;
    const v = alive.find((o) => o.id !== c.owner && distance(o, c) < BODY + 0.26);
    if (v) {
      c.left = 0;
      const speed = Math.hypot(c.vx, c.vz);
      strike(fighters[c.owner], v, c.vx / speed, c.vz / speed, 4.6, 19, 'comet');
    } else if (blocks.some((s) => distance(s, c) < s.r + 0.15)) {
      c.left = 0;
      events.push({ type: 'burst', x: c.x, z: c.z });
    }
  }
  state.comets = state.comets.filter((c) => c.left > 0);
  for (const m of state.meteors) {
    if (--m.left > 0) continue;
    events.push({ type: 'impact', x: m.x, z: m.z });
    for (const v of alive) {
      const gap = distance(v, m) || 0.001;
      if (v.id === m.owner || up(v) || gap > METEOR.radius + BODY * 0.5) continue;
      strike(fighters[m.owner], v, (v.x - m.x) / gap, (v.z - m.z) / gap, 7, 34, 'meteor', gap <= METEOR.core + BODY * 0.5 ? METEOR.stun : 0);
    }
  }
  state.meteors = state.meteors.filter((m) => m.left > 0);
  if (tick >= Math.max(state.nextCoconut, 2 * TICKS) && !state.over) {
    // Where everyone happens to be is what makes every duel different, while a replay still matches.
    const random = makeRandom(fighters.reduce((sum, f) => sum * 31 + Math.round((f.x + f.z * 3) * 1000), tick) | 0);
    if (state.nextCoconut > 0) {
      const living = fighters.filter((f) => !f.out);
      const f = living[Math.floor(random() * living.length)];
      const tree = random() < 0.75 ? TREES.reduce((a, b) => (distance(a, f) <= distance(b, f) ? a : b)) : TREES[Math.floor(random() * TREES.length)];
      dropCoconut(state, tree, events);
    }
    state.nextCoconut = tick + Math.round((COCONUT.soonest + (COCONUT.latest - COCONUT.soonest) * random()) * TICKS);
  }
  for (const c of state.coconuts) {
    if (--c.left > 0) continue;
    let missed = true;
    for (const v of alive) {
      const gap = distance(v, c) || 0.001;
      if (up(v) || gap > COCONUT.radius + BODY * 0.5) continue;
      missed = false;
      strike(v, v, (v.x - c.x) / gap, (v.z - c.z) / gap, 2.6, COCONUT.damage, 'coconut', COCONUT.stun);
    }
    if (missed) { put(state, 'coconut', c); events.push({ type: 'land', x: c.x, z: c.z }); } // whole, and ready to be picked up
    else events.push({ type: 'crack', x: c.x, z: c.z });
  }
  state.coconuts = state.coconuts.filter((c) => c.left > 0);

  // 5. Picking things up, peels and fire.
  if (tick % GROW === 0 && state.items.filter((i) => WILD.includes(i.kind) || (state.practice && i.kind === 'banana')).length < LITTER) litter(state, tick);
  for (const f of alive) {
    if (f.stun > 0 || f.y > 0.3) continue;
    const found = state.items.find((i) => f.bag[i.kind] < POCKET && distance(i, f) < 0.65);
    if (!found) continue;
    f.bag[found.kind]++;
    state.items = state.items.filter((i) => i !== found);
    events.push({ type: 'pickup', id: f.id, kind: found.kind });
  }
  for (const f of alive) {
    if (f.jelly > 0 || f.stun > 0 || f.safe > 0 || f.y > 0) continue;
    const peel = state.peels.find((p) => distance(p, f) < 0.42);
    if (!peel) continue;
    state.peels = state.peels.filter((p) => p !== peel);
    const speed = Math.hypot(f.vx, f.vz);
    const angle = speed > 0.3 ? Math.atan2(f.vx, f.vz) : f.facing;
    f.vx = Math.sin(angle) * 3.6;
    f.vz = Math.cos(angle) * 3.6;
    f.stun = 42;
    f.slipping = true;
    f.act = null;
    f.dash = 0;
    f.flung = false;
    fighters[peel.owner].stats.haunts++;
    events.push({ type: 'slip', id: f.id, owner: peel.owner });
  }
  const safeGround = fireRadius(state);
  if (tick % 30 === 0) for (const f of alive) {
    if (Math.hypot(f.x, f.z) < safeGround) continue;
    wound(f, null, FIRE.damage / 2);
    events.push({ type: 'hurt', id: f.id, damage: Math.round(FIRE.damage / 2), cause: 'fire' });
  }

  // 6. Out of health. If two go on the same tick, whoever dealt less damage counts as first.
  for (const f of alive.filter((o) => o.health <= 0).sort((a, b) => a.stats.damage - b.stats.damage)) {
    const by = tick - f.lastHitTick < TICKS * 5 ? f.lastHitBy : null;
    if (by === null) f.stats.burnt++; else fighters[by].stats.knockouts++;
    events.push({ type: 'beaten', id: f.id, by, x: f.x, z: f.z });
    if (state.practice) {
      const fresh = startBrawl(fighters.map((o) => o.species), true).fighters[f.id];
      fighters[f.id] = { ...fresh, stats: f.stats, bag: f.bag, safe: 40 };
      events.push({ type: 'return', id: f.id });
      continue;
    }
    Object.assign(f, { out: true, health: 0, wait: TICKS, shield: 0, pound: 0, tangled: 0, stretch: 0, frenzy: 0, veil: 0, ambush: false, healing: 0, stun: 0, slipping: false, act: null, dash: 0, flung: false, swing: -1, safe: 0, daze: 0, fast: 0, jelly: 0, burger: 0, mog: 0, mogged: false });
    state.order.push(f.id);
  }
  const left = fighters.filter((f) => !f.out);
  if (!state.practice && !state.over && left.length <= 1) {
    state.over = true;
    state.winner = left.length === 1 ? left[0].id : state.order.at(-1)!;
    events.push({ type: 'over', winner: state.winner });
  }
  return { state, events };
}

/** Puts something on the ground. The oldest things vanish if there is too much of it. */
function put(state: BrawlState, kind: ItemName, at: Spot) {
  state.items = [...state.items, { key: -++state.made, kind, x: at.x, z: at.z }].slice(-30);
}
/** A random open spot between two distances of somewhere. The luck comes from a seed, so replays still match. */
function openSpot(state: BrawlState, middle: Spot, from: number, to: number, seed: number): Spot | null {
  const random = makeRandom(seed);
  for (let i = 0; i < 12; i++) {
    const angle = random() * Math.PI * 2;
    const far = from + Math.sqrt(random()) * (to - from);
    const at = { x: middle.x + Math.sin(angle) * far, z: middle.z + Math.cos(angle) * far };
    if (Math.hypot(at.x, at.z) < WORLD - 0.5 && solids(state).every((s) => distance(s, at) > s.r + 0.45)) return at;
  }
  return null;
}
/** Adds something wild somewhere. Nobody haunts the practice arena, so bananas turn up there too. */
function litter(state: BrawlState, seed: number, start = false) {
  const mixed = seed * 7919 + state.fighters.length * 104729 + BUILDS[state.fighters[0].species].health;
  const at = openSpot(state, { x: 0, z: 0 }, 1.5, Math.min(WORLD - 1, start ? 99 : fireRadius(state)), mixed);
  const kinds = state.practice ? [...WILD, 'banana' as const] : WILD;
  if (at) put(state, kinds[state.made % kinds.length], at);
}

/** Whoever was invisible can be seen again. */
function reveal(f: Fighter, events: BrawlEvent[]) {
  if (f.veil === 0) return;
  f.veil = 0;
  events.push({ type: 'reveal', id: f.id });
}

/** Pays for a powerup, which starts at once. */
function craft(f: Fighter, power: PowerName, events: BrawlEvent[]) {
  for (const [item, n] of priceOf(power)) f.bag[item] -= n;
  f.stats.crafts++;
  events.push({ type: 'craft', id: f.id, power });
  if (power === 'smoothie') f.health = Math.min(BUILDS[f.species].health, f.health + SMOOTHIE.heal);
  if (power === 'dust') f.fast = DUST.ticks;
  if (power === 'jelly') f.jelly = JELLY.ticks;
  if (power === 'burger') f.burger = BURGER.ticks;
  if (power === 'pill') f.mog = MOG.ticks;
  if (power === 'jetpack') reveal(f, events);
  if (power === 'jetpack') Object.assign(f, { jet: 'up', jetAt: 0, pound: 0, act: null, dash: 0, flung: false, safe: 0, vx: 0, vz: 0 });
}

/** One tick of jetpack: up, hang there choosing a spot, then down like a missile. */
function fly(state: BrawlState, f: Fighter, ix: number, iz: number, go: boolean, strike: Strike, events: BrawlEvent[]) {
  const next = (part: Fighter['jet']) => { f.jet = part; f.jetAt = 0; };
  const t = ++f.jetAt;
  if (f.jet === 'up') {
    f.y = JET.height * (t / JET.up) ** 2;
    if (t >= JET.up) next('aim');
  } else if (f.jet === 'aim') {
    f.x += ix * JET.speed * DT;
    f.z += iz * JET.speed * DT;
    const far = Math.hypot(f.x, f.z) / (WORLD - 0.8);
    if (far > 1) { f.x /= far; f.z /= far; }
    if ((go && t > 20) || t >= JET.aim) next('drop');
  } else {
    f.y = JET.height * (1 - (t / JET.drop) ** 2);
    if (t < JET.drop) return;
    next(null);
    f.y = 0;
    f.stun = f.daze = JET.dizzy;
    slam(state, f, 'crash', JET.radius, 1.2, 9, JET.damage, 50, strike, events);
  }
}

/** Hits the ground so hard that everyone around feels it, unless they are higher up than `over`. */
function slam(state: BrawlState, f: Fighter, type: 'crash' | 'stomp', radius: number, over: number, force: number, damage: number, stun: number, strike: Strike, events: BrawlEvent[]) {
  events.push({ type, x: f.x, z: f.z });
  for (const v of state.fighters) {
    const gap = distance(v, f) || 0.001;
    if (v === f || v.out || v.jet || v.y > over || gap > radius + BODY * 0.5) continue;
    if (strike(f, v, (v.x - f.x) / gap, (v.z - f.z) / gap, force, damage, 'crash', stun) && v.jelly === 0 && type === 'stomp') { v.stomped = true; v.hitAt = -999; }
  }
}

/** Drops a coconut near a tree. More often than not it is aimed at where somebody close by is heading. */
function dropCoconut(state: BrawlState, tree: { x: number; z: number; r: number }, events: BrawlEvent[]) {
  const seed = state.tick * 31;
  const near = state.fighters.filter((f) => !f.out && !f.jet && f.swing < 0 && distance(f, tree) < COCONUT.sniff);
  const prey = near.length && makeRandom(seed)() < 0.7 ? near.reduce((a, b) => (distance(a, tree) <= distance(b, tree) ? a : b)) : null;
  const lead = COCONUT.ticks * DT * 0.6;
  const at = (prey && openSpot(state, { x: prey.x + prey.vx * lead, z: prey.z + prey.vz * lead }, 0, 0.5, seed)) ?? openSpot(state, tree, tree.r + 0.7, tree.r + 3, seed);
  if (!at) return;
  state.coconuts.push({ key: state.tick * 40 + 38, ...at, left: COCONUT.ticks });
  events.push({ type: 'coconut', ...at });
}

/** Who the star spell would land on. Monkeys whose special is about themselves are their own target. */
function target(state: BrawlState, f: Fighter): Fighter | null {
  if (f.species === 'orangutan') return nearestFoe(state, f, YANK.range, true);
  return f;
}

function cast(state: BrawlState, f: Fighter, spell: SpellName, aim: number, far: number, strike: Strike, events: BrawlEvent[]) {
  f.mana -= manaFor(f, spell);
  f.cool[spell] = spell === 'comet' && f.frenzy > 0 ? 0 : Math.round(SPELLS[spell].rest * TICKS * (state.practice ? 0.5 : 1));
  reveal(f, events);
  events.push({ type: 'cast', id: f.id, spell });
  const key = state.tick * 40 + f.id * 10;
  switch (spell) {
    case 'comet': {
      // Bend slightly toward whoever is closest to the line that was drawn.
      const foes = state.fighters.filter((o) => o !== f && !o.out && !o.jet && o.veil === 0 && distance(o, f) < 11).map((o) => turnTo(aim, Math.atan2(o.x - f.x, o.z - f.z)));
      const bend = foes.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a), 9);
      const angle = aim + (Math.abs(bend) < 0.3 ? bend : 0);
      if (f.swing < 0) f.facing = angle;
      state.comets.push({ key, x: f.x + Math.sin(angle) * 0.5, z: f.z + Math.cos(angle) * 0.5, vx: Math.sin(angle) * 8.5, vz: Math.cos(angle) * 8.5, left: 85, owner: f.id });
      return;
    }
    case 'shield': f.shield = SHIELD; return;
    case 'special': {
      if (f.species === 'gorilla') Object.assign(f, { pound: POUND.ticks, swing: -1, act: null, dash: 0, flung: false });
      if (f.species === 'gibbon') f.stretch = STRETCH.ticks;
      if (f.species === 'chimp') Object.assign(f, { veil: VEIL.ticks, act: null });
      if (f.species === 'capuchin') { f.frenzy = FRENZY.ticks; f.cool.comet = 0; }
      const foe = target(state, f)!;
      if (foe === f) return;
      const gap = distance(f, foe) || 0.001;
      const pull = Math.max(0, gap - 1) * 3.9 * BUILDS[foe.species].weight; // hard enough to end up within arm's reach, whatever they weigh
      if (strike(f, foe, (f.x - foe.x) / gap, (f.z - foe.z) / gap, pull, YANK.damage, 'yank', YANK.stun)) foe.tangled = foe.stun + YANK.tangle;
      return;
    }
    case 'heal': f.healing = HEAL.ticks; events.push({ type: 'healed', id: f.id }); return;
    case 'wall': {
      // A gentle curve that bulges away from the caster, with its middle where it was drawn.
      const way = far > 0 ? aim : f.facing;
      const back = (far > 0 ? Math.min(WALL.range, Math.max(WALL.near, far)) : 1.45) - 2.4;
      for (let i = 0; i < WALL.stones; i++) {
        const angle = way + (i - (WALL.stones - 1) / 2) * 0.28;
        const [bx, bz] = [f.x + Math.sin(way) * back, f.z + Math.cos(way) * back];
        state.walls.push({ key: key + i, x: bx + Math.sin(angle) * 2.4, z: bz + Math.cos(angle) * 2.4, left: WALL.ticks, angle });
      }
      return;
    }
    case 'meteor': {
      const foe = nearestFoe(state, f, 9);
      state.meteors.push({ key, x: foe?.x ?? f.x + Math.sin(f.facing) * 3, z: foe?.z ?? f.z + Math.cos(f.facing) * 3, left: METEOR.ticks, owner: f.id });
      return;
    }
    case 'zap': {
      const foe = nearestFoe(state, f, 6.5, true);
      if (!foe) return;
      const gap = distance(f, foe) || 0.001;
      strike(f, foe, (foe.x - f.x) / gap, (foe.z - f.z) / gap, 0.9, 14, 'zap', 45);
      return;
    }
  }
}

/** Ghosts fly anywhere and drop one peel at a time. The banana that was in it lands close by, as bait. */
function haunt(state: BrawlState, f: Fighter, ix: number, iz: number, drop: boolean, events: BrawlEvent[]) {
  f.y = 1.3;
  f.x += ix * 6 * DT;
  f.z += iz * 6 * DT;
  if (Math.hypot(ix, iz) > 0.15) f.facing = Math.atan2(ix, iz);
  const far = Math.hypot(f.x, f.z);
  if (far > WORLD) { f.x *= WORLD / far; f.z *= WORLD / far; }
  if (f.wait > 0) f.wait--;
  if (drop && f.wait === 0 && !state.over) {
    f.wait = 3 * TICKS;
    state.peels = [...state.peels.filter((p) => p.owner !== f.id), { x: f.x, z: f.z, owner: f.id }];
    const at = openSpot(state, f, 0.8, 1.5, state.tick * 37 + f.id);
    if (at) put(state, 'banana', at);
    events.push({ type: 'peel', owner: f.id, x: f.x, z: f.z });
  }
}

/** Points for a round: 3 for the winner, then 2, 1 and 0. */
export function roundPoints(state: BrawlState): number[] {
  const placed = [...state.order.filter((id) => id !== state.winner), state.winner];
  return state.fighters.map((f) => placed.indexOf(f.id) + 4 - state.fighters.length);
}
