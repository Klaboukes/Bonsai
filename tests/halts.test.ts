import { describe, expect, it, vi } from 'vitest';
import { PHASE0, Tree, phaseOf } from '../src/sim/tree.ts';
import { weatherOf } from '../src/sim/weather.ts';
import type { SpeciesId } from '../src/sim/species.ts';
import { SPOTTED, haltAt, seasonOf, type Halt } from '../src/worker/halts.ts';
import { handle } from '../src/worker/sim.worker.ts';
import { grow, same } from './lib-sim.ts';

vi.setConfig({ testTimeout: 300_000 });
const at = (y: number, ph: number) => y + ph - PHASE0;
/** A tree on its own, from some day of a year with the weather that is asked for. */
const out = (species: SpeciesId, t: number, year: (w: ReturnType<typeof weatherOf>) => boolean = (w) => !w.late && !w.storm && !w.snow && w.cold < 0.3) => { let seed = 1; while (!year(weatherOf(seed, 9))) seed++; const x = grow(species, t, seed); x.d.relaxed = false; x.water = 0.95; x.food = 0.8; x.d.pest = x.d.foe = x.d.mould = 0; return x; };
const load = (t: Tree) => { handle({ k: 'load', s: t.save() }); }, run = (to: number) => { const q = handle({ k: 'advance', t: to, mesh: true, heed: true }); return { halt: q.halt, v: q.snap!.vitals, d: q.snap!.data }; };

describe('where time stops by itself', () => {
  it('stops on the first day of every season, and at the same tree as without a stop', () => {
    const t = grow('elm', 9.1, 5); load(t); const seasons: Halt[] = []; for (let i = 0; i < 4; i++) { const { halt, v, d } = run(t.t + 3); seasons.push(halt!); expect(d.step % 12).toBe(0); expect(v.t).toBe(d.step / 48); }
    expect(seasons).toEqual([1, 2, 3, 0].map((season) => ({ season, calls: [] }))); t.advanceTo(10); same(handle({ k: 'save' }).saved!, t.save()); expect(phaseOf(9.25)).toBeCloseTo(0.42); expect(seasonOf(9.25 * 48)).toBe(1);
  });
  it('goes on to where it was asked to go when nothing comes up', () => { const t = grow('elm', 9.1, 5); load(t); const { halt, v } = run(t.t + 2 / 48); expect(halt).toBeUndefined(); expect(v.t).toBeCloseTo(t.t + 2 / 48, 9); });
  it('stops some weeks before a late frost, while the tree can be brought in, and once only', () => {
    const t = out('maple', at(9, 0.19), (w) => w.late > 0.29 && w.cold < 0.3 && !w.storm), late = t.weather().late; load(t); const a = run(t.t + 1); expect(a.halt!.calls).toEqual(['frost']); expect(phaseOf(a.v.t)).toBeLessThan(late); expect(a.v.omen).toBe('frost'); expect(a.d.hurt).toBe(0);
    handle({ k: 'act', a: { k: 'water' } }); const b = run(t.t + 1); expect(b.halt!.calls).not.toContain('frost'); expect(b.v.t).toBeGreaterThan(a.v.t);
  });
  it('stops as pests begin to show and before a pot runs dry, and says nothing of what its player has left as it was', () => {
    const t = out('elm', at(9, 0.45)); t.d.pest = 0.07; load(t); const a = run(t.t + 1); expect(a.halt!.calls).toEqual(['pest']); expect(a.v.pest).toBeGreaterThan(SPOTTED); expect(a.v.pest).toBeLessThan(0.2); expect(run(a.v.t + 1 / 48).halt?.calls ?? []).not.toContain('pest');
    const d = out('elm', at(9, 0.43)); d.water = 0.6; load(d); let q = run(d.t + 1); while (q.halt && !q.halt.calls.includes('dry')) q = run(d.t + 1); expect(q.halt!.calls).toContain('dry'); expect(q.v.turgor).toBeGreaterThan(0.5); expect(q.v.dead).toBe(false);
  });
  it('leaves to the caretaker what the caretaker sees to', () => { const t = out('elm', at(9, 0.45)); t.d.relaxed = true; t.d.pest = 0.15; t.water = 0.1; expect(haltAt(t, [])).toBeNull(); t.d.relaxed = false; expect(haltAt(t, [])!.calls).toEqual(['dry', 'pest']); expect(haltAt(t, ['dry', 'pest'])).toBeNull(); });
});
