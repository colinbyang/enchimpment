import { getMixer, makeNoise } from './sound.ts';

// A small music player for a wizard's jungle: bells, chimes, harp and a far-off choir over hand drums and big toms.
// Songs are written as text, one string per bar.
//   Tunes have 8 notes per bar: "A4" plays a note, "D4+F4" a chord, "-" holds it, "." is a rest.
//   Drums have 16 hits per bar: "X" loud, "x" normal, "o" soft, "." nothing.

type Voice = 'celesta' | 'bell' | 'harp' | 'choir' | 'flute' | 'strings' | 'drone';
type Drum = 'taiko' | 'tom' | 'conga' | 'bongo' | 'shaker' | 'chimes' | 'gong';
interface Part {
  voice: Voice;
  volume: number;
  bars: string[];
  /** Which times through the tune this part plays, so songs build up and change. */
  rounds?: number[];
}
/** Drum bars repeat in a cycle, so four bars can be three of groove and one fill. */
interface Beat { drum: Drum; bars: string[]; rounds?: number[] }
export interface Song { bpm: number; length: number; rounds: number; parts: Part[]; drums: Beat[] }

const REST = '. . . . . . . .';
const NONE = '................';
/** One chord for a whole bar. */
const long = (chord: string) => `${chord} - - - - - - -`;
/** A low string pulse, like something running after you. */
const chase = (n: string) => `${n} . ${n} ${n} ${n} . ${n} ${n}`;

