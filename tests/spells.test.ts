import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPELL_LIST, outline, recognize, type Point } from '../src/engine/spells.ts';
import { makeRandom, type Random } from '../src/engine/rng.ts';

/** A shape as a shaky person would draw it: tilted, stretched, wobbly, perhaps backwards, and not quite closed. */
function scribble(path: Point[], random: Random, wobble: number, closed: boolean): Point[] {
  let dense: Point[] = [];
  for (let i = 1; i < path.length; i++) for (let k = 0; k < 12; k++) dense.push({ x: path[i - 1].x + ((path[i].x - path[i - 1].x) * k) / 12, y: path[i - 1].y + ((path[i].y - path[i - 1].y) * k) / 12 });
  dense.push(path.at(-1)!);
  if (closed) { // start anywhere along the loop, and stop a bit early or late
    const from = Math.floor(random() * dense.length);
    dense = [...dense.slice(from), ...dense.slice(1, from + 1)];
    dense = dense.slice(0, Math.round(dense.length * (0.93 + random() * 0.07)));
  }
  if (random() < 0.5) dense.reverse();
  const tilt = (random() - 0.5) * 0.7;
  const [sx, sy] = [60 + random() * 200, 0.8 + random() * 0.4];
  const [a, b, c] = [random() * 6, random() * 6, 3 + random() * 5];
  return dense.map((p, i) => {
    const t = (i / dense.length) * c;
    const x = p.x - 0.5 + Math.sin(t + a) * wobble;
    const y = (p.y - 0.5) * sy + Math.cos(t * 1.3 + b) * wobble;
    return { x: (x * Math.cos(tilt) - y * Math.sin(tilt)) * sx + 300, y: (x * Math.sin(tilt) + y * Math.cos(tilt)) * sx + 300 };
  });
}

test('every tidy shape is recognised', () => {
  for (const spell of SPELL_LIST) assert.equal(recognize(outline(spell)), spell);
});

test('shaky drawings are recognised nearly every time', () => {
  for (const spell of SPELL_LIST) {
    const random = makeRandom(7);
    const got: Record<string, number> = {};
    for (let i = 0; i < 400; i++) {
      const r = recognize(scribble(outline(spell), random, 0.035, spell === 'shield' || spell === 'meteor' || spell === 'wall')) ?? 'nothing';
      got[r] = (got[r] ?? 0) + 1;
    }
    if (process.env.SHOW) console.log(spell, got);
    assert.ok((got[spell] ?? 0) >= 376, `${spell}: ${JSON.stringify(got)}`);
  }
});

test('a dot is not a spell', () => {
  assert.equal(recognize([{ x: 5, y: 5 }]), null);
  assert.equal(recognize([{ x: 5, y: 5 }, { x: 5, y: 5 }]), null);
});
