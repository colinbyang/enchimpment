import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COCONUT, DASH, FIRE, FRENZY, IDLE, LEAP, METEOR, POUND, STRETCH, SWING, TICKS, TREES, VEIL, WALL, WORLD, clear, fireRadius, roundPoints, startBrawl, step, type BrawlEvent, type BrawlState, type Fighter, type Input } from '../src/engine/brawl.ts';
import { BUILDS, SPECIES_LIST, type Species } from '../src/engine/builds.ts';
import { SPELLS, type SpellName } from '../src/engine/spells.ts';
import { Bot } from '../src/engine/bot.ts';
import { makeRandom } from '../src/engine/rng.ts';

const HIT: Input = { ...IDLE, hit: true };
const RIGHT = Math.PI / 2;
const magic = (spell: SpellName, aim = RIGHT): Input => ({ ...IDLE, spell, aim });
/** Runs for a number of ticks. Buttons are only pressed on the first one; moving and holding carry on. */
function run(state: BrawlState, first: Input[], ticks: number) {
  const events: BrawlEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const r = step(state, i === 0 ? first : first.map((f) => ({ ...IDLE, x: f.x, z: f.z, swing: f.swing })));
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}
const OPEN = { x: -5.5, z: -1 }; // a spot with room to the right of it
/** Fighter 0 looking right, fighter 1 some distance to the right, no trees between them. */
function duel(a: Species, b: Species, gap: number, victim: Partial<Fighter> = {}): BrawlState {
  const s = startBrawl([a, b]);
  Object.assign(s.fighters[0], OPEN, { facing: RIGHT });
  Object.assign(s.fighters[1], { x: OPEN.x + gap, z: OPEN.z, ...victim });
  return s;
}
const has = (events: BrawlEvent[], type: BrawlEvent['type']) => events.some((e) => e.type === type);
const lost = (f: Fighter) => BUILDS[f.species].health - f.health;

test('trees leave room to walk, and starting places are free', () => {
  TREES.forEach((a, i) => TREES.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r + 0.9)));
  for (const f of startBrawl(['chimp', 'chimp', 'chimp', 'chimp']).fighters) for (const t of TREES) assert.ok(Math.hypot(f.x - t.x, f.z - t.z) > t.r + 0.5);
});

test('a gibbon slaps from where a gorilla cannot reach', () => {
  const lands = (s: Species) => has(run(duel(s, 'chimp', 1.8), [HIT, IDLE], 50).events, 'hit');
  assert.deepEqual([lands('gibbon'), lands('gorilla')], [true, false]);
});

test('a slap hurts once; the heavier you are, the less it moves you', () => {
  const slap = (who: Species) => run(duel('chimp', who, 1.1), [HIT, IDLE], 50);
  const { state, events } = slap('gibbon');
  assert.equal(events.filter((e) => e.type === 'hit').length, 1);
  assert.ok(lost(state.fighters[1]) > 5 && Math.abs(state.fighters[0].stats.damage - lost(state.fighters[1])) < 0.001);
  assert.ok(state.fighters[1].x > slap('gorilla').state.fighters[1].x + 0.2);
});

test('being knocked into a tree hurts extra', () => {
  const s = startBrawl(['gorilla', 'capuchin']);
  Object.assign(s.fighters[0], { x: 2.5, z: 0, facing: -RIGHT }); // facing the big tree in the middle
  Object.assign(s.fighters[1], { x: 1.5, z: 0 });
  assert.ok(run(s, [HIT, IDLE], 40).events.some((e) => e.type === 'hurt' && e.cause === 'slam'));
});

/** Fighter 0 beside the big tree in the middle, holding the swing button while moving up the screen. */
function swinging(ticks: number) {
  const s = startBrawl(['chimp', 'chimp']);
  Object.assign(s.fighters[0], { x: 1.6, z: 0 });
  Object.assign(s.fighters[1], { x: 9, z: 0 });
  return run(s, [{ ...IDLE, z: -1, swing: true }, IDLE], ticks);
}
test('holding swing next to a tree swings you around it, up off the ground', () => {
  const { state, events } = swinging(30);
  const f = state.fighters[0];
  assert.ok(has(events, 'swing') && f.swing === 0 && f.y > 0.8);
  assert.ok(f.z < -0.8, 'went the way it was heading');
  assert.ok(has(run(state, [{ ...IDLE, swing: true }, IDLE], SWING.ticks).events, 'fling'), 'arms get tired');
});

