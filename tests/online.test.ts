import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDLE, startBrawl, type BrawlEvent, type Input } from '../src/engine/brawl.ts';
import { makeRandom } from '../src/engine/rng.ts';
import { BEAT, Room, TICK } from '../src/net/room.ts';
import { Predictor } from '../src/net/predictor.ts';
import { cleanCard, cleanCode, cleanName, pack, unpack, type Card, type FromRoom, type MatchEnd, type RoomInfo, type ToRoom } from '../src/net/protocol.ts';

const CARD: Card = { name: 'Ann', species: 'gibbon', hat: 'hood' };
/** A person at the other end of a slow line. `lag` is the delay each way, in milliseconds, and it wobbles. */
class Friend {
  id = 0;
  closed = false;
  heard: FromRoom[] = [];
  predictor: Predictor | null = null;
  shown: BrawlEvent[] = [];
  jumps: number[] = []; // how far off each guess about yourself was
  press: () => Input = () => IDLE;
  private room: Room; private lag: () => number; private seat = 0;
  private post: { at: number; run: () => void }[] = [];
  private lastIn = 0; private lastOut = 0;
  private owed = 0; private sent = 0;
  now = 0;
  line = { send: (text: string) => { this.lastIn = Math.max(this.lastIn, this.now + this.lag()); this.post.push({ at: this.lastIn, run: () => this.take(JSON.parse(text)) }); }, close: () => { this.closed = true; } };
  constructor(room: Room, token: string, lag: () => number = () => 0, card: Card = CARD) {
    this.room = room;
    this.lag = lag;
    const answer = room.join(this.line, token, card, 0);
    if (typeof answer === 'number') this.id = answer; else this.heard.push({ t: 'no', why: answer });
  }
  say(m: ToRoom) { this.lastOut = Math.max(this.lastOut, this.now + this.lag()); this.post.push({ at: this.lastOut, run: () => this.room.hear(this.id, JSON.stringify(m), this.now) }); }
  latest<T extends FromRoom['t']>(t: T) { return this.heard.filter((m) => m.t === t).at(-1) as Extract<FromRoom, { t: T }> | undefined; }
  private take(m: FromRoom) {
    this.heard.push(m);
    if (m.t === 'round') { this.seat = m.seat; this.predictor = new Predictor(startBrawl(m.cards.map((c) => c.species)), m.seat); this.owed = -2100; }
    if (m.t === 'snap') {
      const p = this.predictor!;
      const before = p.state.fighters[this.seat];
      this.shown.push(...p.receive(m));
      const after = p.state.fighters[this.seat];
      this.jumps.push(Math.hypot(before.x - after.x, before.z - after.z));
    }
  }
  live(ms: number) {
    this.now += ms;
    const due = this.post.filter((p) => p.at <= this.now);
    this.post = this.post.filter((p) => p.at > this.now);
    for (const p of due) p.run();
    if (!this.predictor || this.predictor.state.over) return;
    this.owed += ms;
    while (this.owed >= TICK) { this.owed -= TICK; this.shown.push(...this.predictor.tick(this.press())); }
    this.sent += ms;
    if (this.sent >= BEAT) { this.sent = 0; const list = this.predictor.outbox(); if (list.length) this.say({ t: 'in', list }); }
  }
}
/** Lets time pass for everyone. */
function pass(room: Room, friends: Friend[], ms: number, until = () => false, start = friends[0].now) {
  for (let t = start; t < start + ms; t += 10) {
    if (until()) return;
    for (const f of friends) f.live(10);
    if ((t - start) % BEAT === 0) room.advance(t);
  }
}

test('friends meet in a room, and only the first one can start', () => {
  const room = new Room('BCDF', 0);
  const [ann, bob] = [new Friend(room, 'a'), new Friend(room, 'b', undefined, { ...CARD, name: '<b>Bob</b>' })];
  pass(room, [ann, bob], 100);
  const info = bob.latest('room') as RoomInfo;
  assert.deepEqual(info.members.map((m) => [m.name, m.host]), [['Ann', true], ['bBob/b', false]]);
  bob.say({ t: 'card', card: CARD });
  bob.say({ t: 'start' });
  pass(room, [ann, bob], 100);
  assert.equal(room.state, null);
  assert.equal(bob.latest('room')!.members[1].name, 'Ann 2');
  ann.say({ t: 'start' });
  pass(room, [ann, bob], 100);
  assert.equal(room.state!.fighters.length, 4); // bots took the free places
  assert.deepEqual([ann.latest('round')!.seat, bob.latest('round')!.seat], [0, 1]);
  assert.equal(new Set(ann.latest('round')!.cards.map((c) => c.name)).size, 4);
});

