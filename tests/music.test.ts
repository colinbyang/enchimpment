import { test } from 'node:test';
import assert from 'node:assert/strict';

test('every song has complete bars and real notes', async () => {
  // The player listens for taps and key presses, which do not exist outside a browser.
  Object.assign(globalThis, { addEventListener: () => {}, document: { addEventListener: () => {} } });
  const realInterval = globalThis.setInterval;
  globalThis.setInterval = (() => 0) as unknown as typeof setInterval;
  const { SONGS, pitch } = await import('../src/ui/music.ts');
  globalThis.setInterval = realInterval;
  assert.equal(pitch('A4'), 440);
  for (const [name, song] of Object.entries(SONGS)) {
    for (const part of song.parts) {
      assert.equal(part.bars.length, song.length, `${name} ${part.voice} bars`);
      for (const bar of part.bars) {
        const notes = bar.split(' ');
        assert.equal(notes.length, 8, `${name}: "${bar}"`);
        for (const n of notes.flatMap((c) => c.split('+'))) if (n !== '.' && n !== '-') assert.ok(pitch(n) > 40 && pitch(n) < 2000, `${name}: ${n}`);
      }
    }
    for (const { drum, bars } of song.drums) for (const bar of bars) assert.match(bar, /^[Xxo.]{16}$/, `${name} ${drum}: "${bar}"`);
  }
});
