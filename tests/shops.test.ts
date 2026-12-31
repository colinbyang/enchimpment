import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BURGER, COCONUT, DUST, IDLE, JELLY, JET, MOG, SMOOTHIE, TICKS, TREES, atShop, clear, startBrawl, step, type BrawlEvent, type BrawlState, type Fighter, type Input } from '../src/engine/brawl.ts';
import { BUILDS } from '../src/engine/builds.ts';
import { POCKET, POWER_LIST, SHOPS, emptyBag, type ItemName, type PowerName } from '../src/engine/shop.ts';
import { SPELLS } from '../src/engine/spells.ts';

/** Two chimps, with the first one beside a stall, carrying whatever it is given. */
function customer(bag: Partial<Record<ItemName, number>>): BrawlState {
  const s = startBrawl(['chimp', 'chimp']);
  s.items = [];
  Object.assign(s.fighters[0], { x: SHOPS[0].x * 0.86, z: SHOPS[0].z * 0.86, bag: { ...emptyBag(), ...bag } });
  Object.assign(s.fighters[1], { x: -5, z: -1 });
  return s;
}
function run(state: BrawlState, first: Input, ticks: number, then: Input = IDLE) {
  const events: BrawlEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const r = step(state, [i ? then : first, IDLE]);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events, me: state.fighters[0], foe: state.fighters[1] };
}
const buy = (power: PowerName): Input => ({ ...IDLE, buy: power });
const lost = (f: Fighter) => BUILDS[f.species].health - f.health;

test('a spell has to rest before it can be cast again, but others can be cast meanwhile', () => {
  const cast: Input = { ...IDLE, spell: 'comet' };
  const casts = (r: { events: BrawlEvent[] }) => r.events.filter((e) => e.type === 'cast').length;
  let r = run(customer({}), cast, 30);
  assert.equal(casts(r), 1);
  r = run(r.state, cast, 1);
  assert.ok(casts(r) === 0 && r.events.some((e) => e.type === 'fizzle' && e.why === 'rest'));
  assert.equal(casts(run(r.state, { ...IDLE, spell: 'shield' }, 1)), 1);
  assert.equal(casts(run(run(r.state, IDLE, SPELLS.comet.rest * TICKS).state, cast, 1)), 1);
});

test('stalls stand clear of trees, and only twigs, rocks and mushrooms grow by themselves', () => {
  for (const s of SHOPS) for (const t of TREES) assert.ok(Math.hypot(s.x - t.x, s.z - t.z) > s.r + t.r + 0.8);
  const kinds = startBrawl(['chimp', 'gibbon', 'gorilla', 'capuchin']).items.map((i) => i.kind);
  assert.deepEqual([...new Set(kinds)].sort(), ['mushroom', 'rock', 'twig']);
  assert.ok(!startBrawl(['chimp', 'chimp'], true).items.some((i) => i.kind === 'coconut'));
});

test('walking over something picks it up, until the pocket is full', () => {
  const s = customer({ rock: POCKET - 1 });
  const { x, z } = s.fighters[0];
  s.items = [1, 2].map((key) => ({ key: -key, kind: 'rock', x, z }));
  const { me, state } = run(s, IDLE, 5);
  assert.deepEqual([me.bag.rock, state.items.length], [POCKET, 1]);
});

test('a coconut that misses can be picked up, and one that hits is gone', () => {
  const s = customer({});
  s.coconuts = [{ key: 1, x: 5, z: -1, left: COCONUT.ticks }, { key: 2, x: -5, z: -1, left: COCONUT.ticks }];
  const { state, foe } = run(s, IDLE, COCONUT.ticks + 1);
  assert.deepEqual(state.items.map((i) => [i.kind, i.x]), [['coconut', 5]]);
  assert.equal(lost(foe), COCONUT.damage);
});

test('gnomes want the full price, and only trade at their stall', () => {
  for (const power of POWER_LIST) assert.ok(run(customer({ rock: 1 }), buy(power), 1).events.some((e) => e.type === 'fizzle'));
  const far = customer({ mushroom: 2, rock: 1 });
  Object.assign(far.fighters[0], { x: 2, z: 2 });
  assert.equal(atShop(far.fighters[0]), false);
  assert.equal(run(far, buy('dust'), 1).me.fast, 0);
  const { me } = run(customer({ mushroom: 3, rock: 1 }), buy('dust'), 1);
  assert.ok(me.fast > 0 && me.bag.mushroom === 1 && me.bag.rock === 0 && me.stats.crafts === 1);
});

test('the jetpack flies where it is steered, cannot be hit, flattens whoever is there and leaves you dizzy', () => {
  let r = run(customer({ coconut: 1, twig: 2, rock: 2 }), buy('jetpack'), JET.up + 2);
  assert.equal(r.me.jet, 'aim');
  r.state.comets.push({ key: 1, x: r.me.x, z: r.me.z, vx: 0.1, vz: 0, left: 5, owner: 1 });
  for (let i = 0; i < JET.aim && Math.hypot(r.foe.x - r.me.x, r.foe.z - r.me.z) > 0.5; i++) r = run(r.state, { ...IDLE, x: r.foe.x - r.me.x, z: r.foe.z - r.me.z }, 1);
  assert.equal(lost(r.me), 0);
  r = run(r.state, { ...IDLE, hit: true }, 25, { ...IDLE, hit: true });
  r = run(r.state, IDLE, JET.drop);
  assert.equal(r.me.jet, null);
  assert.ok(lost(r.foe) >= JET.damage);
  assert.ok(r.me.stun > 0 && r.me.daze > 0 && r.me.y === 0);
  assert.ok(r.me.stun <= TICKS, 'dizzy for a second at most');
});