export const SONGS = {
  // The forest at dusk: slow, wide and a little sad.
  title: {
    bpm: 92, length: 8, rounds: 3,
    parts: [
      { voice: 'harp', volume: 0.5, bars: ['A3 E4 A4 C5 E5 C5 A4 E4', 'F3 C4 F4 A4 C5 A4 F4 C4', 'C4 G4 C5 E5 G5 E5 C5 G4', 'G3 D4 G4 B4 D5 B4 G4 D4', 'A3 E4 A4 C5 E5 C5 A4 E4', 'D4 A4 D5 F5 A5 F5 D5 A4', 'F3 C4 F4 A4 C5 A4 F4 C4', 'E4 G#4 B4 E5 G#5 E5 B4 G#4'] },
      { voice: 'choir', volume: 0.5, bars: [long('A3+C4+E4'), long('A3+C4+F4'), long('G3+C4+E4'), long('G3+B3+D4'), long('A3+C4+E4'), long('A3+D4+F4'), long('A3+C4+F4'), long('G#3+B3+E4')] },
      { voice: 'drone', volume: 0.8, bars: ['A1', 'F1', 'C2', 'G1', 'A1', 'D2', 'F1', 'E1'].map(long) },
      { voice: 'celesta', volume: 0.6, rounds: [0, 2], bars: ['E5 - - - A5 - B5 -', 'C6 - - B5 A5 - - -', 'G5 - - - E5 - G5 -', 'D5 - - - - - . .', 'E5 - - - A5 - C6 -', 'D6 - - C6 A5 - F5 -', 'A5 - - G5 F5 - A5 -', 'G#5 - - - B5 - - -'] },
      { voice: 'flute', volume: 0.5, rounds: [1, 2], bars: ['A5 - - - - - E5 -', 'F5 - - - - - . .', 'G5 - - - - - E5 -', 'D5 - - - B4 - D5 -', 'C5 - - - E5 - A5 -', 'A5 - - - F5 - D5 -', 'C5 - - - - - F5 -', 'E5 - - - - - . .'] },
      { voice: 'bell', volume: 0.5, bars: ['A4 . . . . . . .', REST, REST, 'D5 . . . . . . .', 'A4 . . . . . . .', REST, REST, 'E4 . . . . . . .'] },
    ],
    drums: [
      { drum: 'taiko', bars: ['X.........x.....', 'X.....x...x.....'] },
      { drum: 'conga', bars: ['x..o..x.o..x..o.', 'x..o..x.o.x.xxo.'] },
      { drum: 'bongo', bars: ['..x.o.x...x.o.x.', '..x.o.x...x.xoXx'] },
      { drum: 'tom', bars: [NONE, '............x.x.', NONE, '........x..x..X.'], rounds: [1, 2] },
      { drum: 'shaker', bars: ['o...x...o...x...'] },
      { drum: 'chimes', bars: ['x...............', NONE, NONE, NONE, NONE, NONE, NONE, '........x.......'] },
    ],
  },
  // Practising by yourself: mostly harp and bells, with room to think.
  draw: {
    bpm: 82, length: 8, rounds: 2,
    parts: [
      { voice: 'harp', volume: 0.55, bars: ['D4 . A4 . D5 . E5 .', 'F5 . E5 . D5 . A4 .', 'C4 . G4 . C5 . D5 .', 'E5 . D5 . C5 . G4 .', 'A#3 . F4 . A#4 . D5 .', 'F5 . D5 . A#4 . F4 .', 'A3 . E4 . A4 . C5 .', 'E5 . C5 . A4 . E4 .'] },
      { voice: 'choir', volume: 0.42, bars: [long('A3+D4+F4'), long('A3+D4+F4'), long('G3+C4+E4'), long('G3+C4+E4'), long('A#3+D4+F4'), long('A#3+D4+F4'), long('A3+C4+E4'), long('A3+C4+E4')] },
      { voice: 'drone', volume: 0.7, bars: ['D2', 'D2', 'C2', 'C2', 'A#1', 'A#1', 'A1', 'A1'].map(long) },
      { voice: 'celesta', volume: 0.5, rounds: [1], bars: ['. . . . A5 - - -', 'D6 - - - . . . .', '. . . . G5 - - -', 'C6 - - - . . . .', '. . . . F5 - - -', 'A#5 - - - D6 - - -', 'C6 - - - A5 - - -', 'E5 - - - . . . .'] },
      { voice: 'bell', volume: 0.45, bars: ['D4 . . . . . . .', REST, REST, REST, 'F4 . . . . . . .', REST, REST, REST] },
    ],
    drums: [
      { drum: 'conga', bars: ['x..o..x...o.x...', 'x..o..x.o.x...o.'] },
      { drum: 'bongo', bars: ['....o...x.....o.', '....o...x...oxo.'] },
      { drum: 'shaker', bars: ['o...x...o...x...'] },
      { drum: 'chimes', bars: [NONE, NONE, NONE, '........x.......', NONE, NONE, NONE, '....x...........'] },
    ],
  },
  // The duel: running through old ruins. Drums and strings drive, bells and choir cast the spell.
  match: {
    bpm: 142, length: 8, rounds: 4,
    parts: [
      { voice: 'harp', volume: 0.48, bars: ['D4 A4 D5 F5 E5 D5 A4 F4', 'D4 A4 D5 F5 E5 D5 A4 F4', 'D4 F4 A#4 D5 F5 D5 A#4 F4', 'E4 G4 C5 E5 G5 E5 C5 G4', 'D4 A4 D5 F5 E5 D5 A4 F4', 'D4 G4 A#4 D5 G5 D5 A#4 G4', 'D4 F4 A#4 D5 F5 D5 A#4 F4', 'C#4 E4 A4 C#5 E5 C#5 A4 G4'] },
      { voice: 'strings', volume: 0.8, bars: ['D2', 'D2', 'A#1', 'C2', 'D2', 'G2', 'A#1', 'A1'].map(chase) },
      { voice: 'choir', volume: 0.55, rounds: [1, 2, 3], bars: [long('A3+D4+F4'), long('A3+D4+F4'), long('A#3+D4+F4'), long('G3+C4+E4'), long('A3+D4+F4'), long('A#3+D4+G4'), long('A#3+D4+F4'), long('A3+C#4+E4')] },
      { voice: 'celesta', volume: 0.62, rounds: [1, 3], bars: ['A5 - - F5 E5 - D5 -', 'E5 - F5 - A5 - - -', 'A#5 - - A5 F5 - D5 -', 'E5 - G5 - C6 - - -', 'D6 - - C6 A5 - F5 -', 'G5 - A5 - A#5 - D6 -', 'C6 - A#5 - A5 - F5 -', 'E5 - - - C#5 - E5 -'] },
      { voice: 'flute', volume: 0.55, rounds: [2, 3], bars: ['D5 - - - - - A4 -', 'F5 - - - E5 - D5 -', 'D5 - - - - - F5 -', 'G5 - - - E5 - - -', 'F5 - - - - - D5 -', 'A#5 - - - A5 - G5 -', 'F5 - - - D5 - - -', 'E5 - - - - - . .'] },
      { voice: 'bell', volume: 0.55, bars: ['D4 . . . . . . .', REST, REST, 'G4 . . . . . . .', 'D4 . . . . . . .', REST, REST, 'A4 . . . E4 . . .'] },
    ],
    drums: [
      { drum: 'taiko', bars: ['X.....x.X.......', 'X.....x.X...x...', 'X.....x.X.......', 'X.....x.X.x.X.X.'] },
      { drum: 'tom', bars: ['..x.X..x....X.x.', '..x.X..x..x.X.x.', '..x.X..x....X.x.', '..x.X.x.XxX.XxXx'] },
      { drum: 'conga', bars: ['X.oxx.oxX.oxx.ox', 'X.oxx.oxX.oxxoXx'] },
      { drum: 'bongo', bars: ['..X.x.X...X.x.Xo', '..X.x.X...X.xxXx', '..X.x.X...X.x.Xo', 'X.xXx.xXX.xXXxXx'] },
      { drum: 'shaker', bars: ['x.o.x.o.x.o.x.o.'] },
      { drum: 'chimes', bars: [NONE, NONE, NONE, '........x.......', NONE, NONE, NONE, '........x.......'] },
      { drum: 'gong', bars: ['x...............', NONE, NONE, NONE, NONE, NONE, NONE, NONE], rounds: [1, 3] },
    ],
  },
  // The forest burns: the same tune's home note, but faster and with the half step above it that sounds like danger.
  danger: {
    bpm: 164, length: 8, rounds: 2,
    parts: [
      { voice: 'harp', volume: 0.5, bars: ['D5 A4 D5 F5 D5 A4 D5 F5', 'D#5 A#4 D#5 G5 D#5 A#4 D#5 G5', 'D5 A4 D5 F5 D5 A4 D5 F5', 'C#5 A4 C#5 E5 G5 E5 C#5 A4', 'D5 A4 D5 F5 D5 A4 D5 F5', 'D#5 A#4 D#5 G5 D#5 A#4 D#5 G5', 'A#4 F4 A#4 D5 F5 D5 A#4 F4', 'C#5 A4 C#5 E5 G5 E5 C#5 A4'] },
      { voice: 'strings', volume: 0.9, bars: ['D2', 'D#2', 'D2', 'C#2', 'D2', 'D#2', 'A#1', 'A1'].map(chase) },
      { voice: 'choir', volume: 0.65, bars: [long('A3+D4+F4'), long('A#3+D#4+G4'), long('A3+D4+F4'), long('A3+C#4+G4'), long('A3+D4+F4'), long('A#3+D#4+G4'), long('A#3+D4+F4'), long('A3+C#4+E4')] },
      { voice: 'celesta', volume: 0.6, rounds: [1], bars: ['D6 - A5 - F5 - A5 -', 'A#5 - G5 - D#5 - G5 -', 'F5 - A5 - D6 - - -', 'C#6 - - - A5 - - -', 'D6 - A5 - F5 - A5 -', 'A#5 - G5 - A#5 - D#6 -', 'D6 - - - A#5 - F5 -', 'E5 - G5 - C#6 - - -'] },
      { voice: 'bell', volume: 0.6, bars: ['D4 . . . . . . .', 'D#4 . . . . . . .', 'D4 . . . . . . .', 'A4 . . . . . . .', 'D4 . . . . . . .', 'D#4 . . . . . . .', 'A#3 . . . . . . .', 'A4 . . . A4 . . .'] },
    ],
    drums: [
      { drum: 'taiko', bars: ['X...x...X...x...', 'X...x...X...x...', 'X...x...X...x...', 'X...x...X.X.X.X.'] },
      { drum: 'tom', bars: ['..x...xx..x...xx', '..x...xx..x...xx', '..x...xx..x...xx', '..x...xxXxXxXxXx'] },
      { drum: 'conga', bars: ['XoxoXoxxXoxoXoxx'] },
      { drum: 'bongo', bars: ['..x.X.x...x.X.xx', '..x.X.x...x.X.xx', '..x.X.x...x.X.xx', 'XxXxXxXxXXxXXxXX'] },
      { drum: 'shaker', bars: ['x.x.x.x.x.x.x.x.'] },
      { drum: 'gong', bars: ['x...............', NONE, NONE, NONE] },
      { drum: 'chimes', bars: [NONE, NONE, NONE, NONE, NONE, NONE, NONE, '........x.......'] },
    ],
  },
} satisfies Record<string, Song>;
export type SongName = keyof typeof SONGS;

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function pitch(note: string): number {
  const step = NOTES.indexOf(note.slice(0, -1));
  if (step < 0) throw new Error(`Bad note ${note}`);
  return 440 * 2 ** ((step + (Number(note.at(-1)) + 1) * 12 - 69) / 12);
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseFor(ctx: BaseAudioContext): AudioBuffer {
  if (!noises.has(ctx)) noises.set(ctx, makeNoise(ctx));
  return noises.get(ctx)!;
}

/** One sine or other wave that starts at full level and dies away. The pitch can slide as it does. */
function ping(ctx: BaseAudioContext, out: AudioNode, at: number, from: number, to: number, level: number, seconds: number, slide = seconds, type: OscillatorType = 'sine') {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + slide);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(level, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0005, at + seconds);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + seconds);
}
/** A burst of filtered noise. */
function puff(ctx: BaseAudioContext, out: AudioNode, at: number, type: BiquadFilterType, frequency: number, level: number, seconds: number, attack = 0.001) {
  const source = ctx.createBufferSource();
  source.buffer = noiseFor(ctx);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(level, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0005, at + seconds);
  source.connect(filter).connect(g).connect(out);
  source.start(at, Math.random() * 0.8);
  source.stop(at + seconds);
}

