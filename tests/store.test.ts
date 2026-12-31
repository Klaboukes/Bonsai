import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TreeRecord } from '../src/store/local.ts';

/** Just enough of IndexedDB: a write holds only once its transaction is through, and what fails ends in abort, with the reason known only then. */
class Fake {
  data: Record<string, Map<string, any>> = { bonsai: new Map(), 'bonsai-marks': new Map() }; log: string[] = [];
  /** How many writes of a tree fail for want of room; or until the waymarks are gone. */
  short = 0; tight = false; clearing: 'fine' | 'fails' | 'hangs' = 'fine'; marks: 'fine' | 'throws' | 'fails' | 'hangs' = 'fine'; why = 'QuotaExceededError'; before: (() => void) | null = null;
  open(name: string) {
    const r: any = {}, how = name === 'bonsai-marks' ? this.marks : 'fine'; if (how === 'throws') throw new DOMException('blocked', 'SecurityError'); if (how === 'hangs') return r;
    queueMicrotask(() => { if (how === 'fails') { r.error = new DOMException('blocked', 'InvalidStateError'); r.onerror(); return; } r.result = { transaction: () => this.transaction(name) }; r.onsuccess(); }); return r;
  }
  transaction(name: string) {
    const t: any = { error: null }, held = this.data[name], next = new Map(held), key = (k: any) => JSON.stringify(k); let why = '', hangs = false;
    const ask = (f: () => any) => { const r: any = { error: null }; r.result = f(); queueMicrotask(() => r.onsuccess?.()); return r; };
    t.objectStore = () => ({
      put: (v: any) => ask(() => { const tree = name === 'bonsai'; this.log.push(`put ${tree ? v.name : 'mark'}`); if (tree && (this.short > 0 || (this.tight && this.data['bonsai-marks'].size))) { this.short--; why = this.why; } next.set(tree ? key(v.id) : key([v.id, v.s]), v); }),
      getAll: () => ask(() => [...held.values()]), getAllKeys: () => ask(() => [...held.keys()].map((k) => JSON.parse(k))), delete: (k: any) => ask(() => { next.delete(key(k)); }),
      clear: () => ask(() => { this.log.push('clear'); this.before?.(); if (this.clearing === 'fails') why = 'UnknownError'; hangs = this.clearing === 'hangs'; next.clear(); }),
    });
    setTimeout(() => { if (hangs) return; if (why) { t.onerror?.(); t.error = new DOMException('no', why); t.onabort(); } else { this.data[name] = next; t.oncomplete(); } }, 1); return t;
  }
}
let db: Fake, S: typeof import('../src/store/local.ts'); const tree = (name: string, id = 'a') => ({ id, name }) as TreeRecord, mark = { s: 22, h: 1, b: new Uint8Array(3) }, stored = async () => (await S.allTrees()).map((t) => t.name);
beforeEach(async () => { vi.resetModules(); vi.useRealTimers(); db = new Fake(); vi.stubGlobal('indexedDB', db); vi.stubGlobal('IDBKeyRange', { bound: (a: any, b: any) => [a, b] }); S = await import('../src/store/local.ts'); });

describe('a browser without room', () => {
  it('lets the waymarks go and saves the tree after all', async () => { await S.putTree(tree('old')); await S.keepMarks('a', [mark], 0, 5); expect((await S.marksOf('a')).length).toBe(1); db.tight = true; await S.putTree(tree('new')); expect(await stored()).toEqual(['new']); expect(await S.marksOf('a')).toEqual([]); expect(db.log).toEqual(['put old', 'put mark', 'put new', 'clear', 'put new']); });
  it('says so when that is not enough, and leaves the tree as it was stored', async () => { await S.putTree(tree('old')); db.short = 9; const e = await S.putTree(tree('new')).catch((x) => x); expect(S.full(e)).toBe(true); expect(await stored()).toEqual(['old']); db.short = 0; await S.putTree(tree('new')); expect(await stored()).toEqual(['new']); });
  it('saves the tree even when the waymarks cannot be cleared', async () => { db.short = 1; db.clearing = 'fails'; await S.putTree(tree('new')); expect(await stored()).toEqual(['new']); });
  it('does not wait for ever for waymarks that do not answer', async () => { db.short = 1; db.clearing = 'hangs'; await S.putTree(tree('new')); expect(await stored()).toEqual(['new']); }, 9000);
  it('never puts an older copy over a newer one, nor brings back a tree that was released', async () => {
    db.short = 1; let newer: Promise<void> | null = null; db.before = () => { newer ??= S.putTree(tree('newer')); }; await S.putTree(tree('older')); await newer; expect(await stored()).toEqual(['newer']);
    db.short = 1; let gone: Promise<void> | null = null; db.before = () => { gone ??= S.dropTree('a'); }; await S.putTree(tree('late')); await gone; expect(await stored()).toEqual([]);
  });
  it('keeps the waymarks when something else is wrong', async () => { await S.keepMarks('a', [mark], 0, 5); db.short = 1; db.why = 'UnknownError'; await expect(S.putTree(tree('new'))).rejects.toThrow(); expect(db.log).not.toContain('clear'); });
});
describe('a browser that does not open the waymarks', () => {
  for (const how of ['throws', 'fails', 'hangs'] as const) it(`plays on when it ${how}`, async () => { db.marks = how; db.short = 1; await S.putTree(tree('new')); expect(await stored()).toEqual(['new']); await S.keepMarks('a', [mark], 0, 5); expect(await S.marksOf('a')).toEqual([]); await S.dropTree('a'); expect(await stored()).toEqual([]); }, 20000);
});
