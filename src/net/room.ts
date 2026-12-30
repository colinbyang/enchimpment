import { TICKS, roundPoints, startBrawl, step, type BrawlEvent, type BrawlState, type Input, type Stats } from '../engine/brawl.ts';
import { Bot } from '../engine/bot.ts';
import { SPECIES_LIST } from '../engine/builds.ts';
import { HATS } from '../engine/looks.ts';
import { BOT_NAMES, COUNTDOWN, IDLE, ROUNDS, SEATS, cleanCard, holding, pack, squeeze, unpack, type Card, type FromRoom, type Refusal, type ToRoom } from './protocol.ts';

// A room full of monkeys. It is the referee: browsers only send which buttons are pressed, and everything that happens is decided here.
// It knows nothing about sockets or Cloudflare, so the tests can run it as it is.

/** Someone's connection. */
export interface Line { send(text: string): void; close(): void }

interface Player {
  id: number;
  token: string;       // proves that somebody who reconnects is the same person
  card: Card;
  line: Line | null;   // null while they are gone
  heardAt: number;     // when we last heard anything from them
  seat: number;        // which monkey they are in this match, or -1
  queue: { seq: number; input: Input }[];
  held: Input;
  seq: number;         // the last input that was used
  pressedAt: number;
}

export const TICK = 1000 / TICKS;
export const BEAT = 50;            // milliseconds between two calls of `advance`
const MOST_WAITING = 9;            // inputs in the queue before it is squeezed, to keep the delay short
const AWAY = 3000;                 // a bot takes over after this long without inputs
const SILENT = 90_000;             // and the line counts as dead after this long without anything
const IDLE_LOBBY = 15 * 60_000;    // a room where nothing happens closes
const AFTERMATH = 2300;            // enjoying the final blow
const PAUSE = 10_000;              // reading the scores between rounds

interface Match {
  cards: Card[];
  round: number;
  phase: 'count' | 'fight' | 'aftermath' | 'scores';
  until: number;       // when the phase ends, except for a fight
  state: BrawlState;
  bots: Bot[];
  events: BrawlEvent[];
  owed: number;
  score: number[];
  totals: Stats[];
}

export class Room {
  readonly code: string;
  private players: Player[] = [];
  private match: Match | null = null;
  private withBots = true;
  private made = 0;
  private last: number;
  private busyAt: number;
  private random: () => number;

  constructor(code: string, now: number, random: () => number = Math.random) {
    this.code = code;
    this.last = this.busyAt = now;
    this.random = random;
  }

  get empty() { return !this.players.some((p) => p.line); }
  /** For the tests. */
  get state() { return this.match?.state ?? null; }

  /** Somebody opened a line and introduced themselves. Answers their number, or why not. */
  join(line: Line, token: string, card: unknown, now: number): number | Refusal {
    let me = this.players.find((p) => p.token === token);
    if (me) {
      if (me.line) { tell(me.line, { t: 'no', why: 'replaced' }); me.line.close(); } // the same person in a new tab
      Object.assign(me, { line, heardAt: now, pressedAt: now, queue: [], seq: 0, held: IDLE });
    } else {
      if (this.players.length >= SEATS) return 'full';
      me = { id: ++this.made, token, card: this.unlike(cleanCard(card)), line, heardAt: now, seat: -1, queue: [], held: IDLE, seq: 0, pressedAt: now };
      this.players.push(me);
    }
    this.busyAt = now;
    this.news();
    if (this.match && me.seat >= 0) tell(line, this.opening(me, this.match.phase !== 'count'));
    return me.id;
  }

  leave(id: number, line: Line) {
    const p = this.players.find((o) => o.id === id);
    if (!p || p.line !== line) return; // they are already back on another line
    p.line = null;
    if (p.seat < 0) this.players = this.players.filter((o) => o !== p); // during a match the seat is kept, in case they come back
    this.news();
  }

  hear(id: number, text: string, now: number) {
    const me = this.players.find((p) => p.id === id);
    if (!me) return;
    let m: ToRoom;
    try { m = JSON.parse(text) as ToRoom; } catch { return; }
    if (!m || typeof m !== 'object') return;
    me.heardAt = now;
    if (m.t !== 'ping') this.busyAt = now;
    const host = me === this.host;
    switch (m.t) {
      case 'card': me.card = this.unlike(cleanCard(m.card), me); this.news(); return;
      case 'bots': if (host && !this.match) { this.withBots = m.on === true; this.news(); } return;
      case 'start': if (host && !this.match && (this.withBots || this.players.length > 1)) this.begin(now); return;
      case 'next': if (host && this.match?.phase === 'scores') this.match.until = now; return;
      case 'in':
        if (me.seat < 0 || this.match?.phase !== 'fight' || !Array.isArray(m.list)) return;
        me.pressedAt = now;
        for (const packed of m.list.slice(0, 30)) {
          const one = unpack(packed);
          if (one && one.seq > (me.queue.at(-1)?.seq ?? me.seq)) me.queue.push(one);
        }
        while (me.queue.length > MOST_WAITING) {
          const [a, b, ...rest] = me.queue;
          me.queue = [{ seq: b.seq, input: squeeze(a.input, b.input) }, ...rest];
        }
    }
  }

