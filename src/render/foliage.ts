import * as THREE from 'three';
import type { SpeciesId } from '../sim/species.ts';
import type { LeafDetail } from './materials.ts';
import { sprayFar, sprayLevels } from './leaves/juniper.ts';
import { needleLevels } from './leaves/needles.ts';
import { flowerLevels, loosePetal } from './leaves/flower.ts';
import { bladeLevels } from './leaves/blade.ts';

/**
 * Leaf shapes. Blades lie in the xz plane with the stalk at the origin, the tip along +z and the face along +y.
 * The shapes themselves are in ./leaves, each with the finer ones the camera gets to see up close.
 */
/** A closer level of detail: used once a unit of the leaf covers `px` pixels, for at most `budget` triangles in view. */
export interface FineLevel { geo: THREE.BufferGeometry; px: number; budget: number; detail: LeafDetail }
/** The plain shape seen from afar, and the finer ones that take over as the camera comes closer. */
export interface FoliageKit { geo: THREE.BufferGeometry; tex?: THREE.Texture; detail?: LeafDetail; kind: 'blade' | 'spray' | 'tuft' | 'petal'; fine: FineLevel[] }
const kits = new Map<string, FoliageKit>();
export function foliageKit(id: SpeciesId, lod: number): FoliageKit {
  const key = id + lod; const got = kits.get(key); if (got) return got;
  let k: FoliageKit;
  if (id === 'juniper') k = { kind: 'spray', geo: sprayFar(lod), fine: sprayLevels(lod) };
  else if (id === 'pine' || id === 'larch') k = { kind: 'tuft', ...needleLevels(id, lod) };
  else k = { kind: 'blade', ...bladeLevels(id, lod) };
  kits.set(key, k);
  return k;
}

const fl = new Map<string, FoliageKit>();
export function flowerKit(kind: 'cherry' | 'azalea', lod: number): FoliageKit {
  const got = fl.get(kind + lod); if (got) return got;
  const k: FoliageKit = { kind: 'petal', ...flowerLevels(kind, lod) }; fl.set(kind + lod, k); return k;
}
/** A petal that has come down. */
export const petalKit = (): FoliageKit => ({ kind: 'petal', ...loosePetal(), fine: [] });
