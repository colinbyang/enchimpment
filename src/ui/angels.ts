// The heal spell: a recorded "ahhh" in a cathedral, with a choir of angels behind it.

const NOTE = 311; // Hz: the note that is sung in heal.wav. The choir has to match it.

function ramp(param: AudioParam, start: number, points: [number, number][]) {
  param.setValueAtTime(points[0][1], start);
  for (const [at, value] of points) param.linearRampToValueAtTime(value, start + at);
}

/** The echo of a huge hall is just noise that dies away. */
let hall: AudioBuffer | null = null;
function makeHall(ctx: BaseAudioContext) {
  const long = 2.6 * ctx.sampleRate;
  const buffer = ctx.createBuffer(2, long, ctx.sampleRate);
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side);
    let soft = 0;
    for (let i = 0; i < long; i++) { soft += (Math.random() * 2 - 1 - soft) * 0.45; data[i] = soft * (1 - i / long) ** 3; }
  }
  return buffer;
}

export function angels(ctx: BaseAudioContext, out: AudioNode, voice: AudioBuffer, start: number, volume: number) {
  const dry = ctx.createGain();
  dry.gain.value = volume;
  dry.connect(out);
  const echo = ctx.createConvolver();
  echo.buffer = hall ??= makeHall(ctx);
  const wet = ctx.createGain();
  wet.gain.value = 0.9;
  dry.connect(echo).connect(wet).connect(out);

  // You, and three quieter copies of you on the other notes of the chord.
  [[1, 0.5, 0], [0.75, 0.13, 0.05], [1.26, 0.12, 0.08], [1.5, 0.09, 0.11]].forEach(([speed, loud, late]) => {
    const singer = ctx.createBufferSource();
    singer.buffer = voice;
    singer.playbackRate.value = speed;
    const level = ctx.createGain();
    level.gain.value = loud;
    singer.connect(level).connect(dry);
    singer.start(start + late);
  });

  // The angels: soft buzzes shaped into an "ahhh" by three filters. They swell up behind the voice and outlast it.
  const long = 2.3;
  const swell = ctx.createGain();
  ramp(swell.gain, start, [[0, 0], [0.5, 0.55], [1.4, 0.7], [long, 0]]);
  swell.connect(dry);
  const mouth = [[820, 1, 6], [1180, 0.75, 8], [2850, 0.4, 10]].map(([hz, loud, q]) => {
    const ring = ctx.createBiquadFilter();
    ring.type = 'bandpass';
    ring.frequency.value = hz;
    ring.Q.value = q;
    const level = ctx.createGain();
    level.gain.value = loud;
    ring.connect(level).connect(swell);
    return ring;
  });
  [1, 1.26, 1.5, 2, 3].forEach((step, i) => [-9, 9].forEach((detune, k) => {
    const singer = ctx.createOscillator();
    singer.type = 'sawtooth';
    singer.frequency.value = NOTE * step;
    singer.detune.value = detune;
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 5 + k * 0.4 + i * 0.2;
    const depth = ctx.createGain();
    depth.gain.value = NOTE * step * 0.006;
    wobble.connect(depth).connect(singer.frequency);
    const level = ctx.createGain();
    level.gain.value = 0.08 / (1 + i * 0.2);
    singer.connect(level);
    for (const ring of mouth) level.connect(ring);
    for (const o of [singer, wobble]) { o.start(start); o.stop(start + long); }
  }));
  // A few high bells on top.
  [4, 5.04, 6, 8].forEach((step, i) => {
    const bell = ctx.createOscillator();
    bell.frequency.value = NOTE * step;
    const level = ctx.createGain();
    const at = start + 0.35 + i * 0.13;
    level.gain.setValueAtTime(0, start);
    level.gain.setValueAtTime(0.03, at);
    level.gain.exponentialRampToValueAtTime(0.0005, at + 0.9);
    bell.connect(level).connect(dry);
    bell.start(at);
    bell.stop(at + 0.9);
  });
}
