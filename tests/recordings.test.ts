import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RECORDINGS, retune } from '../src/ui/recordings.ts';

test('every recording is there, and short enough for a game', () => {
  for (const name of RECORDINGS) {
    const file = readFileSync(new URL(`../src/voices/${name}.wav`, import.meta.url));
    assert.equal(file.toString('latin1', 0, 4), 'RIFF', name);
    const seconds = (file.length - 44) / 2 / 44100;
    assert.ok(seconds > 0.3 && seconds < 3.5, `${name} takes ${seconds} s`);
  }
});

test('retuning changes pitch and length separately', () => {
  const hum = Float32Array.from({ length: 44100 }, (_, i) => Math.sin((i * 2 * Math.PI * 150) / 44100));
  const out = retune(hum, 1.8, 0.75);
  assert.equal(out.length, 33075);
  let waves = 0;
  for (let i = 1; i < out.length; i++) if (out[i - 1] < 0 && out[i] >= 0) waves++;
  assert.ok(Math.abs(waves / 0.75 - 270) < 8, `${waves / 0.75} Hz`); // 150 × 1.8
  assert.ok(Math.max(...out) < 1.15);
});