test('swinging avoids slaps and meteors', () => {
  const { state } = swinging(20);
  const f = state.fighters[0];
  Object.assign(state.fighters[1], { x: f.x + 0.9, z: f.z, facing: -RIGHT });
  assert.ok(!has(run(state, [{ ...IDLE, swing: true }, HIT], 25).events, 'hit'));
  state.meteors.push({ key: 1, x: f.x, z: f.z, left: 1, owner: 1 });
  assert.ok(!has(run(state, [{ ...IDLE, swing: true }, IDLE], 1).events, 'hit'));
});

test('letting go flings you, and you kick whoever is in the way', () => {
  const { state } = swinging(20);
  const flying = run(state, [IDLE, IDLE], 1).state;
  const f = flying.fighters[0];
  assert.ok(f.flung && f.dash > 0);
  Object.assign(flying.fighters[1], { x: f.x + f.dashX * 1.5, z: f.z + f.dashZ * 1.5 });
  const { events } = run(flying, [IDLE, IDLE], 20);
  assert.equal(events.filter((e) => e.type === 'hit' && e.cause === 'kick').length, 1);
});

test('you fly the way you push, but never through the trunk', () => {
  const { state } = swinging(20);
  const at = state.fighters[0];
  const out = Math.atan2(at.x, at.z); // straight away from the tree, which stands at 0, 0
  for (const turn of [-1.2, -0.5, 0, 0.5, 1.2]) {
    const f = run(state, [{ ...IDLE, x: Math.sin(out + turn), z: Math.cos(out + turn) }, IDLE], 1).state.fighters[0];
    assert.ok(Math.abs(f.dashX - Math.sin(out + turn)) < 0.1 && Math.abs(f.dashZ - Math.cos(out + turn)) < 0.1, String(turn));
  }
  for (const turn of [2, 2.8, Math.PI]) {
    const f = run(state, [{ ...IDLE, x: Math.sin(out + turn), z: Math.cos(out + turn) }, IDLE], 1).state.fighters[0];
    assert.ok(f.dashX * at.x + f.dashZ * at.z > -0.25, String(turn));
  }
});

