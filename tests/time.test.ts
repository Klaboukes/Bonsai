import { describe, expect, it, vi } from 'vitest';
import { ALIVE, type Action, type SavedTree } from '../src/sim/tree.ts';
import { handle } from '../src/worker/sim.worker.ts';
import { kept } from './kept.ts';

vi.setConfig({ testTimeout: 300_000 });
const tree = (t: number) => kept({ species: 'elm', style: 'informal', seed: 5, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } }, t);
const state = () => handle({ k: 'save' }).saved!, act = (a: Action) => handle({ k: 'act', a }), same = (a: SavedTree, b: SavedTree) => { expect(a.d).toEqual(b.d); expect(Array.from(a.n)).toEqual(Array.from(b.n)); expect(Array.from(a.r)).toEqual(Array.from(b.r)); expect(a.log).toEqual(b.log); expect(a.skin).toEqual(b.skin); };

describe('time and the way back', () => {
  it('takes back all that was done since time last moved, one thing after the other', () => {
    const t = tree(9.3), twigs = t.nodes.filter((n) => n.state === ALIVE && n.p > 0 && t.nodes[n.p].order < n.order); handle({ k: 'load', s: t.save() }); const was = [state()];
    for (const a of [{ k: 'prune', n: twigs[1].id }, { k: 'repot', pot: { ...t.d.pot, size: 1.2 }, roots: 'normal' }, { k: 'prune', n: twigs[twigs.length - 1].id }, { k: 'water' }] as Action[]) { const q = act(a); if (q.result!.ok) was.push(state()); expect(q.snap!.vitals.canUndo).toBe(was.length > 1); } expect(was.length).toBeGreaterThan(3);
    // What is refused leaves no step to take back.
    expect(act({ k: 'prune', n: -5 }).result!.ok).toBe(false); same(state(), was.at(-1)!);
    for (let i = was.length - 2; i >= 0; i--) { expect(handle({ k: 'undo' }).snap!.vitals.canUndo).toBe(i > 0); same(state(), was[i]); }
    handle({ k: 'undo' }); same(state(), was[0]);
  });
  it('stays while the tree is only looked at, and ends with the first week that passes', () => {
    const t = tree(9.3), at = t.d.step / 48; handle({ k: 'load', s: t.save() }); act({ k: 'repot', pot: { ...t.d.pot, size: 1.2 }, roots: 'light' });
    expect(handle({ k: 'advance', t: 0, mesh: true }).snap!.vitals).toMatchObject({ t: at, canUndo: true }); expect(handle({ k: 'advance', t: at + 1 / 48, mesh: true }).snap!.vitals.canUndo).toBe(false);
    const on = state(); handle({ k: 'undo' }); same(state(), on); act({ k: 'repot', pot: { ...t.d.pot, size: 0.9 }, roots: 'light' }); handle({ k: 'undo' }); same(state(), on);
  });
});