test('the jetpack comes down by itself in the end', () => {
  const { me } = run(customer({ coconut: 1, twig: 2, rock: 2 }), buy('jetpack'), JET.up + JET.aim + JET.drop + 5);
  assert.equal(me.jet, null);
});

test('a smoothie heals a fixed amount, never past full, and is not wasted on the healthy', () => {
  const drink = (health: number) => {
    const s = customer({ banana: 3 });
    s.fighters[0].health = health;
    return run(s, buy('smoothie'), 1).me;
  };
  assert.deepEqual([drink(3).health, drink(3).bag.banana, drink(3).fast], [3 + SMOOTHIE.heal, 0, 0]);
  assert.equal(lost(drink(BUILDS.chimp.health - 10)), 0);
  const well = run(customer({ banana: 3 }), buy('smoothie'), 1);
  assert.equal(well.me.bag.banana, 3);
  assert.ok(well.events.some((e) => e.type === 'fizzle' && e.why === 'healthy'));
});

test('mushroom dust makes you far faster', () => {
  const race = (fast: number) => {
    const s = customer({});
    Object.assign(s.fighters[0], { x: -5.5, z: -1.6, fast });
    s.fighters[1].z = 9;
    assert.ok(clear(s, s.fighters[0], { x: -1.5, z: -1.6 }, 0.4));
    return run(s, { ...IDLE, x: 1 }, 25, { ...IDLE, x: 1 }).me.x + 5.5;
  };
  assert.ok(race(DUST.ticks) > race(0) * 1.6);
});

test('jelly takes about half the damage and is never stunned or moved', () => {
  const slap = (jelly: number) => {
    const s = customer({});
    Object.assign(s.fighters[0], { x: -5.5, z: -1, facing: Math.PI / 2 });
    Object.assign(s.fighters[1], { x: -4.6, z: -1, jelly });
    return run(s, { ...IDLE, hit: true }, 20);
  };
  const [soft, solid] = [slap(300), slap(0)];
  assert.ok(solid.foe.x > -4.4 && soft.foe.stun === 0 && Math.abs(soft.foe.x + 4.6) < 0.05);
  assert.ok(Math.abs(lost(soft.foe) - lost(solid.foe) * JELLY.hurt) < 0.01);
  assert.ok( soft.events.some((e) => e.type === 'hit' && e.jelly));
});

test('a burger means bigger, harder slaps and less pain, but no magic', () => {
  const { me, state } = run(customer({ rock: 2, twig: 1, mushroom: 1 }), buy('burger'), 1);
  assert.ok(me.burger > 0 && me.bag.rock === 0);
  assert.ok(run(state, { ...IDLE, spell: 'comet' }, 1).events.some((e) => e.type === 'fizzle' && e.why === 'full'));
  const slap = (by: number, to: number, gap: number) => {
    const s = customer({});
    Object.assign(s.fighters[0], { x: -5.5, z: -1, facing: Math.PI / 2, burger: by });
    Object.assign(s.fighters[1], { x: -5.5 + gap, z: -1, burger: to });
    return lost(run(s, { ...IDLE, hit: true }, 20).foe);
  };
  assert.ok(slap(300, 0, 1) > slap(0, 0, 1) * 1.6);
  assert.ok(Math.abs(slap(0, 300, 1) - slap(0, 0, 1) * BURGER.hurt) < 0.01);
  assert.ok(slap(300, 0, 1.9) > 0 && slap(0, 0, 1.9) === 0, 'reaches further');
});

test('coconuts mostly go for whoever is near the tree', () => {
  let close = 0;
  let fell = 0;
  for (let t = 0; t < 200; t++) {
    const s = customer({});
    s.tick = s.nextCoconut = 500 + t; // one is just about to fall
    Object.assign(s.fighters[0], { out: true, x: 9 });
    Object.assign(s.fighters[1], { x: -3.4, z: 0 });
    const [c] = run(s, IDLE, 1).state.coconuts;
    if (c) fell++;
    if (c && Math.hypot(c.x + 3.4, c.z) < 0.75) close++;
  }
  assert.ok(close > fell * 0.4 && close < fell * 0.95, `${close} of ${fell}`);
});

test('a black pill mogs everyone close by: they get slow and weak, and it wears off with distance', () => {
  const { me } = run(customer({ mushroom: 4 }), buy('pill'), 1);
  assert.ok(me.mog > 0 && me.bag.mushroom === 0);
  const scene = (mog: number, gap: number, foeMog = 0) => {
    const s = customer({});
    Object.assign(s.fighters[1], { x: -5.5, z: -1, facing: Math.PI / 2, mog });
    Object.assign(s.fighters[0], { x: -5.5 - gap, z: -1, facing: Math.PI / 2, mog: foeMog });
    return s;
  };
  const near = run(scene(300, 1), { ...IDLE, hit: true }, 20);
  const plain = run(scene(0, 1), { ...IDLE, hit: true }, 20);
  assert.ok(Math.abs(lost(near.foe) - lost(plain.foe) * MOG.weak) < 0.01 && lost(plain.foe) > 0);
  assert.equal(near.events.filter((e) => e.type === 'mogged').length, 1, 'said once, not every tick');
  const walk: Input = { ...IDLE, z: 1 };
  const speed = (s: BrawlState) => run(s, walk, 15, walk).me.vz;
  assert.ok(speed(scene(300, 1)) < speed(scene(0, 1)) * 0.6);
  assert.ok(!run(scene(300, MOG.radius + 0.5), IDLE, 1).me.mogged && !run(scene(300, 1, 300), IDLE, 1).me.mogged, 'two moggers cancel out');
});