/** Swings around the big tree, lets go toward another one, and dashes after a few ticks of flight. */
function chaining(dashAt: number, tree = 1, hold = true) {
  let { state } = swinging(1);
  const [t, events]: [typeof TREES[number], BrawlEvent[]] = [TREES[tree], []];
  const toward = (f: Fighter) => { const far = Math.hypot(t.x - f.x, t.z - f.z); return { x: (t.x - f.x) / far, z: (t.z - f.z) / far }; };
  let since = -1;
  for (let i = 0; i < 150; i++) {
    const f = state.fighters[0];
    const way = toward(f);
    const ready = i > 12 && f.x * way.x + f.z * way.z > 1; // on the side of the trunk that faces the other tree
    if (since < 0 && ready) since = 0;
    const r = step(state, [{ ...IDLE, ...way, swing: since < 0 || (hold && f.swing === tree), dash: since === dashAt }, IDLE]);
    state = r.state; events.push(...r.events);
    if (since >= 0) since++;
    if (since === 70) break;
  }
  return { state, events, me: state.fighters[0] };
}
test('a dash in the middle of the flight catches the next tree', () => {
  const { me, events } = chaining(6);
  assert.ok(has(events, 'leap') && me.swing === 1 && me.chain === 1);
  for (const x of [1.8, 2.4]) { // far from it or right next to it, the nearest tree ahead is the one you get
    const s = duel('chimp', 'chimp', 8);
    Object.assign(s.fighters[0], { x, z: 0.9, flung: true, dash: 15, dashX: 1, dashZ: 0, facing: RIGHT, y: 1, swingLast: 0 });
    assert.equal(run(s, [{ ...IDLE, x: 1, dash: true, swing: true }, IDLE], 12).state.fighters[0].swing, 1);
  }
  assert.ok(!has(chaining(-1).events, 'leap'), 'not without a dash');
  assert.ok(!has(chaining(SWING.fling + 3).events, 'leap'), 'too late');
  const lazy = chaining(6, 1, false); // never takes hold again
  assert.equal(lazy.events.filter((e) => e.type === 'swing').length, 1); // the first catch was before this began
  assert.ok(lazy.me.swing < 0 && lazy.events.filter((e) => e.type === 'fling').length === 2, 'slips off after a moment');
});
test('a chain of trees is quicker and kicks harder, and has to end', () => {
  const kick = (chain: number) => {
    const s = duel('chimp', 'chimp', 1.2);
    Object.assign(s.fighters[0], { flung: true, dash: 10, dashX: 1, dashZ: 0, chain });
    return lost(run(s, [IDLE, IDLE], 8).state.fighters[1]);
  };
  assert.ok(kick(0) > 0 && Math.abs(kick(3) - kick(0) - 3 * LEAP.harder) < 0.01);
  const far = (chain: number) => {
    const s = swinging(20).state;
    s.fighters[0].chain = chain;
    const from = s.fighters[0].swingAngle;
    return Math.abs(run(s, [{ ...IDLE, swing: true }, IDLE], 10).state.fighters[0].swingAngle - from);
  };
  assert.ok(far(3) > far(0) * 1.2);
  const s = duel('chimp', 'chimp', 8);
  const flying = { x: 1.2, z: 1.2, flung: true, dash: 15, dashX: 1, dashZ: 0, facing: RIGHT, y: 1, swingLast: 0 };
  const leaps = (chain: number) => { Object.assign(s.fighters[0], flying, { chain }); return has(run(s, [{ ...IDLE, x: 1, dash: true }, IDLE], 1).events, 'leap'); };
  assert.deepEqual([leaps(0), leaps(LEAP.most - 1), leaps(LEAP.most)], [true, true, false]);
});
test('an invisible chimp cannot be aimed at, and its first slap hurts more and gives it away', () => {
  const hidden = (gap = 1.1) => run(duel('chimp', 'chimp', gap), [magic('special'), IDLE], 1).state;
  const slapped = (s: BrawlState) => run(s, [HIT, IDLE], 40);
  const plain = lost(slapped(duel('chimp', 'chimp', 1.1)).state.fighters[1]);
  const first = slapped(hidden());
  assert.ok(Math.abs(lost(first.state.fighters[1]) - plain * VEIL.backstab) < 0.01);
  assert.ok(has(first.events, 'reveal') && first.state.fighters[0].veil === 0);
  const second = first.state; // the next one is an ordinary slap again
  Object.assign(second.fighters[1], { x: second.fighters[0].x + 1.1, z: second.fighters[0].z, health: 100 });
  assert.ok(Math.abs(100 - slapped(second).state.fighters[1].health - plain) < 0.01);
  const missed = run(hidden(6), [HIT, IDLE], 40).state; // a miss gives it away too, and wastes the surprise
  assert.ok(missed.fighters[0].veil === 0);
  for (const spell of ['zap', 'meteor', 'comet'] as const) {
    const s = hidden(3);
    const r = run(s, [IDLE, magic(spell, -RIGHT + 0.25)], 1).state;
    assert.equal(r.fighters[0].stun, 0);
    if (spell === 'meteor') assert.ok(Math.hypot(r.meteors[0].x - s.fighters[0].x, r.meteors[0].z - s.fighters[0].z) > 1);
    if (spell === 'comet') assert.ok(Math.abs(Math.atan2(r.comets[0].vx, r.comets[0].vz) + RIGHT - 0.25) < 0.01, 'no help with aiming');
  }
  assert.ok(has(run(hidden(6), [magic('comet'), IDLE], 1).events, 'reveal'));
  const over = run(hidden(6), [IDLE, IDLE], VEIL.ticks);
  assert.equal(over.events.filter((e) => e.type === 'reveal').length, 1);
  const bot = new Bot(1, makeRandom(2));
  assert.ok(!bot.decide(hidden(2)).hit && !bot.decide(hidden(2)).spell, 'bots are fooled as well');
});
test('a hit knocks you off a tree, stunned', () => {
  const zapped = (s: BrawlState) => run(s, [{ ...IDLE, swing: true }, { ...IDLE, spell: 'zap' }], 1);
  const { state } = swinging(20);
  Object.assign(state.fighters[1], { x: state.fighters[0].x + 2, z: state.fighters[0].z });
  const { state: after, events } = zapped(state);
  assert.ok(has(events, 'knocked') && after.fighters[0].swing < 0 && after.fighters[0].stun >= SWING.knocked - 1);
  const s = duel('chimp', 'chimp', 2);
  assert.ok(!has(zapped(s).events, 'knocked') && zapped(s).state.fighters[0].stun < SWING.knocked);
  const { state: fell } = run(after, [IDLE, IDLE], 30);
  assert.ok(fell.fighters[0].y === 0 && fell.fighters[0].stun > 0);
});
test('after two trees in a row you have to land for a while', () => {
  const after = (chain: number) => { const s = swinging(20).state; s.fighters[0].chain = chain; return run(s, [IDLE, IDLE], 1).state.fighters[0].swingRest; };
  assert.deepEqual([after(0), after(1)], [SWING.rest, LEAP.rest]);
});