/** A held note: swells in, stays, and fades after it ends. Returns where to connect the sound. */
function swell(ctx: BaseAudioContext, out: AudioNode, at: number, seconds: number, level: number, attack: number, fade: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(level, at + attack);
  g.gain.setValueAtTime(level, at + Math.max(attack, seconds));
  g.gain.linearRampToValueAtTime(0, at + Math.max(attack, seconds) + fade);
  g.connect(out);
  return g;
}
function wave(ctx: BaseAudioContext, type: OscillatorType, frequency: number, at: number, seconds: number, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = frequency;
  o.detune.value = detune;
  o.start(at);
  o.stop(at + seconds);
  return o;
}
function filter(ctx: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 0.7) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = q;
  return f;
}

/** Evens the voices out. Bells and plucked notes die away at once, so they need a head start over held ones. */
const MIX: Record<Voice, number> = { celesta: 1.7, bell: 1.7, harp: 1.45, choir: 0.5, flute: 0.75, strings: 0.72, drone: 0.4 };

/** How loud the music is under the sound effects. Lower this if it still gets in the way. */
const LOUDNESS = 0.5;

function playNote(ctx: BaseAudioContext, out: AudioNode, voice: Voice, frequency: number, at: number, seconds: number, volume: number) {
  const v = volume * 0.16 * MIX[voice];
  switch (voice) {
    case 'celesta': // small steel bars, the sound of a music box
      ping(ctx, out, at, frequency, frequency, v, 1.3);
      ping(ctx, out, at, frequency * 2.005, frequency * 2.005, v * 0.22, 0.8);
      ping(ctx, out, at, frequency * 4, frequency * 4, v * 0.2, 0.35);
      return;
    case 'bell': // a big hanging bell: its overtones do not line up, which is what makes it a bell
      for (const [ratio, level, ring] of [[0.5, 0.45, 4], [1, 0.7, 3.2], [1.19, 0.4, 2.6], [1.5, 0.25, 2], [2, 0.45, 1.8], [2.74, 0.22, 1.1], [4.07, 0.12, 0.5]]) {
        ping(ctx, out, at, frequency * ratio, frequency * ratio, v * level, ring);
      }
      return;
    case 'harp':
      ping(ctx, out, at, frequency, frequency, v * 0.8, 0.95, 0.95, 'triangle');
      ping(ctx, out, at, frequency * 2, frequency * 2, v * 0.25, 0.4);
      ping(ctx, out, at, frequency * 3, frequency * 3, v * 0.1, 0.15);
      return;
    case 'choir': { // "aah": three slightly mistuned singers, through the shape of an open mouth
      const g = swell(ctx, out, at, seconds, v * 0.75, Math.min(0.4, seconds * 0.3), 0.7);
      const singers = ctx.createGain();
      for (const [hertz, level, q] of [[650, 1, 1.2], [1080, 0.5, 4], [2650, 0.12, 5]]) {
        const f = filter(ctx, 'bandpass', hertz, q);
        const l = ctx.createGain();
        l.gain.value = level;
        singers.connect(f).connect(l).connect(g);
      }
      for (const cents of [-9, 0, 8]) wave(ctx, 'sawtooth', frequency, at, seconds + 1.2, cents).connect(singers);
      return;
    }
    case 'strings': { // low bows, short and rough
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * 1.5, at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, at + 0.24);
      const f = filter(ctx, 'lowpass', 750);
      f.connect(g).connect(out);
      for (const cents of [-6, 6]) wave(ctx, 'sawtooth', frequency * 2, at, 0.25, cents).connect(f);
      ping(ctx, out, at, frequency, frequency, v * 1.1, 0.26);
      return;
    }
    case 'drone': {
      const g = swell(ctx, out, at, seconds, v * 1.3, 0.12, 0.5);
      wave(ctx, 'sine', frequency, at, seconds + 0.7).connect(g);
      const over = ctx.createGain();
      over.gain.value = 0.3;
      wave(ctx, 'triangle', frequency * 2, at, seconds + 0.7, 4).connect(over).connect(g);
      return;
    }
    case 'flute': { // wooden and breathy, with a slow wobble on long notes
      const g = swell(ctx, out, at, seconds * 0.9, v, 0.07, 0.15);
      const o = wave(ctx, 'triangle', frequency, at, seconds + 0.25);
      o.frequency.setValueAtTime(frequency * 0.97, at);
      o.frequency.exponentialRampToValueAtTime(frequency, at + 0.08);
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, at);
      depth.gain.linearRampToValueAtTime(frequency * 0.008, at + 0.5);
      wave(ctx, 'sine', 4.6, at, seconds + 0.25).connect(depth).connect(o.frequency);
      o.connect(g);
      puff(ctx, out, at, 'bandpass', frequency * 2, v * 0.6, 0.14, 0.02);
    }
  }
}

