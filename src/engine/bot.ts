import { BODY, COCONUT, IDLE, JET, atShop, MANA, TICKS, clear, fireRadius, manaFor, nearestFoe, nextTree, reachOf, solids, treeInReach, type BrawlState, type Fighter, type Input } from './brawl.ts';
import { BUILDS } from './builds.ts';
import { POCKET, POWER_LIST, SHOPS, canMake } from './shop.ts';
import type { SpellName } from './spells.ts';
import { pick, type Random } from './rng.ts';

/** Plays one fighter. It holds a little memory, so make a new one for each duel. */
export class Bot {
  private id: number;
  private random: Random;
  private target = -1;
  private rethink = 0;
  private circle = 1;     // which way it likes to circle
  private brave = 4;      // how far away it likes to stand
  private hesitate = 0;   // ticks before it reacts to a chance to slap
  private muse: number;   // ticks until it has "drawn" its next spell
  private hanging = 0;    // ticks it means to keep swinging
  private chained = 0;    // trees it has caught in a row
  private shopping = false; // in the mood to gather things
  private seen = new Set<number>(); // fireballs it has already made up its mind about

  constructor(id: number, random: Random) {
    this.id = id;
    this.random = random;
    this.muse = 60 + random() * 120;
  }

  decide(state: BrawlState): Input {
    const { random } = this;
    const me = state.fighters[this.id];
    const others = state.fighters.filter((f) => !f.out && !f.jet && f.veil === 0 && f.id !== me.id);
    if (others.length === 0) {
      if (me.jet || !state.fighters.some((f) => f.veil > 0 && f !== me)) return IDLE;
      const far = Math.hypot(me.x, me.z) || 1; // somebody is out there: keep moving, around the middle
      return { ...IDLE, x: (-me.z / far) * this.circle, z: (me.x / far) * this.circle };
    }
    if (this.rethink-- <= 0 || !others.some((f) => f.id === this.target)) {
      this.rethink = Math.round((1.5 + random() * 2.5) * TICKS);
      this.target = random() < 0.6 ? nearestFoe(state, me)!.id : pick(others, random).id;
      this.circle = random() < 0.5 ? 1 : -1;
      this.shopping = random() < 0.4;
      this.brave = random() < 0.35 ? 0.9 : 3 + random() * 2.5; // sometimes it comes in swinging
    }
    const foe = state.fighters[this.target];
    const dx = foe.x - me.x;
    const dz = foe.z - me.z;
    const gap = Math.hypot(dx, dz) || 0.01;
    const out = Math.hypot(me.x, me.z) || 0.01;
    if (me.out) return { ...IDLE, x: dx / Math.max(1, gap), z: dz / Math.max(1, gap), hit: gap < 0.7 && random() < 0.08 };
    if (me.jet) return { ...IDLE, x: dx / Math.max(0.8, gap), z: dz / Math.max(0.8, gap), hit: gap < 1 && me.jetAt < JET.aim && random() < 0.07 };
    if (me.swing >= 0) {
      if (me.chain > this.chained) this.hanging = 12 + random() * 35;
      this.chained = me.chain;
      return { ...IDLE, x: dx / gap, z: dz / gap, swing: this.hanging-- > 0 };
    }
    // Flying off a tree: now and then it is quick enough to reach the next one.
    if (me.flung) return { ...IDLE, x: dx / gap, z: dz / gap, dash: random() < 0.025 && nextTree(state, me, Math.atan2(dx, dz)) !== null };
    this.chained = 0;

    if (me.stun > 0 && me.hitAt === state.tick && random() < 0.2) return { ...IDLE, x: -dx / gap, z: -dz / gap, dash: true }; // sometimes its timing is perfect

    const sees = clear(state, me, foe);
    const low = me.health < BUILDS[me.species].health * 0.35;
    const reach = reachOf(me);
    const like = me.burger > 0 || me.mog > 0 || me.veil > 0 ? 1 : me.stretch > 0 ? reach * 0.75 + BODY : foe.mog > 0 ? 5 : low ? 5.5 : Math.max(reach * 0.75 + BODY, this.brave);
    const want = gap > like ? 1 : gap < like * 0.6 ? -0.7 : 0.05;
    let x = (dx / gap) * want - (dz / gap) * 0.45 * this.circle;
    let z = (dz / gap) * want + (dx / gap) * 0.45 * this.circle;
    // Run an errand: to a hut if it can afford something, or else to something lying nearby.
    const near = <T extends { x: number; z: number }>(spots: readonly T[]) => spots.reduce<T | null>((a, b) => (!a || Math.hypot(b.x - me.x, b.z - me.z) < Math.hypot(a.x - me.x, a.z - me.z) ? b : a), null);
    const ready = POWER_LIST.filter((p) => canMake(me.bag, p) && (p !== 'smoothie' || me.health < BUILDS[me.species].health * 0.6)); // it saves its bananas until it is hurt
    const hut = ready.length > 0 && fireRadius(state) > 9.6 ? near(SHOPS) : null;
    const goal = hut ?? (this.shopping || me.fast > 0 ? near(state.items.filter((i) => me.bag[i.kind] < POCKET)) : null);
    if (goal && (hut || Math.hypot(goal.x - me.x, goal.z - me.z) < 5)) {
      const far = Math.hypot(goal.x - me.x, goal.z - me.z) || 0.01;
      x = (goal.x - me.x) / far;
      z = (goal.z - me.z) / far;
    }
    const buy = hut && atShop(me) && random() < 0.05 ? pick(ready, random) : null;
    // Stay off the edge and out of the fire and falling meteors.
    const away = (at: { x: number; z: number }, near: number, push: number) => {
      const far = Math.hypot(me.x - at.x, me.z - at.z) || 0.01;
      if (far < near) { x += ((me.x - at.x) / far) * push; z += ((me.z - at.z) / far) * push; }
    };
    const danger = Math.max(0, (out - (Math.min(11, fireRadius(state)) - 1.2)) * 1.8);
    x -= (me.x / out) * danger; z -= (me.z / out) * danger;
    for (const m of state.meteors) if (m.owner !== me.id && m.left < 40) away(m, 1.9, 1.8);
    for (const c of state.coconuts) if (c.left < 25) away(c, COCONUT.radius + 0.35, 1);
    // Walk around solid things: slide along their side instead of into them.
    for (const s of solids(state)) {
      const [sx, sz] = [s.x - me.x, s.z - me.z];
      const far = Math.hypot(sx, sz) || 0.01;
      const into = (x * sx + z * sz) / far;
      if (far > s.r + 0.95 || into <= 0) continue;
      const side = Math.sign(x * sz - z * sx) || this.circle;
      x += (-sx / far) * into + (sz / far) * into * side;
      z += (-sz / far) * into + (-sx / far) * into * side;
    }

    // A fireball is coming: swing out of the way if there is a tree, or dash aside. Often it just gets hit.
    if (me.stun === 0 && !me.act && me.dash === 0) {
      for (const c of state.comets) {
        const [cx, cz] = [me.x - c.x, me.z - c.z];
        const near = Math.hypot(cx, cz);
        if (c.owner === me.id || this.seen.has(c.key) || near > 3 || c.vx * cx + c.vz * cz < 0) continue;
        this.seen.add(c.key);
        const roll = random();
        if (roll < 0.3 && treeInReach(me) >= 0 && me.swingRest === 0) { this.hanging = 25 + random() * 45; return { ...IDLE, x, z, swing: true }; }
        if (roll < 0.45 && me.rest === 0) { const side = random() < 0.5 ? 1 : -1; return { ...IDLE, x: -c.vz * side, z: c.vx * side, dash: true }; }
      }
      // Now and then, swing just to get around faster.
      if (gap > 3 && random() < 0.004 && treeInReach(me) >= 0) { this.hanging = 20 + random() * 50; return { ...IDLE, x, z, swing: true }; }
    }

    let spell: SpellName | null = null;
    if (me.daze === 0 && !me.stomped && me.burger === 0 && me.veil === 0 && this.muse-- <= 0) {
      const wish = this.choose(state, me, gap, sees, low);
      if (wish && me.mana >= manaFor(me, wish) && me.cool[wish] === 0) {
        spell = wish;
        this.muse = (1.1 + random() * 1.9) * TICKS; // about as long as a person needs to draw
      } else this.muse = 25;
    }
    // Lead the target a little, but not perfectly.
    const lead = gap / 8.5;
    const aim = Math.atan2(dx + foe.vx * lead * 0.7, dz + foe.vz * lead * 0.7) + (random() - 0.5) * 0.45;

    let hit = false;
    if (gap < reach * 0.8 + BODY + 0.1 && foe.y < 0.4) {
      if (this.hesitate > 0) this.hesitate--;
      else {
        hit = true;
        this.hesitate = Math.round((0.45 + random() * 0.9) * TICKS);
      }
    }
    return { x, z, hit, swing: false, dash: false, spell, aim, far: 1.6, buy }; // it puts a wall between the two of them
  }

  private choose(state: BrawlState, me: Fighter, gap: number, sees: boolean, low: boolean): SpellName | null {
    const { random } = this;
    if (me.frenzy > 0) return sees || me.stun > 0 ? 'comet' : null; // it can't cast anything else
    if (me.stun > 0) return pick(['shield', 'zap', 'comet', 'special'], random); // anything to get away
    if (low && me.healing === 0 && random() < 0.6) return 'heal';
    if (low && me.shield === 0 && random() < 0.5) return 'shield';
    if (me.mana < 45 && random() < 0.5) return null; // save up
    if (gap < 2.2) return pick([me.species === 'orangutan' ? 'zap' : 'special', 'shield', 'zap', 'comet'], random);
    if (sees && gap < 6.3) return pick(['comet', 'comet', 'comet', 'zap', 'meteor', me.mana > MANA * 0.8 ? 'wall' : 'comet', me.species === 'gorilla' ? 'comet' : 'special'], random);
    if (sees) return 'comet';
    return gap < 8.5 ? pick(['meteor', 'shield'], random) : null; // they are behind a tree
  }
}
