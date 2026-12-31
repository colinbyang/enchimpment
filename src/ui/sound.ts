// Sound effects: some are recordings, the rest is made in code.
import type { SpellName } from '../engine/spells.ts';
import type { Species } from '../engine/builds.ts';
import { METEOR } from '../engine/brawl.ts';
import { angels } from './angels.ts';
import { recording, type Recording } from './recordings.ts';

const sound = { on: true, volume: 1 };
/** How loud the effects are. 1 is as loud as they were made, and 0 is off. */
export function setEffects(volume: number) {
  sound.on = volume > 0;
  sound.volume = volume;
  if (mixer) mixer.effects.gain.setTargetAtTime(volume, mixer.ctx.currentTime, 0.03);
}

interface Mixer { ctx: AudioContext; effects: GainNode; music: GainNode }
let mixer: Mixer | null = null;

/** Creates the audio system on first use. Browsers only allow this after a tap or key press. */
export function getMixer(): Mixer {
  if (mixer) return mixer;
  const ctx = new AudioContext();
  const limiter = ctx.createDynamicsCompressor(); // stops loud moments from distorting
  limiter.threshold.value = -10;
  limiter.ratio.value = 8;
  limiter.connect(ctx.destination);
  const effects = ctx.createGain();
  const music = ctx.createGain();
  effects.gain.value = sound.volume;
  effects.connect(limiter);
  music.connect(limiter);
  mixer = { ctx, effects, music };
  return mixer;
}

export function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
let noise: AudioBuffer | null = null;

// Recordings come out far louder than sounds made in code. These lists even them out: below 1 is quieter, above 1 is louder.
const LEVELS = {
  sfx: {
    lost: 0.5, dust: 0.5, jetpack: 0.55, jelly: 0.55, burger: 0.55, dive: 0.65, pill: 0.6, smoothie: 0.65, crash: 0.8,
    bonk: 2.2, dash: 2.2, swing: 2.5, peel: 2, knock: 2, crack: 2, vine: 2, burst: 2, pickup: 1.8, dodge: 1.6, tap: 1.5, block: 1.5, fizzle: 1.4, slip: 1.4,
  },
  signature: { orangutan: 0.7, gorilla: 1.8, capuchin: 1.8 },
  cry: { comet: 0.5, wall: 0.5, meteor: 0.65, heal: 0.65, shield: 0.6, zap: 0.65 },
  hello: 0.6,
};
let level = 1; // of the sound being started right now
function at<A extends unknown[]>(loud: number, start: (...args: A) => void) {
  return (...args: A) => { level = loud; start(...args); level = 1; };
}
function even<T extends object>(sounds: T, levels: Partial<Record<keyof T, number>>): T {
  for (const name of Object.keys(levels) as (keyof T)[]) sounds[name] = at(levels[name]!, sounds[name] as () => void) as T[keyof T];
  return sounds;
}

function tone(from: number, to: number, seconds: number, type: OscillatorType, delay = 0, volume = 0.09) {
  if (!sound.on) return;
  const { ctx, effects } = getMixer();
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + seconds);
  gain.gain.setValueAtTime(volume * level, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  osc.connect(gain).connect(effects);
  osc.start(start);
  osc.stop(start + seconds);
}

/** Filtered noise: low for thuds and rumbles, high for hisses and cracks. */
function hiss(from: number, to: number, seconds: number, delay = 0, volume = 0.25, type: BiquadFilterType = 'lowpass') {
  if (!sound.on) return;
  const { ctx, effects } = getMixer();
  noise ??= makeNoise(ctx);
  const start = ctx.currentTime + delay;
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + seconds);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume * level, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  source.connect(filter).connect(gain).connect(effects);
  source.start(start, Math.random() * 0.5);
  source.stop(start + seconds);
}

const boom = (delay = 0, volume = 0.5) => { hiss(900, 60, 0.5, delay, volume); tone(130, 35, 0.4, 'sine', delay, volume * 0.6); };