test('a wall comes up where you draw it, but only near you', () => {
  for (const [far, real] of [[1.5, 1.5], [2.5, 2.5], [9, WALL.range], [0.1, WALL.near]]) for (const aim of [0, 1, -2]) {
    const { state } = run(duel('chimp', 'chimp', 8), [{ ...IDLE, spell: 'wall', aim, far }, IDLE], 1);
    const middle = state.walls.slice(2, 4); // the two in the middle
    const [x, z] = [(middle[0].x + middle[1].x) / 2 - OPEN.x, (middle[0].z + middle[1].z) / 2 - OPEN.z];
    assert.ok(Math.abs(Math.hypot(x, z) - real) < 0.05 && Math.abs(Math.atan2(x, z) - aim) < 0.05, `${far} ${aim}: ${x} ${z}`);
  }
});
test('the boulder stuns whoever is under its middle, and only shoves the others', () => {
  const hit = (off: number) => { const s = duel('chimp', 'chimp', 4); s.meteors = [{ key: 1, x: s.fighters[1].x + off, z: s.fighters[1].z, left: 1, owner: 0 }]; return run(s, [IDLE, IDLE], 1).state.fighters[1]; };
  assert.ok(hit(0.3).stun >= METEOR.stun && hit(1.4).stun > 0 && hit(1.4).stun < 40);
  assert.ok(lost(hit(0.3)) === lost(hit(1.4)) && lost(hit(2.2)) === 0);
});
test('a dash ends on a tree if you are holding swing', () => {
  const s = startBrawl(['chimp', 'chimp']);
  Object.assign(s.fighters[0], { x: 3.2, z: 0.2, facing: -RIGHT });
  const { state, events } = run(s, [{ ...IDLE, x: -1, dash: true, swing: true }, IDLE], 12);
  assert.ok(has(events, 'swing') && state.fighters[0].swing >= 0);
});

test('coconuts fall now and then, by themselves', () => {
  for (let i = 0; i < 60; i++) { const s = swinging(20).state; s.tick += i; assert.ok(!has(run(s, [IDLE, IDLE], 1).events, 'coconut'), 'letting go shakes nothing loose'); }
  const times = (x: number) => {
    let s = startBrawl(['chimp', 'chimp'], true);
    s.fighters[0].x += x;
    const list: number[] = [];
    for (let i = 0; i < 180 * TICKS; i++) { const r = step(s, [IDLE, IDLE]); s = r.state; if (has(r.events, 'coconut')) list.push(s.tick); }
    return list;
  };
  const [a, b] = [times(0), times(0.3)];
  assert.deepEqual(a, times(0));
  assert.notDeepEqual(a, b);
  const gaps = a.slice(1).map((t, i) => (t - a[i]) / TICKS);
  assert.ok(a.length >= 11 && a.length <= 20 && gaps.every((g) => g >= COCONUT.soonest && g <= COCONUT.latest) && Math.max(...gaps) > Math.min(...gaps) + 2, gaps.map((g) => g.toFixed(1)).join(' '));
});