test('a fifth friend does not fit, and a room without bots needs two', () => {
  const room = new Room('BCDF', 0);
  const ann = new Friend(room, 'a');
  ann.say({ t: 'bots', on: false }); ann.say({ t: 'start' });
  pass(room, [ann], 100);
  assert.equal(room.state, null);
  const all = [ann, ...['b', 'c', 'd'].map((t) => new Friend(room, t))];
  assert.equal(new Friend(room, 'e').latest('no')!.why, 'full');
  ann.say({ t: 'start' });
  pass(room, all, 100);
  assert.equal(room.state!.fighters.length, 4);
});

test('on a slow line you move at once, and the guesses are close to the truth', () => {
  const random = makeRandom(5);
  const room = new Room('BCDF', 0, random);
  const lag = () => 70 + random() * 30; // about 170 ms there and back
  const [ann, bob] = [new Friend(room, 'a', lag), new Friend(room, 'b', lag)];
  pass(room, [ann, bob], 300);
  ann.say({ t: 'bots', on: false }); ann.say({ t: 'start' });
  pass(room, [ann, bob], 2700);
  let way = 1;
  ann.press = () => ({ ...IDLE, x: way });
  const from = ann.predictor!.state.fighters[0].x;
  pass(room, [ann, bob], 60);
  assert.ok(Math.abs(ann.predictor!.state.fighters[0].x - from) > 0.02, 'it moves before the room can have answered');
  ann.jumps = [];
  for (let i = 0; i < 12; i++) { way = -way; pass(room, [ann, bob], 400); }
  const sorted = [...ann.jumps].sort((a, b) => a - b);
  assert.ok(sorted[Math.floor(sorted.length * 0.9)] < 0.12, `nine in ten corrections are tiny: ${sorted[Math.floor(sorted.length * 0.9)]}`);
  ann.press = () => IDLE;
  pass(room, [ann, bob], 800);
  const [mine, real] = [ann.predictor!.state.fighters[0], room.state!.fighters[0]];
  assert.ok(Math.hypot(mine.x - real.x, mine.z - real.z) < 0.01, 'once you stand still, both agree');
});

test('a spell arrives exactly once, and you see your own exactly once', () => {
  const random = makeRandom(9);
  const room = new Room('BCDF', 0, random);
  const lag = () => 40 + random() * 60;
  const [ann, bob] = [new Friend(room, 'a', lag), new Friend(room, 'b', lag)];
  pass(room, [ann, bob], 300);
  ann.say({ t: 'bots', on: false }); ann.say({ t: 'start' });
  pass(room, [ann, bob], 3000);
  let once = true;
  ann.press = () => { const spell = once ? 'shield' as const : null; once = false; return { ...IDLE, spell }; };
  pass(room, [ann, bob], 1000);
  const casts = (f: Friend) => f.shown.filter((e) => e.type === 'cast' && e.id === 0).length;
  assert.deepEqual([casts(ann), casts(bob)], [1, 1]);
});

test('a whole match runs to the end, and everybody hears the same scores', () => {
  const random = makeRandom(3);
  const room = new Room('BCDF', 0, random);
  const [ann, bob] = [new Friend(room, 'a', () => 30), new Friend(room, 'b', () => 60)];
  ann.say({ t: 'start' });
  pass(room, [ann, bob], 15 * 60_000, () => !!ann.latest('final') && !!bob.latest('final'));
  const end = ann.latest('final') as MatchEnd;
  assert.deepEqual(end, bob.latest('final'));
  assert.equal(end.score.reduce((a, b) => a + b, 0), 5 * 6);
  assert.equal(ann.heard.filter((m) => m.t === 'round').length, 5);
  pass(room, [ann, bob], 200);
  assert.equal(ann.latest('room')!.busy, false); // back in the lobby, ready for another
});