const LOUD: Record<string, number> = { X: 1, x: 0.62, o: 0.27 };
/** Where each drum sits between the left (-1) and right (1) speaker. */
const SEAT: Partial<Record<Drum, number>> = { bongo: -0.35, conga: 0.3, tom: -0.15, shaker: 0.5 };

/** A drum skin: the note drops as the skin settles, with a second ring above it and the slap of a hand. */
function skin(ctx: BaseAudioContext, out: AudioNode, at: number, note: number, ring: number, level: number, hand: number) {
  ping(ctx, out, at, note * 1.35, note, level, ring, 0.03);
  ping(ctx, out, at, note * 2.15, note * 1.6, level * 0.4, ring * 0.35, 0.02);
  puff(ctx, out, at, 'bandpass', 2400, level * hand, 0.03);
}

function playDrum(ctx: BaseAudioContext, speaker: AudioNode, drum: Drum, hit: string, at: number) {
  const out = ctx.createStereoPanner();
  out.pan.value = SEAT[drum] ?? 0;
  out.connect(speaker);
  const v = LOUD[hit] * (0.9 + Math.random() * 0.2); // no two hits by hand are the same
  switch (drum) {
    case 'taiko': // a drum as big as a barrel
      ping(ctx, out, at, 135, 58, v * 0.36, 0.6, 0.1);
      ping(ctx, out, at, 210, 120, v * 0.1, 0.2, 0.08);
      puff(ctx, out, at, 'lowpass', 600, v * 0.16, 0.06);
      break;
    case 'tom': skin(ctx, out, at, 118, 0.42, v * 0.38, 0.4); break;
    case 'conga': skin(ctx, out, at, hit === 'o' ? 235 : 190, 0.26, v * 0.38, 0.55); break;
    case 'bongo': skin(ctx, out, at, 360, 0.15, v * 0.42, 0.8); break;
    case 'shaker': puff(ctx, out, at, 'highpass', 6500, v * 0.11, 0.07, 0.015); break;
    case 'chimes': { // a hand brushed along hanging metal tubes, high to low, across the room
      const tubes = [4699, 4186, 3520, 3136, 2794, 2349, 2093, 1760, 1568, 1397];
      out.pan.setValueAtTime(-0.7, at);
      out.pan.linearRampToValueAtTime(0.7, at + 0.8);
      tubes.forEach((f, i) => ping(ctx, out, at + i * 0.06 + Math.random() * 0.025, f, f, v * 0.06, 1.6));
      break;
    }
    case 'gong': // mostly shimmer, blooming after the strike
      for (const [f, l] of [[73, 0.16], [110, 0.08], [164, 0.05], [233, 0.035], [311, 0.025]]) ping(ctx, out, at, f * 1.01, f, v * l, 3.2);
      puff(ctx, out, at, 'bandpass', 1900, v * 0.05, 2.4, 0.25);
  }
}