test('a coconut lands near a tree and hurts whoever is under it', () => {
  const start = swinging(20).state;
  Object.assign(start, { tick: 900, nextCoconut: 901 });
  const { state } = run(start, [IDLE, IDLE], 1);
  const c = state.coconuts[0];
  assert.ok(TREES.some((t) => { const far = Math.hypot(c.x - t.x, c.z - t.z); return far > t.r + 0.3 && far < COCONUT.sniff + 1; }));
  const land = (at: Partial<Fighter>) => {
    const s = structuredClone(state);
    Object.assign(s.fighters[1], at);
    return run(s, [IDLE, IDLE], COCONUT.ticks);
  };
  const under = land({ x: c.x, z: c.z });
  assert.ok(has(under.events, 'crack') && under.state.coconuts.length === 0);
  assert.equal(under.events.filter((e) => e.type === 'hit' && e.cause === 'coconut' && e.id === 1).length, 1);
  assert.ok(!land({ x: 9, z: 0 }).events.some((e) => e.type === 'hit' && e.id === 1));
  assert.ok(!land({ x: c.x, z: c.z, safe: 200 }).events.some((e) => e.type === 'hit' && e.id === 1));
});

test('a dash is safe only at the end, and then recharges', () => {
  let s = duel('chimp', 'chimp', 4);
  const safe: number[] = [];
  for (let i = 1; i <= 40; i++) {
    s = step(s, [{ ...IDLE, x: 1, dash: i === 1 }, IDLE]).state;
    if (s.fighters[0].safe > 0) safe.push(i);
  }
  assert.deepEqual([safe[0], safe.at(-1)], [DASH.safeAt + 1, DASH.ticks + DASH.grace]);
  assert.equal(s.fighters[0].rest, DASH.rest - 39);
  const dodged = run(duel('chimp', 'chimp', 1.1, { safe: 60 }), [HIT, IDLE], 40).events;
  assert.ok(has(dodged, 'dodge') && !has(dodged, 'hit'));
});

test('a fireball follows the drawn line, and trees and walls stop it', () => {
  assert.ok(has(run(duel('chimp', 'chimp', 3), [magic('comet'), IDLE], 60).events, 'hit'));
  assert.ok(!has(run(duel('chimp', 'chimp', 3), [magic('comet', -RIGHT), IDLE], 60).events, 'hit'));
  const behind = startBrawl(['chimp', 'chimp']);
  Object.assign(behind.fighters[0], { x: -3, z: 0 });
  Object.assign(behind.fighters[1], { x: 3, z: 0 });
  const blocked = run(behind, [magic('comet'), IDLE], 60).events;
  assert.ok(has(blocked, 'burst') && !has(blocked, 'hit'));
  const walled = run(duel('chimp', 'chimp', 4, { facing: -RIGHT }), [IDLE, magic('wall')], WALL.rise).state;
  assert.equal(walled.walls.length, WALL.stones);
  assert.ok(!clear(walled, walled.fighters[0], walled.fighters[1]));
  assert.ok(!has(run(walled, [magic('comet'), IDLE], 60).events, 'hit'));
});

test('lightning needs to see its target', () => {
  assert.ok(run(duel('chimp', 'chimp', 3), [magic('zap'), IDLE], 2).state.fighters[1].stun > 30);
  const behind = startBrawl(['chimp', 'chimp']);
  Object.assign(behind.fighters[0], { x: -2, z: 0 });
  Object.assign(behind.fighters[1], { x: 2, z: 0 });
  assert.ok(!has(run(behind, [magic('zap'), IDLE], 2).events, 'hit'));
});

test('shield blocks one hit and bounces the slapper', () => {
  const s = run(duel('chimp', 'chimp', 1.1), [IDLE, magic('shield')], 5).state;
  const { state, events } = run(s, [HIT, IDLE], 30);
  assert.ok(has(events, 'block') && lost(state.fighters[1]) === 0 && state.fighters[1].shield === 0);
  assert.ok(state.fighters[0].x < OPEN.x - 0.3);
});

test('meteor and healing do their jobs', () => {
  assert.ok(has(run(duel('chimp', 'chimp', 3), [magic('meteor'), IDLE], METEOR.ticks + 2).events, 'hit'));
  assert.ok(!has(run(duel('chimp', 'chimp', 3), [magic('meteor'), { ...IDLE, z: -1 }], METEOR.ticks + 2).events, 'hit'), 'you can run from a meteor');
  const hurt = duel('chimp', 'chimp', 4);
  hurt.fighters[0].health = 40;
  const healed = run(hurt, [magic('heal'), IDLE], 100).state.fighters[0].health;
  assert.ok(Math.abs(healed - 60) < 0.01, `${healed}`);
});

