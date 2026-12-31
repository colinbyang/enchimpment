// What each monkey is good at. These numbers are the whole difference between them. Tweak balance here.

export interface Build {
  name: string;
  blurb: string;
  health: number;
  weight: number;  // divides every shove, so heavy monkeys barely move
  reach: number;   // how far the hands get, in arena units
  speed: number;   // running pace
  power: number;   // how much a slap hurts
  shove: number;   // how far a slap knocks someone back
  stun: number;    // the least ticks a slap leaves someone helpless (a hard shove can make it longer)
  feast: number;   // the share of the damage done to a tangled foe that comes back as health
  swing: number;   // ticks a slap takes
  magic: number;   // how fast mana comes back
}

export const BUILDS = {
  gorilla:   { name: 'Gorilla',   blurb: 'Slow, but one slap leaves you reeling.',   health: 138, weight: 1.3,  reach: 1.05, speed: 2.7,  power: 6, shove: 3.4, stun: 52, feast: 0, swing: 34, magic: 0.64 },
  orangutan: { name: 'Orangutan', blurb: 'Traps you, then heals as he hits you.', health: 130, weight: 1.1, reach: 1.2,  speed: 2.85, power: 4.4, shove: 4.4, stun: 0, feast: 0.6, swing: 29, magic: 0.71 },
  chimp:     { name: 'Chimp',     blurb: 'Good at everything. Nice first pick.',         health: 106, weight: 1,    reach: 1.15, speed: 3.3,  power: 3.9, shove: 3.9, stun: 0, feast: 0, swing: 26, magic: 0.75 },
  gibbon:    { name: 'Gibbon',    blurb: 'Longest arms. Slaps send you flying.', health: 98, weight: 0.88, reach: 1.65, speed: 3.2,  power: 4.5, shove: 5.1, stun: 0, feast: 0, swing: 23, magic: 0.75 },
  capuchin:  { name: 'Capuchin',  blurb: 'Tiny and quick. Mana refills fastest.',  health: 85, weight: 0.9, reach: 1,    speed: 3.8,  power: 4.4, shove: 4.4, stun: 0, feast: 0, swing: 19, magic: 1.5 },
} as const satisfies Record<string, Build>;
export type Species = keyof typeof BUILDS;
export const SPECIES_LIST = Object.keys(BUILDS) as Species[];
