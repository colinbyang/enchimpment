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
export const SWING = { ticks: 100, height: 1.05, fling: 18, flingSpeed: 9.5, safe: 8, rest: 30 };
export const HOLE = { ticks: 150, radius: 3 };
export const METEOR = { ticks: 50, radius: 1.45 };
/** Letting go of a tree shakes a coconut loose, which lands somewhere near it. It hits whoever is there, you included. If it misses, it can be picked up. */
export const COCONUT = { ticks: 62, radius: 0.75, damage: 18, stun: 45, sniff: 5 }; // it goes for monkeys this close to the tree
/** A wide wall that grinds its way up out of the ground. It stops things once it is half way. */
export const WALL = { ticks: 540, r: 0.36, stones: 6, rise: 32 };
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
const SHIELD = 300;
const STRETCH = 420;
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
  dash: number;          // ticks left in the current dash
  dashX: number; dashZ: number;
  flung: boolean;        // the dash came from letting go of a tree, so it kicks whoever it meets
  safe: number;          // ticks left in which nothing can hit or trip this monkey
  rest: number;          // ticks until it can dash again
  shield: number;        // ticks left
  stretch: number;       // ticks of long arms left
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
export interface Coconut { key: number; x: number; z: number; left: number; owner: number }
export interface Item { key: number; kind: ItemName; x: number; z: number }
export interface Hole { key: number; x: number; z: number; left: number; owner: number }
export interface Wall { key: number; x: number; z: number; left: number; angle: number }
export interface BrawlState {
  tick: number;
  practice: boolean;     // no fire, and whoever is beaten comes back
  fighters: Fighter[];
  peels: Peel[];
  comets: Comet[];
  meteors: Meteor[];
  coconuts: Coconut[];
  items: Item[];         // lying on the ground
  made: number;          // how many items there have been, to number them
  holes: Hole[];
  walls: Wall[];         // single stones; one spell makes several
  order: number[];       // who was beaten, first to last
  over: boolean;
  winner: number;        // -1 until it is over
}
/** `swing` is true for as long as the button is down: it catches a tree in reach, and letting go lets go. */
export interface Input { x: number; z: number; hit: boolean; swing: boolean; dash: boolean; spell: SpellName | null; aim: number; buy: PowerName | null }
export const IDLE: Input = { x: 0, z: 0, hit: false, swing: false, dash: false, spell: null, aim: 0, buy: null };

export type Cause = 'slap' | 'kick' | 'slam' | 'comet' | 'meteor' | 'zap' | 'hole' | 'fire' | 'coconut' | 'crash' | 'block';
export type BrawlEvent =
  | { type: 'slap' | 'swing' | 'fling' | 'return' | 'healed'; id: number }
  | { type: 'dash'; id: number; angle: number }
  | { type: 'dodge' | 'block'; id: number; by: number }
  | { type: 'mogged'; id: number }
  | { type: 'hit'; by: number; id: number; x: number; z: number; force: number; damage: number; cause: Cause; jelly: boolean }
  | { type: 'fizzle'; id: number; why: 'mana' | 'rest' | 'items' | 'full' | 'healthy' }
  | { type: 'pickup'; id: number; kind: ItemName }
  | { type: 'craft'; id: number; power: PowerName }
  | { type: 'hurt'; id: number; damage: number; cause: Cause } // no attacker close by: trees, fire, black holes
  | { type: 'cast'; id: number; spell: SpellName }
  | { type: 'impact' | 'burst' | 'coconut' | 'crack' | 'land' | 'crash'; x: number; z: number }
  | { type: 'peel'; owner: number; x: number; z: number }
  | { type: 'slip'; id: number; owner: number }
  | { type: 'beaten'; id: number; by: number | null; x: number; z: number }
  | { type: 'fire' }
  | { type: 'over'; winner: number };