  /** Moves the clock. Call it about every BEAT milliseconds. */
  advance(now: number) {
    const gone = Math.min(250, now - this.last);
    this.last = now;
    for (const p of this.players) if (p.line && now - p.heardAt > SILENT) { const { line } = p; line!.close(); this.leave(p.id, line!); }
    if (this.empty) return;
    const m = this.match;
    if (!m) {
      if (now - this.busyAt > IDLE_LOBBY) for (const p of this.players) if (p.line) { tell(p.line, { t: 'no', why: 'idle' }); p.line.close(); }
      return;
    }
    if (m.phase === 'fight') return this.fight(m, gone, now);
    if (now < m.until) return;
    if (m.phase === 'count') { m.phase = 'fight'; m.owed = 0; for (const p of this.players) p.pressedAt = now; }
    else if (m.phase === 'aftermath') this.count(m, now);
    else if (m.round < ROUNDS) this.round(m, now);
    else this.finish(m);
  }

  /** Two monkeys with one name would be confusing, so the second gets a number. */
  private unlike(card: Card, me?: Player): Card {
    const taken = this.players.filter((p) => p !== me).map((p) => p.card.name.toLowerCase());
    let { name } = card;
    for (let n = 2; taken.includes(name.toLowerCase()); n++) name = `${card.name.slice(0, 10)} ${n}`;
    return { ...card, name };
  }

  private get host() { return this.players.find((p) => p.line) ?? this.players[0]; }
  private all(message: FromRoom) { const text = JSON.stringify(message); for (const p of this.players) if (p.seat >= 0) p.line?.send(text); }

  /** Tells everyone who is here. */
  private news() {
    const { host } = this;
    const members = this.players.map((p) => ({ ...p.card, id: p.id, here: !!p.line, host: p === host, playing: p.seat >= 0 }));
    for (const p of this.players) if (p.line) tell(p.line, { t: 'room', code: this.code, you: p.id, members, bots: this.withBots, busy: !!this.match });
  }

  private begin(now: number) {
    this.players.forEach((p, seat) => { p.seat = seat; });
    const cards = this.players.map((p) => p.card);
    const taken = new Set(cards.map((c) => c.name.toLowerCase()));
    const names = BOT_NAMES.filter((n) => !taken.has(n.toLowerCase()));
    while (this.withBots && cards.length < SEATS) {
      const others = SPECIES_LIST.filter((s) => !cards.some((c) => c.species === s));
      cards.push({ name: names.shift()!, species: others[Math.floor(this.random() * others.length)], hat: HATS[Math.floor(this.random() * HATS.length)] });
    }
    const state = startBrawl(cards.map((c) => c.species));
    this.match = {
      cards, state, round: 0, phase: 'count', until: 0, bots: [], events: [], owed: 0, score: cards.map(() => 0),
      totals: cards.map(() => ({ knockouts: 0, damage: 0, magic: 0, swings: 0, haunts: 0, burnt: 0, crafts: 0 })),
    };
    this.round(this.match, now);
    this.news();
  }

  private opening(p: Player, running: boolean): FromRoom {
    const m = this.match!;
    return { t: 'round', round: m.round, seat: p.seat, cards: m.cards, score: m.score, running };
  }

  private round(m: Match, now: number) {
    m.round++;
    m.phase = 'count';
    m.until = now + COUNTDOWN;
    m.state = startBrawl(m.cards.map((c) => c.species));
    m.bots = m.cards.map((_, seat) => new Bot(seat, this.random));
    m.events = [];
    for (const p of this.players) {
      Object.assign(p, { queue: [], held: IDLE, seq: 0 });
      if (p.seat >= 0 && p.line) tell(p.line, this.opening(p, false));
    }
  }

  private fight(m: Match, gone: number, now: number) {
    m.owed += gone;
    const seated: (Player | undefined)[] = m.cards.map((_, seat) => this.players.find((p) => p.seat === seat));
    while (m.owed >= TICK && !m.state.over) {
      m.owed -= TICK;
      const inputs = seated.map((p, seat) => {
        if (!p?.line || now - p.pressedAt > AWAY) return m.bots[seat].decide(m.state);
        const next = p.queue.shift();
        if (next) p.seq = next.seq;
        const input = next?.input ?? p.held; // nothing arrived in time, so they are probably still doing the same
        p.held = holding(input);
        return input;
      });
      const result = step(m.state, inputs);
      m.state = result.state;
      m.events.push(...result.events);
    }
    this.all({ t: 'snap', state: m.state, events: m.events, heard: seated.map((p) => p?.seq ?? 0), held: seated.map((p) => pack(0, p?.held ?? IDLE)) });
    m.events = [];
    if (m.state.over) { m.phase = 'aftermath'; m.until = now + AFTERMATH; }
  }

  private count(m: Match, now: number) {
    m.phase = 'scores';
    m.until = now + PAUSE;
    const gained = roundPoints(m.state);
    m.score = m.score.map((s, id) => s + gained[id]);
    for (const f of m.state.fighters) for (const key of Object.keys(f.stats) as (keyof Stats)[]) m.totals[f.id][key] += f.stats[key];
    this.all({ t: 'end', round: m.round, winner: m.state.winner, gained, score: m.score, next: PAUSE });
  }

  /** The last scores, and everyone is back in the lobby. */
  private finish(m: Match) {
    this.all({ t: 'final', score: m.score, totals: m.totals });
    this.match = null;
    this.players = this.players.filter((p) => p.line);
    for (const p of this.players) p.seat = -1;
    this.busyAt = this.last;
    this.news();
  }
}

export const tell = (line: Line, message: FromRoom) => line.send(JSON.stringify(message));
