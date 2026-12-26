/** Shapes shared by the browser and the server. */
export const CATEGORIES = [
  { id: 'show', name: 'Best in show', short: 'Best in show', desc: 'The tree you would stop for' },
  { id: 'trunk', name: 'Trunk and nebari', short: 'Trunk', desc: 'Movement, taper and roots' },
  { id: 'branches', name: 'Branch structure', short: 'Branches', desc: 'Placement, rhythm and fine twigs' },
  { id: 'season', name: 'Seasonal beauty', short: 'Season', desc: 'Blossom, autumn colour, bare winter' },
  { id: 'deadwood', name: 'Deadwood', short: 'Deadwood', desc: 'Jin and shari with a story' },
  { id: 'harmony', name: 'Pot and harmony', short: 'Harmony', desc: 'Tree, pot and ground as one' },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]['id'];
export const MAX_TREES = 10;
export interface Post {
  id: string; name: string; caption: string; species: string; style: string; years: number; grown: number; author: string; mine: boolean; example: boolean; created: number;
  votes: Record<CategoryId, number>; voted: CategoryId[]; total: number;
}
export interface GardenMeta { id: string; name: string; species: string; updated: number; rev: number }
