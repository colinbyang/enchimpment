// The recorded sounds in src/voices. They are trimmed and equally loud; everything else that is done to them happens here or in sound.ts.

export const RECORDINGS = ['fireball', 'zap', 'heal', 'wall', 'gnome', 'burger', 'launch', 'dive', 'dust', 'jelly', 'death1', 'death2', 'death3', 'death4'] as const;
export type Recording = (typeof RECORDINGS)[number];

/** How much higher a recording sounds, and how long it takes compared with the original. */
export const TUNE: Partial<Record<Recording, { pitch: number; length: number }>> = {
  zap: { pitch: 1.45, length: 1 },
  gnome: { pitch: 2.3, length: 0.75 }, // a little boy
};

const ready = new Map<Recording, AudioBuffer>();
export const recording = (name: Recording) => ready.get(name);

/** Fetches them all, once, when the page opens. */
export async function loadRecordings() {
  await Promise.all(RECORDINGS.map(async (name) => {
    try {
      const file = await fetch(new URL(`../voices/${name}.wav`, import.meta.url));
      const sound = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
      const tune = TUNE[name];
      if (!tune) { ready.set(name, sound); return; }
      const samples = retune(sound.getChannelData(0), tune.pitch, tune.length);
      const changed = new AudioBuffer({ length: samples.length, sampleRate: 44100 });
      changed.copyToChannel(samples, 0);
      ready.set(name, changed);
    } catch { console.warn(`Could not load the sound "${name}"`); }
  }));
}

/**
 * Changes pitch and length separately. First it makes the sound longer without changing the pitch, by laying short
 * overlapping pieces further apart, each nudged to where it fits the previous one best. Then it plays that faster.
 */
export function retune(sound: Float32Array, pitch: number, length: number): Float32Array<ArrayBuffer> {
  const [piece, hop, nudge] = [1764, 882, 500]; // samples: 40 ms pieces, overlapping by half
  const stretch = pitch * length;
  const long = new Float32Array(Math.ceil(sound.length * stretch) + piece);
  let from = 0;
  for (let to = 0; to < sound.length * stretch; to += hop) {
    let best = Math.round(to / stretch);
    if (to) {
      const goal = best;
      let most = -Infinity;
      for (let at = Math.max(0, goal - nudge); at <= goal + nudge; at += 2) { // how well does it line up with what would have come next?
        let match = 0;
        let power = 1e-6;
        for (let i = 0; i < hop; i += 4) { const x = sound[at + i] ?? 0; match += x * (sound[from + hop + i] ?? 0); power += x * x; }
        if (match / Math.sqrt(power) > most) { most = match / Math.sqrt(power); best = at; }
      }
    }
    for (let i = 0; i < piece; i++) {
      const fade = to === 0 && i < hop ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / piece);
      if (to + i < long.length) long[to + i] += (sound[best + i] ?? 0) * fade;
    }
    from = best;
  }
  return Float32Array.from({ length: Math.round(sound.length * length) }, (_, i) => {
    const at = i * pitch;
    const k = Math.floor(at);
    return (long[k] ?? 0) * (1 - at + k) + (long[k + 1] ?? 0) * (at - k);
  });
}