test('casting breaks you free in the middle of a combo', () => {
  const beaten = run(duel('gibbon', 'chimp', 1.1), [HIT, IDLE], 9).state;
  assert.ok(beaten.fighters[1].stun > 5);
  const { state, events } = run(beaten, [IDLE, magic('shield')], 1);
  assert.ok(has(events, 'free') && state.fighters[1].stun === 0 && state.fighters[1].safe > 15 && state.fighters[1].shield > 0);
  const again = run({ ...state, fighters: state.fighters.map((f) => ({ ...f, act: null })) }, [HIT, IDLE], 18);
  assert.ok(has(again.events, 'dodge') && !has(again.events, 'hit'));
  const poor = { ...beaten, fighters: beaten.fighters.map((f) => ({ ...f, mana: 1 })) };
  assert.ok(run(poor, [IDLE, magic('shield')], 1).state.fighters[1].stun > 0, 'not without mana');
});

test('the star does something else for each monkey', () => {
  const star = (who: Species, gap = 4, more: Partial<Fighter> = {}, ticks = 1) => run(duel(who, 'chimp', gap, more), [magic('special'), IDLE], ticks);
  const pound = (gap: number) => run(duel('gorilla', 'chimp', gap), [magic('special'), IDLE], POUND.ticks);
  const near = pound(2.4);
  assert.ok(has(near.events, 'stomp') && near.state.fighters[1].stun > 110 && near.state.fighters[0].stun === 0 && near.state.fighters[0].y === 0);
  assert.ok(!has(pound(3.4).events, 'hit'), 'out of range');
  const tree = startBrawl(['gorilla', 'chimp']); // the chimp swings around the big tree and is right beside the gorilla as it lands
  Object.assign(tree.fighters[0], { x: 2.6, z: 0 });
  Object.assign(tree.fighters[1], { x: 0, z: 1.6, y: 1, swing: 0, swingAngle: 0, swingFar: 1.6, swingDir: 1, swingLeft: 99 });
  const over = run(tree, [magic('special'), { ...IDLE, swing: true }], POUND.ticks);
  const [g, c] = over.state.fighters;
  assert.ok(Math.hypot(g.x - c.x, g.z - c.z) < POUND.radius && has(over.events, 'stomp') && !has(over.events, 'hit'), 'swinging monkeys are above it');
  const slapFrom = (gap: number, first: Input) => { // after the star, or after nothing
    const s = run(duel('gibbon', 'chimp', gap), [first, IDLE], 5).state;
    return lost(run(s, [HIT, IDLE], 40).state.fighters[1]);
  };
  assert.ok(slapFrom(2.5, magic('special')) > 0 && slapFrom(2.5, IDLE) === 0, 'long arms reach further');
  assert.ok(Math.abs(slapFrom(1.2, magic('special')) - slapFrom(1.2, IDLE)) < 0.01, 'but hit no harder');
  assert.equal(run(star('gibbon').state, [IDLE, IDLE], STRETCH.ticks).state.fighters[0].stretch, 0);

  for (const heavy of ['capuchin', 'chimp', 'gorilla'] as const) for (const gap of [1.5, 3, 4.2]) {
    const { fighters } = run(duel('orangutan', heavy, gap), [magic('special'), IDLE], 45).state;
    const end = fighters[1].x - fighters[0].x;
    assert.ok(end > 0.6 && end < 1.5, `${heavy} from ${gap} ends up at ${end}`);
  }
  assert.ok(!has(star('orangutan', 4, { shield: 100 }, 40).events, 'hit'), 'a shield stops the vine');

  assert.equal(star('chimp').state.fighters[0].veil, VEIL.ticks);
  const alone = star('orangutan', 12);
  assert.ok(alone.events.some((e) => e.type === 'fizzle' && e.why === 'nobody') && alone.state.fighters[0].mana === 100);

  const balls = (s: BrawlState) => { let n = 0; for (let i = 0; i < 5; i++) { const r = run(s, [magic('comet', -RIGHT), IDLE], 20); n += r.events.filter((e) => e.type === 'cast').length; s = r.state; } return n; };
  const mad = star('capuchin').state;
  assert.deepEqual([balls(mad), balls(duel('capuchin', 'chimp', 4))], [5, 1]);
  for (const other of ['zap', 'meteor', 'shield', 'wall', 'heal'] as const) {
    const tried = run(mad, [magic(other), IDLE], 1);
    assert.ok(!has(tried.events, 'cast') && tried.events.some((e) => e.type === 'fizzle' && e.why === 'frenzy'), `no ${other} in a frenzy`);
  }
  assert.ok(has(run(run(mad, [IDLE, IDLE], FRENZY.ticks).state, [magic('shield'), IDLE], 1).events, 'cast'), 'and then they come back');
});

