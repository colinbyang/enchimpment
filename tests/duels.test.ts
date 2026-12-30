import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICKS, TREES, WORLD, roundPoints, startBrawl, step, type Input } from '../src/engine/brawl.ts';
import { BUILDS, SPECIES_LIST } from '../src/engine/builds.ts';
import { Bot } from '../src/engine/bot.ts';
import { makeRandom } from '../src/engine/rng.ts';

test('bot duels always finish, stay sane, and replay identically', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const random = makeRandom(seed);
    const species = [0, 1, 2, 3].map((i) => SPECIES_LIST[(seed + i) % SPECIES_LIST.length]);
    const bots = species.map((_, id) => new Bot(id, random));
    let state = startBrawl(species);
    const log: Input[][] = [];
    while (!state.over) {
      const inputs = bots.map((b) => b.decide(state));
      log.push(inputs);
      state = step(state, inputs).state;
      assert.ok(state.tick < 180 * TICKS, 'duel dragged on');
      for (const f of state.fighters) {
        assert.ok(Number.isFinite(f.x + f.z + f.y + f.facing + f.health + f.mana));
        assert.ok(f.health >= 0 && f.health <= BUILDS[f.species].health && f.mana >= 0 && Math.hypot(f.x, f.z) < WORLD + 2);
        if (!f.out && !f.jet) for (const t of TREES) assert.ok(Math.hypot(f.x - t.x, f.z - t.z) > t.r * 0.8, 'inside a tree');
      }
    }
    assert.deepEqual([...roundPoints(state)].sort(), [0, 1, 2, 3]);
    let replay = startBrawl(species);
    for (const inputs of log) replay = step(replay, inputs).state;
    assert.deepEqual(replay, state);
  }
});
