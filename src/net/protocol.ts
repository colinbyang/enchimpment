import { IDLE, type BrawlEvent, type BrawlState, type Input, type Stats } from '../engine/brawl.ts';
import { SPECIES_LIST, type Species } from '../engine/builds.ts';
import { HATS, type Hat, type Look } from '../engine/looks.ts';
import { POWER_LIST } from '../engine/shop.ts';
import { SPELL_LIST } from '../engine/spells.ts';

// Everything that a browser and a room say to each other. Both sides import this file, so they cannot disagree about it.

export const SEATS = 4;
export const ROUNDS = 5;
export const BOT_NAMES = ['Bongo', 'Peaches', 'Dr. Ook', 'Mango'];
export const COUNTDOWN = 2100; // milliseconds of 3, 2, 1
export const CODE_LENGTH = 4;
export const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so a code never spells anything, and nothing that looks like a digit

export interface Card extends Look { name: string }
/** One line in the list of who is in a room. */
export interface Member extends Card { id: number; here: boolean; host: boolean; playing: boolean }
export interface RoomInfo { code: string; you: number; members: Member[]; bots: boolean; busy: boolean } // `you` is the id of a member
/** A press of the buttons, as short as it gets: number, x, z, buttons, spell, aim, far, order. */
export type Packed = [number, number, number, number, number, number, number, number];

export type ToRoom =
  | { t: 'hello'; token: string; card: Card }
  | { t: 'card'; card: Card }
  | { t: 'bots'; on: boolean }
  | { t: 'start' }
  | { t: 'next' }
  | { t: 'in'; list: Packed[] }
  | { t: 'ping' };

export interface RoundStart { t: 'round'; round: number; seat: number; cards: Card[]; score: number[]; running: boolean }
export interface Snapshot {
  t: 'snap';
  state: BrawlState;
  events: BrawlEvent[];
  heard: number[]; // for each seat, the number of the last input that was used
  held: Packed[];  // what everyone is pressing, so that browsers can guess what comes next
}
export interface RoundEnd { t: 'end'; round: number; winner: number; gained: number[]; score: number[]; next: number } // `next` is how many milliseconds until it goes on
export interface MatchEnd { t: 'final'; score: number[]; totals: Stats[] }
export type Refusal = 'missing' | 'full' | 'idle' | 'replaced';
export type FromRoom = ({ t: 'room' } & RoomInfo) | RoundStart | Snapshot | RoundEnd | MatchEnd | { t: 'no'; why: Refusal };

/** Names end up inside a page's HTML, so nothing that could be read as a tag gets through. */
export const cleanName = (name: unknown) => String(name ?? '').replace(/[<>&"'\p{C}]/gu, '').slice(0, 12);
export const cleanCode = (code: unknown) => String(code ?? '').toUpperCase().replace(new RegExp(`[^${LETTERS}]`, 'g'), '').slice(0, CODE_LENGTH);
export const isCode = (code: string) => code.length === CODE_LENGTH && cleanCode(code) === code;

/** Never trust what comes in: anything odd turns into something harmless. */
export function cleanCard(card: unknown): Card {
  const c = (card ?? {}) as Partial<Card>;
  return {
    name: cleanName(c.name).trim() || 'Monkey',
    species: SPECIES_LIST.includes(c.species as Species) ? c.species! : 'chimp',
    hat: HATS.includes(c.hat as Hat) ? c.hat! : 'pointy',
  };
}

const short = (n: number) => Math.round(n * 1000) / 1000;
export function pack(seq: number, i: Input): Packed {
  return [seq, short(i.x), short(i.z), (i.hit ? 1 : 0) | (i.swing ? 2 : 0) | (i.dash ? 4 : 0), i.spell ? SPELL_LIST.indexOf(i.spell) + 1 : 0, short(i.aim), short(i.far), i.buy ? POWER_LIST.indexOf(i.buy) + 1 : 0];
}
export function unpack(p: unknown): { seq: number; input: Input } | null {
  if (!Array.isArray(p) || p.length !== 8 || !p.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [seq, x, z, buttons, spell, aim, far, buy] = p as Packed;
  const size = Math.max(1, Math.hypot(x, z)); // nobody runs faster than full speed
  return { seq, input: { x: x / size, z: z / size, hit: (buttons & 1) > 0, swing: (buttons & 2) > 0, dash: (buttons & 4) > 0, spell: SPELL_LIST[spell - 1] ?? null, aim, far, buy: POWER_LIST[buy - 1] ?? null } };
}
/** What is still true of an input a tick later: directions and held buttons, but not a spell, a dash or an order. */
export const holding = (i: Input): Input => ({ ...i, dash: false, spell: null, buy: null });
/** Two inputs squeezed into one tick, without losing a press. */
export const squeeze = (a: Input, b: Input): Input => ({ ...b, hit: a.hit || b.hit, dash: a.dash || b.dash, spell: b.spell ?? a.spell, aim: b.spell ? b.aim : a.aim, far: b.spell ? b.far : a.far, buy: b.buy ?? a.buy });
export { IDLE };