/** Fighter 0 chases fighter 1, who only runs away, over an endless open field. How many slaps land before it gets away? */
function chase(who: Species, prey: Species, first: Input = IDLE): number {
  let s = duel(who, prey, first.spell ? 4 : 1);
  s.fighters[1].health = 9999;
  let [n, last] = [0, 0];
  for (let t = 0; t < 900 && t - last < 100; t++) {
    const [a, b] = s.fighters;
    const middle = (a.x + b.x) / 2 + 4;
    a.x -= middle; b.x -= middle; a.z = b.z = -1; s.items = [];
    const r = step(s, [{ ...(t === 0 ? first : IDLE), x: 1, hit: b.stun < 20 && b.x - a.x < BUILDS[who].reach + 0.6 }, { ...IDLE, x: 1 }]);
    s = r.state;
    if (r.events.some((e) => e.type === 'hit' && e.cause === 'slap')) { n++; last = t; }
  }
  return n;
}
test('a gorilla is hard to shake off, but its combo ends', () => {
  for (const prey of ['chimp', 'gibbon', 'capuchin'] as const) {
    const n = chase('gorilla', prey);
    assert.ok(n >= 2 && n <= 5, `${n} slaps on a ${prey}`);
  }
});

test('an orangutan tangles whoever it pulls in, and heals by hurting them', () => {
  assert.ok(chase('orangutan', 'chimp', magic('special')) > chase('orangutan', 'chimp'));
  const slapped = (who: Species, tangled: number) => { const s = duel(who, 'chimp', 1.1, { tangled }); s.fighters[0].health = 50; return run(s, [HIT, IDLE], 40).state.fighters[0].health; };
  assert.ok(slapped('orangutan', 200) > 55 && slapped('orangutan', 0) === 50 && slapped('chimp', 200) === 50);
});

test('spells cost mana, which comes back', () => {
  const s = duel('chimp', 'chimp', 4);
  s.fighters[0].mana = 20;
  assert.ok(has(run(s, [magic('meteor'), IDLE], 1).events, 'fizzle'));
  const after = run(s, [magic('comet'), IDLE], 1).state;
  assert.ok(Math.abs(after.fighters[0].mana - (20 - SPELLS.comet.mana)) < 0.5);
  const back = (who: Species) => { const d = duel(who, 'chimp', 4); d.fighters[0].mana = 0; return run(d, [IDLE, IDLE], 60).state.fighters[0].mana; };
  assert.ok(back('chimp') > 5);
  for (const who of SPECIES_LIST) if (who !== 'capuchin') assert.ok(back('capuchin') > back(who) * 1.9, `a capuchin gets mana back much faster than a ${who}`);
});

test('the fire closes in and burns, except in practice', () => {
  const at = (seconds: number, practice = false) => fireRadius({ ...startBrawl(['chimp', 'chimp'], practice), tick: seconds * TICKS });
  assert.ok(at(FIRE.from) > WORLD && at(FIRE.until - 10) < WORLD / 2 + 2 && at(FIRE.until + 9) === FIRE.smallest && at(200, true) > WORLD);
  const s = { ...duel('chimp', 'chimp', 0.7, { x: 9.5, z: 0 }), tick: FIRE.until * TICKS };
  assert.ok(lost(run(s, [IDLE, IDLE], 60).state.fighters[1]) > 10);
});

