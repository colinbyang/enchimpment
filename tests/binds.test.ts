import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_LIST, DEFAULTS, allowed, label, readBinds, rebind } from '../src/ui/binds.ts';

test('changing a key works, and a key already in use trades places', () => {
  assert.equal(rebind(DEFAULTS, 'dash', 0, 'KeyR').dash[0], 'KeyR');
  const swapped = rebind(DEFAULTS, 'hit', 0, 'Mouse2');
  assert.deepEqual([swapped.hit[0], swapped.draw[0]], ['Mouse2', 'Mouse0']);
  assert.equal(new Set(ACTION_LIST.flatMap((a) => swapped[a])).size, ACTION_LIST.length * 2);
  assert.equal(DEFAULTS.hit[0], 'Mouse0', 'the defaults are left alone');
  assert.deepEqual(rebind(DEFAULTS, 'hit', 0, 'Mouse0'), DEFAULTS);
});

test('saved keys come back, and nonsense falls back to the usual ones', () => {
  const mine = rebind(DEFAULTS, 'swing', 1, 'KeyG');
  assert.deepEqual(readBinds(JSON.parse(JSON.stringify(mine))), mine);
  const { make1, make2, make3, make4, make5, make6, ...before } = rebind(DEFAULTS, 'hit', 1, 'Digit2'); // saved before there were shops
  const now = readBinds(before);
  assert.equal(now.hit[1], 'Digit2');
  assert.equal(new Set(ACTION_LIST.flatMap((a) => now[a])).size, ACTION_LIST.length * 2, `${make1}${make2}${make3}${make4}${make5}${make6}`);
  for (const bad of [undefined, null, 5, {}, { up: ['KeyW'] }, { ...mine, up: ['KeyS', 'KeyS'] }, { ...mine, up: [1, 2] }]) assert.deepEqual(readBinds(bad), DEFAULTS);
});

test('keys have readable names, and browser keys are refused', () => {
  assert.deepEqual(['KeyW', 'ArrowUp', 'ShiftLeft', 'Mouse2', 'Space', 'Digit1'].map(label), ['W', 'Up arrow', 'Left Shift', 'Right click', 'Space', '1']);
  assert.deepEqual(['Escape', 'ControlLeft', 'F5', 'KeyF', 'Mouse3'].map(allowed), [false, false, false, true, true]);
});
