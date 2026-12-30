import { IDLE, TICKS, startBrawl, step, type BrawlEvent, type BrawlState, type Input } from '../engine/brawl.ts';
import type { Species } from '../engine/builds.ts';
import { Bot } from '../engine/bot.ts';
import { Predictor } from '../net/predictor.ts';
import type { Packed, Snapshot } from '../net/protocol.ts';

const TICK = 1000 / TICKS;
const SLOW = 0.3; // slow motion for the final blow

/** A brawl as the screen sees it, whoever is running it. */
export interface Play {
  readonly state: BrawlState;
  /** Lets time pass and answers what happened. `read` gives the buttons for one tick. */
  advance(ms: number, read: () => Input): BrawlEvent[];
  /** Two moments, and how far we are between them. */
  view(): [BrawlState, BrawlState, number];
  /** A tiny pause on big hits, which makes them feel heavy. */
  freeze(ms: number): void;
}

/** A brawl on this computer, against bots. In practice they just stand there. */
export function localPlay(kinds: Species[], practice: boolean, random: () => number): Play {
  let state = startBrawl(kinds, practice);
  let old = state;
  let [owed, frozen] = [0, 0];
  const bots = kinds.map((_, id) => new Bot(id, random));
  return {
    get state() { return state; },
    advance(ms, read) {
      const events: BrawlEvent[] = [];
      if (frozen > 0) frozen -= ms; else owed += ms * (state.over ? SLOW : 1);
      while (owed >= TICK) {
        owed -= TICK;
        old = state;
        const result = step(state, bots.map((bot, id) => (id === 0 ? read() : practice ? IDLE : bot.decide(state))));
        state = result.state;
        events.push(...result.events);
      }
      return events;
    },
    view: () => [old, state, owed / TICK],
    freeze(ms) { frozen = Math.max(frozen, ms); },
  };
}

/** A brawl that a room is running. It cannot be paused, because the others play on. */
export class OnlinePlay implements Play {
  private guess: Predictor;
  private owed = 0;
  private quiet = 0; // milliseconds since the last message to the room
  private news: BrawlEvent[] = [];
  private send: (list: Packed[]) => void;

  constructor(kinds: Species[], me: number, send: (list: Packed[]) => void) {
    this.guess = new Predictor(startBrawl(kinds), me);
    this.send = send;
  }
  get state() { return this.guess.state; }

  receive(m: Snapshot) {
    const events = this.guess.receive(m);
    if (!document.hidden) this.news.push(...events); // or a hidden tab would play a minute of noise at once
  }
  advance(ms: number, read: () => Input): BrawlEvent[] {
    const events = this.news;
    this.news = [];
    const { over } = this.guess.state;
    this.owed += ms * (over ? SLOW : 1);
    while (this.owed >= TICK) {
      this.owed -= TICK;
      if (over) this.guess.coast(); else events.push(...this.guess.tick(read()));
    }
    this.guess.settle(ms);
    this.quiet += ms;
    if (this.quiet >= 50) {
      this.quiet = 0;
      const list = this.guess.outbox();
      if (list.length) this.send(list);
    }
    return events;
  }
  view(): [BrawlState, BrawlState, number] { return [this.guess.soften(this.guess.old), this.guess.soften(this.guess.state), this.owed / TICK]; }
  freeze() {}
}
