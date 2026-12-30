// Plays bot duels to see how long they last and which monkeys win. Four workers share the job.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { TICKS, startBrawl, step } from '../src/engine/brawl.ts';
import { SPECIES_LIST } from '../src/engine/builds.ts';
import { Bot } from '../src/engine/bot.ts';
import { makeRandom } from '../src/engine/rng.ts';

const DUELS = 800;
const WORKERS = 4;
interface Tally { played: number[]; won: number[]; length: number[]; firstOut: number[]; counts: Record<string, number> }

function play(from: number): Tally {
  const t: Tally = { played: SPECIES_LIST.map(() => 0), won: SPECIES_LIST.map(() => 0), length: [], firstOut: [], counts: {} };
  const count = (key: string, n = 1) => { t.counts[key] = (t.counts[key] ?? 0) + n; };
  for (let seed = from; seed <= DUELS; seed += WORKERS) {
    const random = makeRandom(seed * 7919);
    const kinds = SPECIES_LIST.map((_, i) => ({ i, k: random() })).sort((a, b) => a.k - b.k).slice(0, 4).map((o) => o.i);
    const bots = kinds.map((_, id) => new Bot(id, random));
    let state = startBrawl(kinds.map((k) => SPECIES_LIST[k]));
    let first = 0;
    while (!state.over) {
      const r = step(state, bots.map((b) => b.decide(state)));
      state = r.state;
      for (const e of r.events) {
        count(e.type === 'cast' ? `cast ${e.spell}` : e.type === 'craft' ? `craft ${e.power}` : e.type);
        if (e.type === 'hit' || e.type === 'hurt') count(`damage by ${e.cause}`, e.damage);
      }
      if (!first && state.order.length > 0) first = state.tick;
    }
    t.length.push(state.tick / TICKS);
    t.firstOut.push(first / TICKS);
    kinds.forEach((k) => t.played[k]++);
    t.won[kinds[state.winner]]++;
  }
  return t;
}

if (!isMainThread) parentPort!.postMessage(play(workerData as number));
else {
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, i) => new Promise<Tally>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: i + 1 });
    w.on('message', resolve);
    w.on('error', reject);
  })));
  const add = (key: 'played' | 'won') => SPECIES_LIST.map((_, k) => parts.reduce((n, p) => n + p[key][k], 0));
  const [played, won] = [add('played'), add('won')];
  const length = parts.flatMap((p) => p.length).sort((a, b) => a - b);
  const avg = (a: number[]) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
  const counts: Record<string, number> = {};
  for (const p of parts) for (const [k, n] of Object.entries(p.counts)) counts[k] = (counts[k] ?? 0) + n;
  console.log(`duel: avg ${avg(length)}s, shortest ${length[0].toFixed(1)}s, longest ${length.at(-1)!.toFixed(1)}s; first out at ${avg(parts.flatMap((p) => p.firstOut))}s`);
  const show = (pick: (k: string) => boolean) => Object.entries(counts).filter(([k]) => pick(k)).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k.replace('damage by ', '')} ${(n / DUELS).toFixed(1)}`).join(', ');
  console.log(`per duel: ${show((k) => !k.startsWith('damage'))}`);
  console.log(`damage per duel by cause: ${show((k) => k.startsWith('damage'))}`);
  console.log('win rate (25% is even):');
  SPECIES_LIST.forEach((s, k) => console.log(`  ${((won[k] / played[k]) * 100).toFixed(0)}%  ${s}`));
}