export function startBrawl(species: Species[], practice = false): BrawlState {
  const state: BrawlState = {
    items: [], made: 0,
    tick: 0, practice, peels: [], comets: [], meteors: [], coconuts: [], holes: [], walls: [], order: [], over: false, winner: -1,
    fighters: species.map((kind, id) => {
      const angle = ((id + 0.5) / species.length) * Math.PI * 2;
      const far = practice ? 4.6 : 9;
      const x = Math.sin(angle) * far;
      const z = Math.cos(angle) * far;
      return {
        id, species: kind, x, z, y: 0, vx: 0, vz: 0, facing: Math.atan2(-x, -z), health: BUILDS[kind].health, mana: MANA, stun: 0,
        cool: Object.fromEntries(SPELL_LIST.map((s) => [s, 0])) as Record<SpellName, number>, bag: emptyBag(), jet: null, jetAt: 0, daze: 0, fast: 0, jelly: 0, burger: 0, mog: 0, mogged: false, slipping: false,
        act: null, at: 0, arm: 0, struck: [],
        swing: -1, swingAngle: 0, swingFar: 0, swingDir: 1, swingLeft: 0, swingRest: 0,
        dash: 0, dashX: 0, dashZ: 0, flung: false, safe: 0, rest: 0, shield: 0, stretch: 0, healing: 0,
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

export const reachOf = (f: Fighter) => BUILDS[f.species].reach * (f.stretch > 0 ? 1.6 : f.burger > 0 ? BURGER.reach : 1);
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
/** The nearest living monkey on the ground, if any is close enough. */
export function nearestFoe(state: BrawlState, f: Fighter, within = 99, inSight = false): Fighter | null {
  const foes = state.fighters.filter((o) => o.id !== f.id && !o.out && !o.jet && distance(o, f) < within && (!inSight || clear(state, f, o)));
  return foes.length ? foes.reduce((a, b) => (distance(a, f) <= distance(b, f) ? a : b)) : null;
}
/** The tree close enough to swing around, or -1. Long arms reach further. */
export function treeInReach(f: Fighter): number {
  let best = -1;
  let nearest = 0.85 + reachOf(f) * 0.6;
  TREES.forEach((t, i) => { const gap = distance(t, f) - t.r; if (gap < nearest) { nearest = gap; best = i; } });
  return best;
}
export const atShop = (f: Fighter) => !f.out && !f.jet && f.y < 0.3 && SHOPS.some((s) => distance(s, f) < SHOP_REACH);
const up = (f: Fighter) => f.y > 0.45; // too high for hands, holes and meteors

type Strike = (by: Fighter, to: Fighter, dx: number, dz: number, force: number, damage: number, cause: Cause, stun?: number) => boolean;

/** Moves everything forward by one tick. The old state is left alone. */
export function step(old: BrawlState, inputs: Input[]): { state: BrawlState; events: BrawlEvent[] } {
  const events: BrawlEvent[] = [];
  const state: BrawlState = {
    ...old, tick: old.tick + 1, peels: [...old.peels], order: [...old.order],
    comets: old.comets.map((c) => ({ ...c })), meteors: old.meteors.map((m) => ({ ...m })), holes: old.holes.map((h) => ({ ...h })),
    coconuts: old.coconuts.map((c) => ({ ...c })), items: [...old.items],
    walls: old.walls.map((w) => ({ ...w, left: w.left - 1 })).filter((w) => w.left > 0),
    fighters: old.fighters.map((f) => ({ ...f, stats: { ...f.stats }, bag: { ...f.bag }, cool: { ...f.cool } })),
  };
  const { fighters, tick } = state;
  if (!state.practice && tick === FIRE.from * TICKS) events.push({ type: 'fire' });

  const wound = (to: Fighter, by: Fighter | null, damage: number) => {
    if (state.over) return; // the last one standing stays standing
    const lost = Math.min(to.health, damage);
    to.health -= lost;
    if (by && by !== to) { by.stats.damage += lost; to.lastHitBy = by.id; to.lastHitTick = tick; }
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
    if (cause === 'comet' || cause === 'meteor' || cause === 'zap') by.stats.magic++;
    if (to.jelly > 0) { // it hurts, but that is all it does
      events.push({ type: 'hit', by: by.id, id: to.id, x: to.x, z: to.z, force: force * 0.5, damage: Math.round(damage), cause, jelly: true });
      return true;
    }
    const speed = force / BUILDS[to.species].weight;
    to.vx = dx * speed;
    to.vz = dz * speed;
    to.stun = Math.round(Math.max(stun, 8 + speed * 2.2, to.daze));
    to.slipping = false;
    to.act = null;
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

  // 1. Everyone acts and moves.
  for (const f of fighters) {
    const build = BUILDS[f.species];
    const input = inputs[f.id];
    let { x: ix, z: iz } = input;
    const push = Math.hypot(ix, iz);
    if (push > 1) { ix /= push; iz /= push; }
    if (f.out) { haunt(state, f, ix, iz, input.hit || input.swing, events); continue; }

    if (f.rest > 0) f.rest--;
    if (f.safe > 0) f.safe--;
    if (f.shield > 0) f.shield--;
    if (f.stretch > 0) f.stretch--;
    if (f.swingRest > 0) f.swingRest--;
    if (f.healing > 0) { f.healing--; f.health = Math.min(build.health, f.health + HEAL.amount / HEAL.ticks); }
    if (f.fast > 0) f.fast--;
    if (f.jelly > 0) f.jelly--;
    if (f.burger > 0) f.burger--;
    if (f.mog > 0) f.mog--;
    if (f.daze > 0) f.daze--;
    for (const s of SPELL_LIST) if (f.cool[s] > 0) f.cool[s]--;
    if (f.jet) { fly(state, f, ix, iz, input.hit || input.dash, strike, events); continue; }
    f.mana = Math.min(MANA, f.mana + MANA_BACK * build.magic * (state.practice ? 2 : 1) * DT);
    if (input.spell && f.stun === 0) {
      if (f.burger > 0) events.push({ type: 'fizzle', id: f.id, why: 'full' });
      else if (f.cool[input.spell] > 0) events.push({ type: 'fizzle', id: f.id, why: 'rest' });
      else if (f.mana < SPELLS[input.spell].mana) events.push({ type: 'fizzle', id: f.id, why: 'mana' });
      else cast(state, f, input.spell, input.aim, strike, events);
    }
    if (input.buy && f.stun === 0 && f.health > 0 && atShop(f)) {
      if (!canMake(f.bag, input.buy)) events.push({ type: 'fizzle', id: f.id, why: 'items' });
      else if (input.buy === 'smoothie' && f.health >= build.health) events.push({ type: 'fizzle', id: f.id, why: 'healthy' }); // nobody wants to waste bananas
      else {
        craft(f, input.buy, events);
        if (f.jet) continue;
      }
    }

    // Swinging around a tree until the button is let go, then flying off in the direction of travel.
    if (f.swing >= 0) {
      const tree = TREES[f.swing];
      const speed = 5.6 + reachOf(f) * 1.1;
      f.swingFar += (tree.r + 0.7 + reachOf(f) * 0.25 - f.swingFar) * 0.15;
      f.swingAngle += (f.swingDir * speed * DT) / f.swingFar;
      f.x = tree.x + Math.sin(f.swingAngle) * f.swingFar;
      f.z = tree.z + Math.cos(f.swingAngle) * f.swingFar;
      f.y += (SWING.height - f.y) * 0.18;
      const [tx, tz] = [Math.cos(f.swingAngle) * f.swingDir, -Math.sin(f.swingAngle) * f.swingDir];
      f.facing = Math.atan2(tx, tz);
      f.vx = tx * speed; f.vz = tz * speed;
      if (input.swing && --f.swingLeft > 0) continue;
      f.swing = -1;
      f.swingRest = SWING.rest;
      f.dash = SWING.fling; f.dashX = tx; f.dashZ = tz; f.flung = true;
      f.safe = SWING.safe;
      f.struck = [];
      events.push({ type: 'fling', id: f.id });
      shake(state, tree, f.id, events);
      continue;
    }
    if (f.y > 0) f.y = Math.max(0, f.y - 3.6 * DT);

    if (input.dash && f.rest === 0 && f.stun === 0 && !f.act && f.dash === 0) {
      // Dash the way you are pushing, or straight ahead if you are standing still.
      const angle = push > 0.15 ? Math.atan2(ix, iz) : f.facing;
      f.dash = DASH.ticks;
      f.flung = false;
      f.rest = DASH.rest;
      f.dashX = Math.sin(angle);
      f.dashZ = Math.cos(angle);
      f.facing = angle;
      events.push({ type: 'dash', id: f.id, angle });
    }
    if (f.stun > 0) {
      f.stun--;
      const drag = 1 - (f.slipping ? 1.2 : 3.3) * DT;
      f.vx *= drag; f.vz *= drag;
      if (f.stun === 0) f.slipping = false;
    } else if (f.dash > 0) {
      if (!f.flung && f.dash === DASH.ticks - DASH.safeAt) f.safe = f.dash + DASH.grace;
      f.dash--;
      const speed = f.dash === 0 ? build.speed : f.flung ? SWING.flingSpeed : 5.8 + build.speed * 0.8; // ends at running pace, so there is no slide
      f.vx = f.dashX * speed;
      f.vz = f.dashZ * speed;
      if (f.dash === 0) f.flung = false;
    } else {
      const pace = build.speed * 1.18 * (f.act ? 0.5 : 1) * (f.fast > 0 ? DUST.speed : 1) * (f.mogged ? MOG.slow : 1);
      const grip = Math.min(1, (f.fast > 0 ? 6 : 11) * DT); // too fast to turn sharply
      f.vx += (ix * pace - f.vx) * grip;
      f.vz += (iz * pace - f.vz) * grip;
      if (push > 0.15 && !f.act) f.facing += turnTo(f.facing, Math.atan2(ix, iz)) * Math.min(1, 16 * DT);
      const tree = input.swing && !f.act && f.swingRest === 0 ? treeInReach(f) : -1;
      if (tree >= 0) {
        const t = TREES[tree];
        f.swing = tree;
        f.swingAngle = Math.atan2(f.x - t.x, f.z - t.z);
        f.swingFar = distance(f, t);
        f.swingLeft = SWING.ticks;
        // Go round whichever way you were already heading.
        const [hx, hz] = push > 0.15 ? [ix, iz] : [Math.sin(f.facing), Math.cos(f.facing)];
        f.swingDir = Math.cos(f.swingAngle) * hx - Math.sin(f.swingAngle) * hz >= 0 ? 1 : -1;
        f.stats.swings++;
        events.push({ type: 'swing', id: f.id });
        continue;
      }
      if (!f.act && input.hit) {
        const foe = nearestFoe(state, f, reachOf(f) + BODY * 2);
        const turn = foe ? turnTo(f.facing, Math.atan2(foe.x - f.x, foe.z - f.z)) : 9;
        f.act = 'slap';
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
      strike(by, to, by.dashX, by.dashZ, 6.5 * Math.sqrt(more), 14 * more, 'kick');
    } else {
      strike(by, to, dx, dz, build.power * 1.15 * Math.sqrt(more), (4 + build.power * (by.stretch > 0 ? 2.2 : 1.5)) * more, 'slap');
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
      strike(fighters[m.owner], v, (v.x - m.x) / gap, (v.z - m.z) / gap, 7, 34, 'meteor');
    }
  }
  state.meteors = state.meteors.filter((m) => m.left > 0);
  for (const c of state.coconuts) {
    if (--c.left > 0) continue;
    let missed = true;
    for (const v of alive) {
      const gap = distance(v, c) || 0.001;
      if (up(v) || gap > COCONUT.radius + BODY * 0.5) continue;
      missed = false;
      strike(fighters[c.owner], v, (v.x - c.x) / gap, (v.z - c.z) / gap, 2.6, COCONUT.damage, 'coconut', COCONUT.stun);
    }
    if (missed) { put(state, 'coconut', c); events.push({ type: 'land', x: c.x, z: c.z }); } // whole, and ready to be picked up
    else events.push({ type: 'crack', x: c.x, z: c.z });
  }
  state.coconuts = state.coconuts.filter((c) => c.left > 0);
  for (const h of state.holes) {
    h.left--;
    for (const v of alive) {
      const gap = distance(v, h);
      if (v.id === h.owner || up(v) || v.safe > 0 || gap > HOLE.radius) continue;
      if (gap > 0.1) {
        const pull = (17 * (1.15 - gap / HOLE.radius) * DT) / Math.sqrt(BUILDS[v.species].weight);
        v.vx += ((h.x - v.x) / gap) * pull;
        v.vz += ((h.z - v.z) / gap) * pull;
      }
      if (gap < 1.1 && h.left % 15 === 0) {
        const damage = 4 * soft(v);
        wound(v, fighters[h.owner], damage);
        fighters[h.owner].stats.magic++;
        events.push({ type: 'hurt', id: v.id, damage: Math.round(damage), cause: 'hole' });
      }
    }
  }
  state.holes = state.holes.filter((h) => h.left > 0);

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
    Object.assign(f, { out: true, health: 0, wait: TICKS, shield: 0, stretch: 0, healing: 0, stun: 0, slipping: false, act: null, dash: 0, flung: false, swing: -1, safe: 0, daze: 0, fast: 0, jelly: 0, burger: 0, mog: 0, mogged: false });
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
  if (power === 'jetpack') Object.assign(f, { jet: 'up', jetAt: 0, act: null, dash: 0, flung: false, safe: 0, vx: 0, vz: 0 });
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
    events.push({ type: 'crash', x: f.x, z: f.z });
    for (const v of state.fighters) {
      const gap = distance(v, f) || 0.001;
      if (v === f || v.out || v.jet || v.y > 1.2 || gap > JET.radius + BODY * 0.5) continue;
      strike(f, v, (v.x - f.x) / gap, (v.z - f.z) / gap, 9, JET.damage, 'crash', 50);
    }
  }
}

/** Drops a coconut near a tree. More often than not it is aimed at where somebody close by is heading. */
function shake(state: BrawlState, tree: { x: number; z: number; r: number }, owner: number, events: BrawlEvent[]) {
  const seed = state.tick * 31 + owner;
  const near = state.fighters.filter((f) => f.id !== owner && !f.out && !f.jet && f.swing < 0 && distance(f, tree) < COCONUT.sniff);
  const prey = near.length && makeRandom(seed)() < 0.7 ? near.reduce((a, b) => (distance(a, tree) <= distance(b, tree) ? a : b)) : null;
  const lead = COCONUT.ticks * DT * 0.6;
  const at = (prey && openSpot(state, { x: prey.x + prey.vx * lead, z: prey.z + prey.vz * lead }, 0, 0.5, seed)) ?? openSpot(state, tree, tree.r + 0.7, tree.r + 3, seed);
  if (!at) return;
  state.coconuts.push({ key: state.tick * 40 + owner * 10 + 9, ...at, left: COCONUT.ticks, owner });
  events.push({ type: 'coconut', ...at });
}

function cast(state: BrawlState, f: Fighter, spell: SpellName, aim: number, strike: Strike, events: BrawlEvent[]) {
  f.mana -= SPELLS[spell].mana;
  f.cool[spell] = Math.round(SPELLS[spell].rest * TICKS * (state.practice ? 0.5 : 1));
  events.push({ type: 'cast', id: f.id, spell });
  const key = state.tick * 40 + f.id * 10;
  switch (spell) {
    case 'comet': {
      // Bend slightly toward whoever is closest to the line that was drawn.
      const foes = state.fighters.filter((o) => o !== f && !o.out && !o.jet && distance(o, f) < 11).map((o) => turnTo(aim, Math.atan2(o.x - f.x, o.z - f.z)));
      const bend = foes.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a), 9);
      const angle = aim + (Math.abs(bend) < 0.3 ? bend : 0);
      if (f.swing < 0) f.facing = angle;
      state.comets.push({ key, x: f.x + Math.sin(angle) * 0.5, z: f.z + Math.cos(angle) * 0.5, vx: Math.sin(angle) * 8.5, vz: Math.cos(angle) * 8.5, left: 85, owner: f.id });
      return;
    }
    case 'shield': f.shield = SHIELD; return;
    case 'stretch': f.stretch = STRETCH; return;
    case 'heal': f.healing = HEAL.ticks; events.push({ type: 'healed', id: f.id }); return;
    case 'wall':
      // A gentle curve, around a point behind the caster.
      for (let i = 0; i < WALL.stones; i++) {
        const angle = f.facing + (i - (WALL.stones - 1) / 2) * 0.28;
        const [bx, bz] = [f.x - Math.sin(f.facing) * 0.95, f.z - Math.cos(f.facing) * 0.95];
        state.walls.push({ key: key + i, x: bx + Math.sin(angle) * 2.4, z: bz + Math.cos(angle) * 2.4, left: WALL.ticks, angle });
      }
      return;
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
    case 'hole': {
      // On top of a foe if one is near, otherwise ahead.
      const foe = nearestFoe(state, f, 6);
      state.holes.push({ key, x: foe?.x ?? f.x + Math.sin(f.facing) * 2.5, z: foe?.z ?? f.z + Math.cos(f.facing) * 2.5, left: HOLE.ticks, owner: f.id });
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
