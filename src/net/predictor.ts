import { step, type BrawlEvent, type BrawlState, type Input } from '../engine/brawl.ts';
import { holding, pack, unpack, type Packed, type Snapshot } from './protocol.ts';

// Hides the delay of the internet. Your own buttons work at once, because this browser runs the same rules as the room and guesses
// what the room will say. When the real answer comes in, it starts over from there and replays the buttons the room had not seen yet.

/** Things of your own that are shown as soon as you do them, and not again when the room confirms them. */
const OWN = new Set(['slap', 'dash', 'cast', 'swing', 'fling', 'leap', 'reveal', 'fizzle', 'craft', 'free', 'perfect']);
const FORGET = 90;       // ticks after which a guess that never came true is forgotten
const MOST_AHEAD = 60;   // never guess further ahead than a second

export class Predictor {
  old: BrawlState;
  state: BrawlState;
  /** How far each monkey is still drawn from where it really is. A correction shrinks this instead of jumping. */
  readonly drift: { x: number; z: number }[];
  private me: number;
  private seq = 0;
  private waiting: { seq: number; input: Input }[] = []; // sent, but not used by the room yet
  private unsent: Packed[] = [];
  private others: Input[];
  private guessed: { type: string; tick: number }[] = [];
  private ticks = 0;

  constructor(start: BrawlState, me: number) {
    this.old = this.state = start;
    this.me = me;
    this.drift = start.fighters.map(() => ({ x: 0, z: 0 }));
    this.others = start.fighters.map(() => ({ x: 0, z: 0, hit: false, swing: false, dash: false, spell: null, aim: 0, far: 0, buy: null }));
  }

  /** One tick of your own. Answers what to show right away. */
  tick(input: Input): BrawlEvent[] {
    this.ticks++;
    if (this.waiting.length >= MOST_AHEAD) return []; // the room has gone quiet
    this.seq++;
    const packed = pack(this.seq, input);
    const exact = unpack(packed)!.input; // the same rounding as the room sees
    this.unsent.push(packed);
    this.waiting.push({ seq: this.seq, input: exact });
    const mine = this.forward(exact).filter((e) => OWN.has(e.type) && 'id' in e && e.id === this.me);
    for (const e of mine) this.guessed.push({ type: e.type, tick: this.ticks });
    return mine;
  }

  /** What to send to the room now. */
  outbox(): Packed[] {
    const list = this.unsent;
    this.unsent = [];
    return list;
  }

  /** The room says how things really are. Answers what to show. */
  receive({ state, events, heard, held }: Snapshot): BrawlEvent[] {
    const shown = this.state.fighters;
    this.waiting = this.waiting.filter((w) => w.seq > heard[this.me]);
    this.others = held.map((h) => ({ ...holding(unpack(h)!.input), hit: false }));
    this.old = this.state = state;
    if (!state.over) for (const w of this.waiting) this.forward(w.input);
    this.state.fighters.forEach((f, id) => {
      const d = this.drift[id];
      const [x, z] = [d.x + shown[id].x - f.x, d.z + shown[id].z - f.z];
      const far = Math.hypot(x, z) > 2.5 || f.out !== shown[id].out; // that is not a small correction, so do not slide
      d.x = far ? 0 : x;
      d.z = far ? 0 : z;
    });
    this.guessed = this.guessed.filter((g) => this.ticks - g.tick < FORGET);
    return events.filter((e) => {
      if (!OWN.has(e.type) || !('id' in e) || e.id !== this.me) return true;
      const i = this.guessed.findIndex((g) => g.type === e.type);
      if (i < 0) return true;
      this.guessed.splice(i, 1);
      return false;
    });
  }

  /** Lets go of the corrections, little by little. */
  settle(ms: number) {
    const keep = Math.exp(-ms / 90);
    for (const d of this.drift) { d.x *= keep; d.z *= keep; }
  }
  /** A state as it should be drawn. */
  soften(state: BrawlState): BrawlState {
    return { ...state, fighters: state.fighters.map((f, id) => ({ ...f, x: f.x + this.drift[id].x, z: f.z + this.drift[id].z })) };
  }

  /** After the last blow: things roll on by themselves. */
  coast() {
    this.old = this.state;
    this.state = step(this.state, this.others).state;
  }

  private forward(input: Input): BrawlEvent[] {
    this.old = this.state;
    const result = step(this.state, this.others.map((o, id) => (id === this.me ? input : o)));
    if (result.state.over) return []; // only the room says when it is over
    this.state = result.state;
    return result.events;
  }
}