const SCREAMS: Recording[] = ['death1', 'death2', 'death4'];
let scream = 0;
export const sfx = even({
  tap: () => tone(500, 700, 0.07, 'triangle'),
  good: () => { tone(520, 660, 0.12, 'triangle'); tone(780, 980, 0.16, 'triangle', 0.1); },
  count: (last: boolean) => tone(last ? 880 : 440, last ? 880 : 440, last ? 0.35 : 0.14, 'square', 0, 0.07),
  /** Heavier arms sound lower. */
  swing: (heavy: number) => hiss(1500 - heavy * 900, 350, 0.22, 0, 0.1 + heavy * 0.08, 'bandpass'),
  bonk: (power: number) => {
    tone(330 - power * 70, 70, 0.16 + power * 0.06, 'square', 0, 0.05 + power * 0.015);
    hiss(2200, 200, 0.12 + power * 0.05, 0, 0.18 + power * 0.08);
    if (power > 1.4) boom(0.02, 0.4);
  },
  dash: () => { hiss(500, 3200, 0.2, 0, 0.2, 'bandpass'); tone(190, 420, 0.13, 'triangle', 0, 0.07); },
  dodge: () => { tone(900, 1500, 0.1, 'sine', 0, 0.08); tone(1350, 2100, 0.12, 'sine', 0.06, 0.06); },
  /** One of three death screams, never the same one twice in a row. */
  lost: () => { scream = (scream + 1 + Math.floor(Math.random() * 2)) % SCREAMS.length; play(SCREAMS[scream], 0.28); },
  fizzle: () => { hiss(3000, 500, 0.25, 0, 0.12, 'highpass'); tone(260, 120, 0.2, 'triangle', 0, 0.06); },
  block: () => { tone(1300, 900, 0.25, 'triangle', 0, 0.1); tone(1950, 1500, 0.3, 'sine', 0.02, 0.07); },
  slip: () => tone(900, 180, 0.35, 'sine'),
  peel: () => tone(300, 620, 0.1, 'sine'),
  impact: () => boom(0, 0.9),
  /** A creak of bark and a rush of air. */
  vine: () => { hiss(300, 1800, 0.4, 0, 0.2, 'bandpass'); tone(220, 440, 0.25, 'triangle', 0, 0.05); },
  /** A whistle that drops for as long as the coconut does. `near` runs from 0 to 1. */
  falling: (near: number) => { tone(1900, 420, 1.2, 'sine', 0, 0.075 * near); tone(1915, 428, 1.2, 'triangle', 0, 0.025 * near); },
  /** A hollow clonk. */
  crack: (near: number) => { tone(620, 380, 0.09, 'triangle', 0, 0.2 * near); tone(1240, 900, 0.05, 'square', 0, 0.03 * near); hiss(2600, 500, 0.12, 0.01, 0.2 * near, 'bandpass'); },
  burst: () => { hiss(1600, 200, 0.25, 0, 0.28); tone(160, 60, 0.2, 'sine', 0, 0.12); },
  /** A little pop, higher for each thing you are carrying. */
  pickup: (count: number) => { tone(480 + count * 70, 820 + count * 90, 0.09, 'triangle', 0, 0.11); tone(1300 + count * 90, 1300 + count * 90, 0.06, 'sine', 0.06, 0.05); },
  /** Hammering, and a bell. */
  craft: () => { for (let i = 0; i < 3; i++) { hiss(3200, 700, 0.06, i * 0.09, 0.22, 'bandpass'); tone(760, 520, 0.06, 'square', i * 0.09, 0.035); } [1047, 1568, 2093].forEach((f, i) => tone(f, f, 0.4, 'sine', 0.28 + i * 0.06, 0.07)); },
  jetpack: () => play('launch', 0.42),
  /** The whole way down, louder up close. */
  dive: (near: number) => play('dive', 0.42 * near),
  stomp: () => { boom(0, 0.7); hiss(1200, 200, 0.35, 0.02, 0.2); },
  crash: () => { boom(0, 1); boom(0.09, 0.6); hiss(3000, 300, 0.5, 0.03, 0.35); },
  dust: (near: number) => play('dust', 0.75 * near),
  /** Three gulps through a straw, the last bubbly bit, and a warm chord as everything heals. */
  smoothie: (near: number) => {
    for (let i = 0; i < 3; i++) { tone(170 + i * 45, 430 + i * 70, 0.13, 'sine', i * 0.19, 0.45 * near); hiss(700, 2600, 0.12, i * 0.19, 0.22 * near, 'bandpass'); }
    for (let i = 0; i < 6; i++) tone(300 + (i % 3) * 130, 620 + (i % 2) * 180, 0.045, 'sine', 0.58 + i * 0.055, 0.22 * near);
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 1.1 - i * 0.1, 'sine', 0.82 + i * 0.07, 0.17 * near));
  },
  jelly: (near: number) => play('jelly', 0.24 * near),
  /** A gulp, a bass drop, and a smug little cowbell. */
  pill: (near: number) => {
    tone(240, 520, 0.09, 'sine', 0, 0.25 * near);
    tone(150, 38, 1.3, 'sine', 0.16, 0.4 * near);
    [0, 0.2, 0.3, 0.5, 0.6, 0.8].forEach((at, i) => { const f = [560, 560, 660, 560, 500, 420][i]; tone(f, f, 0.16, 'square', 0.3 + at, 0.05 * near); tone(f * 1.48, f * 1.48, 0.12, 'square', 0.3 + at, 0.035 * near); });
  },
  /** All confidence leaves the body. */
  mogged: () => { tone(520, 300, 0.22, 'triangle', 0, 0.1); tone(330, 130, 0.5, 'triangle', 0.2, 0.1); },
  /** A hit on jelly. */
  boing: () => { for (let i = 0; i < 4; i++) tone(i % 2 ? 420 : 210, i % 2 ? 210 : 420, 0.1, 'sine', i * 0.09, 0.14 - i * 0.025); },
  knock: (near: number) => { tone(420, 250, 0.08, 'triangle', 0, 0.14 * near); hiss(900, 250, 0.08, 0, 0.12 * near); },
  rumble: () => { hiss(220, 60, 1.4, 0, 0.45); tone(60, 40, 1.2, 'sine', 0, 0.1); },
  burger: (near: number) => play('burger', 0.5 * near),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'triangle', i * 0.13)),
}, LEVELS.sfx);