export const eighth = (song: Song) => 30 / song.bpm;

/** Schedules one eighth of a bar, counting `step` from the start of the song. Tunes and drums go to separate places. */
export function playStep(ctx: BaseAudioContext, tune: AudioNode, drums: AudioNode, song: Song, step: number, at: number) {
  const beat = step % 8;
  const bar = Math.floor(step / 8) % song.length;
  const round = Math.floor(step / 8 / song.length) % song.rounds;
  const length = eighth(song);
  for (const part of song.parts) {
    if (part.rounds && !part.rounds.includes(round)) continue;
    const notes = part.bars[bar].split(' ');
    const note = notes[beat];
    if (note === '.' || note === '-') continue;
    let held = 1;
    while (notes[beat + held] === '-') held++;
    for (const n of note.split('+')) playNote(ctx, tune, part.voice, pitch(n), at, held * length * 0.95, part.volume);
  }
  for (const { drum, bars, rounds } of song.drums) {
    if (rounds && !rounds.includes(round)) continue;
    const pattern = bars[bar % bars.length];
    const [on, off] = [pattern[beat * 2], pattern[beat * 2 + 1]];
    if (on !== '.') playDrum(ctx, drum === 'chimes' ? tune : drums, drum, on, at);
    if (off !== '.') playDrum(ctx, drums, drum, off, at + length / 2);
  }
}

