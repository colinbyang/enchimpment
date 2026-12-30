import type { Species } from './builds.ts';

export const HATS = ['pointy', 'crooked', 'wide', 'hood', 'helmet'] as const;
export type Hat = (typeof HATS)[number];
export interface Look { species: Species; hat: Hat }