/** Plays a recording. `muffle` is roughly the highest pitch that gets through, in Hz. */
function play(name: Recording, volume: number, speed = 1, muffle = 0, delay = 0) {
  const take = recording(name);
  if (!take || !sound.on || volume <= 0) return;
  const { ctx, effects } = getMixer();
  const source = ctx.createBufferSource();
  source.buffer = take;
  source.playbackRate.value = speed;
  const gain = ctx.createGain();
  gain.gain.value = volume * level;
  if (muffle) {
    const cover = ctx.createBiquadFilter();
    cover.type = 'lowpass';
    cover.frequency.value = muffle;
    source.connect(cover).connect(gain);
  } else source.connect(gain);
  gain.connect(effects);
  source.start(ctx.currentTime + 0.01 + delay);
}

/** Rubber pulled tight: it sticks and slips, faster and higher the further it goes, and then twangs. */
function creak(seconds: number, volume: number) {
  if (!sound.on) return;
  const { ctx, effects } = getMixer();
  const start = ctx.currentTime + 0.01;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0, start);
  master.gain.linearRampToValueAtTime(volume * level, start + 0.06);
  master.gain.setValueAtTime(volume * level, start + seconds * 0.9);
  master.gain.linearRampToValueAtTime(0, start + seconds);
  master.connect(effects);
  const slips = ctx.createOscillator();
  slips.type = 'sawtooth';
  slips.frequency.setValueAtTime(38, start);
  const steps = 14;
  for (let i = 1; i <= steps; i++) slips.frequency.linearRampToValueAtTime((38 + 150 * (i / steps) ** 1.6) * (0.88 + Math.random() * 0.24), start + (i / steps) * seconds); // never quite even
  for (const [from, to, q, loud] of [[420, 1150, 9, 1], [980, 2500, 11, 0.6], [2100, 4200, 8, 0.25]]) {
    const skin = ctx.createBiquadFilter();
    skin.type = 'bandpass';
    skin.Q.value = q;
    skin.frequency.setValueAtTime(from, start);
    skin.frequency.exponentialRampToValueAtTime(to, start + seconds);
    const level = ctx.createGain();
    level.gain.value = loud;
    slips.connect(skin).connect(level).connect(master);
  }
  slips.start(start);
  slips.stop(start + seconds);
}

/** The shopkeeper: something low and wrong in the dark, and then a very small voice. */
export const hello = at(LEVELS.hello, () => {
  for (const f of [55, 58.3, 82.4]) tone(f, f * 0.94, 1.7, 'sawtooth', 0, 0.05);
  hiss(300, 90, 1.5, 0, 0.16);
  tone(1245, 1240, 1.1, 'sine', 0.05, 0.03);
  tone(1760, 1752, 0.9, 'sine', 0.12, 0.018);
  play('gnome', 0.6, 1, 0, 0.26);
});