test('running out of health ends it and gives credit; in practice you come back', () => {
  const { state } = run(duel('chimp', 'chimp', 1.1, { health: 3 }), [HIT, IDLE], 40);
  assert.deepEqual([state.over, state.winner, state.fighters[1].out, state.fighters[0].stats.knockouts], [true, 0, true, 1]);
  assert.deepEqual(roundPoints(state), [3, 2]);
  const practice = run({ ...duel('chimp', 'chimp', 1.1, { health: 3 }), practice: true }, [HIT, IDLE], 40);
  assert.ok(has(practice.events, 'return') && practice.state.fighters[1].health === BUILDS.chimp.health && !practice.state.over);
});

test('ghosts drop peels that make monkeys slip', () => {
  const s = startBrawl(['chimp', 'chimp', 'chimp']);
  Object.assign(s.fighters[0], { out: true, x: -4.5, z: -1 });
  Object.assign(s.fighters[1], OPEN);
  const { state, events } = run(s, [HIT, { ...IDLE, x: 1 }, IDLE], 40);
  assert.ok(events.some((e) => e.type === 'slip' && e.id === 1 && e.owner === 0));
  assert.equal(state.fighters[0].stats.haunts, 1);
});

test('a ground pound gives the gorilla one sure hit, which ends the stun', () => {
  for (const prey of ['gorilla', 'orangutan', 'chimp', 'gibbon', 'capuchin'] as const) for (const gap of [0.9, 1.8, 2.7]) {
    let s = run(duel('gorilla', prey, gap), [magic('special'), IDLE], POUND.ticks).state;
    assert.ok(s.fighters[1].stomped, `${prey} at ${gap}`);
    let after = -1;
    for (let t = 0; t < POUND.stun - 2 && after < 0; t++) {
      const [a, b] = s.fighters;
      const far = Math.hypot(b.x - a.x, b.z - a.z);
      const r = step(s, [{ ...IDLE, x: (b.x - a.x) / far, z: (b.z - a.z) / far, hit: far < BUILDS.gorilla.reach + 0.3 }, magic('comet')]); // it tries to break free all along
      s = r.state;
      assert.ok(!has(r.events, 'free'));
      if (r.events.some((e) => e.type === 'hit' && e.cause === 'slap')) after = s.fighters[1].stun;
    }
    assert.ok(after > 0 && after < 35 && !s.fighters[1].stomped, `${prey} at ${gap}: ${after}`);
  }
});

test('a dash right as a hit lands gets you out of it, but hammering the button does not', () => {
  const start = () => { const s = duel('gorilla', 'chimp', 1.1); s.fighters[1].rest = 60; return s; }; // the dash is not even ready
  let [s, land] = [start(), 0];
  while (s.fighters[1].stun === 0) { s = step(s, [HIT, IDLE]).state; land++; }
  const press = (when: (t: number) => boolean, before = -999) => {
    let s = start();
    s.fighters[1].dashSeen = before;
    const events: BrawlEvent[] = [];
    for (let t = 1; t <= land + 25; t++) { const r = step(s, [t < 3 ? HIT : IDLE, { ...IDLE, dash: when(t) }]); s = r.state; events.push(...r.events); }
    assert.ok(lost(s.fighters[1]) > 5, 'the hit always hurts');
    return has(events, 'perfect') && s.fighters[1].stun === 0;
  };
  assert.ok(press((t) => t === land - 4) && press((t) => t === land) && press((t) => t === land + 10));
  assert.ok(!press((t) => t === land - 9) && !press((t) => t === land + 15) && !press(() => false));
  assert.ok([0, 2, 4, 6].every((k) => !press((t) => t % 8 === k, 0)), 'hammering'); // and it was already at it before
  const stomp = run(duel('gorilla', 'chimp', 2), [magic('special'), IDLE], POUND.ticks).state;
  assert.ok(!has(run(stomp, [IDLE, { ...IDLE, dash: true }], 5).events, 'perfect'), 'not out of a ground pound');
});

test('a bot whose only foe is up in the air just waits', () => {
  const s = duel('chimp', 'gorilla', 4);
  s.fighters[1].jet = 'aim';
  assert.deepEqual(new Bot(0, makeRandom(1)).decide(s), IDLE);
});
