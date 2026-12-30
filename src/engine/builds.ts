// What each monkey is good at. These numbers are the whole difference between them. Tweak balance here.

export interface Build {
  name: string;
  blurb: string;
  health: number;
  weight: number;  // divides every shove, so heavy monkeys barely move
  reach: number;   // how far the hands get, in arena units
  speed: number;   // running pace
  power: number;   // how hard a slap shoves
  swing: number;   // ticks a slap takes
  magic: number;   // how fast mana comes back
}

export const BUILDS = {
  gorilla:   { name: 'Gorilla',   blurb: 'Loads of health and huge slaps, but slow.',   health: 144, weight: 1.3,  reach: 0.9,  speed: 2.8,  power: 4.6, swing: 34, magic: 0.85 },
  orangutan: { name: 'Orangutan', blurb: 'Tough, with long, heavy slaps.', health: 122, weight: 1.1, reach: 1.2,  speed: 2.85, power: 4.4, swing: 29, magic: 0.95 },
  chimp:     { name: 'Chimp',     blurb: 'Good at everything. A nice first pick.',         health: 106, weight: 1,    reach: 1.15, speed: 3.3,  power: 3.9, swing: 26, magic: 1 },
  gibbon:    { name: 'Gibbon',    blurb: 'Longest arms. Swings furthest around trees.', health: 98, weight: 0.88, reach: 1.65, speed: 3.4,  power: 4.5, swing: 23, magic: 1 },
  capuchin:  { name: 'Capuchin',  blurb: 'Tiny and quick. Mana comes back fastest.',  health: 85, weight: 0.9, reach: 1,    speed: 3.8,  power: 4.4, swing: 19, magic: 1.5 },
} as const satisfies Record<string, Build>;
export type Species = keyof typeof BUILDS;
export const SPECIES_LIST = Object.keys(BUILDS) as Species[];