test('when someone vanishes a bot plays on, and they can come back to their monkey', () => {
  const room = new Room('BCDF', 0, makeRandom(4));
  const [ann, bob] = [new Friend(room, 'a'), new Friend(room, 'b')];
  ann.say({ t: 'start' });
  pass(room, [ann, bob], 3000);
  room.leave(bob.id, bob.line);
  const at = { ...room.state!.fighters[1] };
  pass(room, [ann], 2000);
  assert.ok(Math.hypot(at.x - room.state!.fighters[1].x, at.z - room.state!.fighters[1].z) > 0.3);
  assert.equal(ann.latest('room')!.members.find((m) => m.id === bob.id)!.here, false);
  const again = new Friend(room, 'b');
  pass(room, [ann, again], 200);
  assert.equal(again.id, bob.id);
  assert.deepEqual([again.latest('round')!.seat, again.latest('round')!.running], [1, true]);
  // The host leaving makes somebody else the host.
  room.leave(ann.id, ann.line);
  pass(room, [again], 100);
  assert.equal(again.latest('room')!.members.find((m) => m.host)!.id, bob.id);
});

test('nonsense does no harm', () => {
  const room = new Room('BCDF', 0);
  const ann = new Friend(room, 'a');
  ann.say({ t: 'start' });
  pass(room, [ann], 2500);
  for (const junk of ['', 'null', '[]', '{"t":"in"}', '{"t":"in","list":[[1,2]]}', '{"t":"in","list":[[99,1e99,null,0,0,0,0,0]]}', '{"t":"card","card":null}', '{"t":"in","list":[[5,1e9,1e9,255,5,1e300,1e300,-4]]}']) room.hear(ann.id, junk, 2500);
  pass(room, [ann], 500);
  assert.ok(room.state!.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.vx)));
  assert.ok(Math.hypot(unpack([1, 50, 50, 0, 0, 0, 0, 0])!.input.x, unpack([1, 50, 50, 0, 0, 0, 0, 0])!.input.z) <= 1.0001); // nobody runs faster than the rest
  assert.deepEqual(cleanCard({ name: '  ', species: 'shark', hat: 7 }), { name: 'Monkey', species: 'chimp', hat: 'pointy' });
  assert.equal(cleanName('<img src="x">'), 'img src=x');
  assert.equal(cleanCode(' bcd-f '), 'BCDF');
  const input: Input = { x: 0.6, z: -0.8, hit: true, swing: false, dash: true, spell: 'zap', aim: 1.25, far: 1.5, buy: 'jelly' };
  assert.deepEqual(unpack(pack(7, input)), { seq: 7, input });
});

test('a forgotten room closes', () => {
  const room = new Room('BCDF', 0);
  const ann = new Friend(room, 'a');
  for (let t = 0; t < 16 * 60_000; t += 5000) { ann.live(10); room.hear(ann.id, '{"t":"ping"}', t); room.advance(t); }
  assert.ok(ann.closed);
});

test('chaining trees works on a slow line, and every catch is shown once', () => {
  const random = makeRandom(4);
  const room = new Room('BCDF', 0, random);
  const lag = () => 70 + random() * 30;
  const [ann, bob] = [new Friend(room, 'a', lag), new Friend(room, 'b', lag)];
  pass(room, [ann, bob], 300);
  ann.say({ t: 'bots', on: false }); ann.say({ t: 'start' });
  pass(room, [ann, bob], 3000); // the countdown
  Object.assign(room.state!.fighters[0], { x: 1.6, z: 0, vx: 0, vz: 0 });
  Object.assign(room.state!.fighters[1], { x: -8, z: -8 });
  pass(room, [ann, bob], 400);
  ann.shown = [];
  let [flying, stop] = [0, false];
  ann.press = () => { // hold on until the next tree is on this side of the trunk, let go, dash, hold on again
    const f = ann.predictor!.state.fighters[0];
    const [x, z] = [4.2 - f.x, 1.2 - f.z];
    const far = Math.hypot(x, z);
    flying = f.flung ? flying + 1 : 0;
    if (f.swing === 1) stop = true;
    const wait = f.swing !== 0 || f.y < 0.7 || (f.x * x + f.z * z) / far < 0.9;
    return { ...IDLE, x: x / far, z: z / far, swing: stop || (wait && !f.flung) || f.leap >= 0, dash: flying === 6 };
  };
  let caught = false;
  pass(room, [ann, bob], 2500, () => (caught ||= room.state!.fighters[0].swing === 1 && room.state!.fighters[0].chain === 1));
  assert.ok(caught, 'the room agrees');
  pass(room, [ann, bob], 400);
  const count = (type: BrawlEvent['type']) => ann.shown.filter((e) => e.type === type && 'id' in e && e.id === 0).length;
  assert.deepEqual([count('leap'), count('swing')], [1, 2]);
});