/** A big stone hall, made from two and a half seconds of fading noise. Tunes get a lot of it, drums a little. */
export function makeHall(ctx: BaseAudioContext, out: AudioNode): { tune: AudioNode; drums: AudioNode } {
  const seconds = 2.5;
  const echo = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (const side of [0, 1]) {
    const data = echo.getChannelData(side);
    let soft = 0;
    for (let i = 0; i < data.length; i++) {
      soft += (Math.random() * 2 - 1 - soft) * 0.45; // walls soak up the highest notes
      data[i] = soft * (1 - i / data.length) ** 3.2;
    }
  }
  const hall = ctx.createConvolver();
  hall.buffer = echo;
  hall.connect(out);
  const seat = (wet: number) => {
    const dry = ctx.createGain();
    const send = ctx.createGain();
    send.gain.value = wet;
    dry.connect(out);
    dry.connect(send).connect(hall);
    return dry;
  };
  return { tune: seat(0.55), drums: seat(0.14) };
}

/** Plays one song at a time, fading between them. */
class Player {
  private wanted: SongName = 'title';
  private playing: SongName | null = null;
  private out: GainNode | null = null;
  private hall: { tune: AudioNode; drums: AudioNode } | null = null;
  private step = 0;
  private next = 0;
  private volume = 1;
  private unlocked = false;

  constructor() {
    const unlock = () => {
      this.unlocked = true;
      void getMixer().ctx.resume();
      this.apply();
    };
    addEventListener('pointerdown', unlock, { once: true });
    addEventListener('keydown', unlock, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.unlocked) return;
      const { ctx } = getMixer();
      void (document.hidden ? ctx.suspend() : ctx.resume());
    });
    // Look slightly ahead and hand notes to the audio system, which plays them exactly on time.
    setInterval(() => this.tick(), 60);
  }

  play(name: SongName) { this.wanted = name; this.apply(); }
  setVolume(volume: number) { this.volume = volume; this.apply(); }

  private apply() {
    if (!this.unlocked) return;
    const { ctx, music } = getMixer();
    music.gain.setTargetAtTime(this.volume * LOUDNESS, ctx.currentTime, 0.1);
    const name = this.volume > 0 ? this.wanted : null;
    if (name === this.playing) return;
    const old = this.out;
    if (old) {
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => old.disconnect(), 1500);
    }
    this.playing = name;
    this.out = null;
    if (!name) return;
    this.out = ctx.createGain();
    this.out.gain.value = 0.68; // leaves room for the loudest drum hits
    this.out.connect(music);
    this.hall = makeHall(ctx, this.out);
    this.step = 0;
    this.next = ctx.currentTime + (old ? 0.35 : 0.08);
  }

  private tick() {
    if (!this.playing || !this.hall) return;
    const { ctx } = getMixer();
    if (ctx.state !== 'running') return;
    const song: Song = SONGS[this.playing];
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05; // the page froze: skip ahead
    while (this.next < ctx.currentTime + 0.25) {
      playStep(ctx, this.hall.tune, this.hall.drums, song, this.step++, this.next);
      this.next += eighth(song);
    }
  }
}
export const music = new Player();
