// Things to pick up, and what the gnomes will make out of them. Tweak prices here.

export const ITEMS = { twig: 'Twigs', rock: 'Rocks', mushroom: 'Mushrooms', coconut: 'Coconuts', banana: 'Bananas' } as const;
export type ItemName = keyof typeof ITEMS;
export const ITEM_LIST = Object.keys(ITEMS) as ItemName[];
/** What grows and lies around by itself. Coconuts fall out of the trees, and bananas come from ghosts. */
export const WILD: ItemName[] = ['twig', 'rock', 'mushroom'];
export type Bag = Record<ItemName, number>;
export const POCKET = 5; // the most of one thing a monkey can carry
export const emptyBag = (): Bag => ({ twig: 0, rock: 0, mushroom: 0, coconut: 0, banana: 0 });

export interface Power { name: string; does: string; cost: Partial<Bag> }
/** Powerups start working the moment they are made. */
export const POWERS = {
  jetpack:  { name: 'Coconut Jetpack', does: 'Blast off, pick a spot, crash down',   cost: { coconut: 1, twig: 1, rock: 1 } },
  smoothie: { name: 'Banana Smoothie', does: 'Heals 60 health at once',             cost: { banana: 3 } },
  jelly:    { name: 'Coconut Jelly',   does: 'Hits hurt less and never stop you',   cost: { coconut: 2 } },
  burger:   { name: 'Mushroom Burger', does: 'Huge heavy slaps, but no spells',      cost: { rock: 2, twig: 1, mushroom: 1 } },
  pill:     { name: 'Black Pill',      does: 'Mog so hard that everyone near you wilts', cost: { mushroom: 4 } },
  dust:     { name: 'Mushroom Dust',   does: 'Run stupidly fast',                   cost: { mushroom: 2, rock: 1 } },
} as const satisfies Record<string, Power>;
export type PowerName = keyof typeof POWERS;
export const POWER_LIST = Object.keys(POWERS) as PowerName[];

export const priceOf = (power: PowerName) => Object.entries(POWERS[power].cost) as [ItemName, number][];
export const canMake = (bag: Bag, power: PowerName) => priceOf(power).every(([item, n]) => bag[item] >= n);

/** Gnome huts around the edge of the clearing. */
export const SHOPS = [50, 130, 230, 310].map((degrees) => {
  const a = (degrees / 180) * Math.PI;
  return { x: Math.sin(a) * 10.6, z: Math.cos(a) * 10.6, r: 1.15 };
});
export const SHOP_REACH = 2.3; // how close you have to be to order