/** What the star sounds like for each monkey. */
export const signature = even<Record<Species, (near: number) => void>>({
  /** A big grunt on the way up. The landing makes its own noise. */
  gorilla: (near) => { tone(90, 210, 0.3, 'sawtooth', 0, 0.12 * near); tone(140, 420, 0.3, 'triangle', 0, 0.14 * near); hiss(400, 2200, 0.3, 0, 0.2 * near, 'bandpass'); },
  /** A vine cracks like a whip, then reels in. */
  orangutan: (near) => { hiss(900, 6500, 0.14, 0, 0.3 * near, 'bandpass'); hiss(5000, 1200, 0.08, 0.13, 0.35 * near); creak(0.35, 1.6 * near); tone(420, 150, 0.35, 'triangle', 0.15, 0.12 * near); },
  /** A puff of smoke, and a few notes that sink away into nothing. */
  chimp: (near) => { hiss(2400, 300, 0.5, 0, 0.3 * near, 'bandpass'); [988, 740, 587, 392].forEach((f, i) => tone(f, f * 0.94, 0.3, 'sine', 0.05 + i * 0.08, (0.12 - i * 0.022) * near)); },
  /** Something rubbery being pulled much too far. */
  gibbon: (near) => { creak(0.75, 2 * near); tone(190, 520, 0.75, 'triangle', 0, 0.07 * near); tone(560, 300, 0.16, 'triangle', 0.74, 0.12 * near); tone(300, 430, 0.12, 'triangle', 0.86, 0.06 * near); },
  /** A burner being lit. */
  capuchin: (near) => { hiss(300, 2600, 0.8, 0, 0.35 * near, 'bandpass'); tone(110, 330, 0.5, 'sawtooth', 0, 0.06 * near); for (let i = 0; i < 6; i++) hiss(4500, 1500, 0.04, 0.15 + i * 0.09, 0.16 * near); },
}, LEVELS.signature);

/** What each spell sounds like. `near` runs from 0 to 1; `size` is how big the caster is, with 1 for a chimp. */
export const cry = even<Record<Exclude<SpellName, 'special'>, (near: number, size: number) => void>>({
  /** Big monkeys shout lower. */
  comet: (near, size) => {
    play('fireball', 0.45 * near, 1 / size, 3400);
    hiss(700, 3500, 0.35, 0.55, 0.1 * near, 'bandpass');
  },
  zap: (near, size) => {
    play('zap', 0.5 * near, 1 / size);
    for (let i = 0; i < 11; i++) tone(2300 - i * 60 + (i % 3) * 420, 240, 0.05, 'sawtooth', 0.1 + i * 0.07, 0.035 * near); // crackle all the way through
    hiss(6500, 2500, 0.8, 0.08, 0.09 * near, 'highpass');
  },
  heal: (near) => {
    const voice = recording('heal');
    if (!voice || !sound.on || near <= 0) return;
    const { ctx, effects } = getMixer();
    angels(ctx, effects, voice, ctx.currentTime + 0.01, 0.6 * near * level);
  },
  /** Shield's up: a quick swell, then a glassy chime that hangs in the air. */
  shield: (near) => {
    tone(260, 1040, 0.24, 'triangle', 0, 0.1 * near);
    hiss(500, 6500, 0.3, 0, 0.16 * near, 'bandpass');
    tone(95, 60, 0.4, 'sine', 0.2, 0.22 * near);
    [880, 1318.5, 1760, 2637].forEach((f, i) => { for (const off of [1, 1.004]) tone(f * off, f * off, 0.95 - i * 0.12, 'sine', 0.2 + i * 0.045, (0.1 - i * 0.02) * near); });
    hiss(7500, 3800, 0.6, 0.22, 0.06 * near, 'highpass');
  },
  wall: (near) => play('wall', 0.65 * near),
  /** The jetpack's dive, held back so that it ends as the rock lands. */
  meteor: (near) => play('dive', 0.42 * near, 1, 0, Math.max(0, METEOR.ticks / 60 - (recording('dive')?.duration ?? 0))),
}, LEVELS.cry);
