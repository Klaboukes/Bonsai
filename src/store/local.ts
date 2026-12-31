import type { SavedTree } from '../sim/tree.ts';
import type { Aired, CreateOpts } from '../worker/protocol.ts';
import { placed, type Mark } from '../worker/marks.ts';

export interface TreeRecord {
  id: string; name: string; owner: string | null; created: number;
  /** Real moment and simulated year that belong together; time runs on from here. */
  anchor: { real: number; sim: number }; paused: boolean;
  origin: CreateOpts; saved: SavedTree; savedAt: number;
  thumb: Blob | null; thumbAt: number; front: number;
  rev: number; dirty: boolean;
  scenery: string; light: string;
  finishedSeen?: boolean;
  /** It stands apart from the others, and nothing passes between them. */
  apart?: boolean;
  /** What it carried of late, for the trees beside it. */
  air?: Breath[];
}
/** What a tree carried from one real moment to another. in: it stood under cover. */
export type Breath = Omit<Aired, 't'> & { at: number; till: number; in: boolean };
/** Two databases: the trees, and the waymarks of their lives, which are only a help. Apart, so that nothing that happens to the second can keep a player from the first. */
const STORES = { trees: ['bonsai', 'id'], marks: ['bonsai-marks', ['id', 's']] } as const;
type Store = keyof typeof STORES;
const dbs: Partial<Record<Store, Promise<IDBDatabase>>> = {};
const open = (store: Store) => dbs[store] ??= new Promise((ok, no) => {
  const [name, keyPath] = STORES[store], r = indexedDB.open(name, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore(store, { keyPath: keyPath as string }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { delete dbs[store]; no(r.error); };
});
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>, store: Store = 'trees'): Promise<T> {
  const db = await open(store);
  return new Promise((ok, no) => { const t = db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });
}
export const allTrees = () => run<TreeRecord[]>('readonly', (s) => s.getAll());
/** When the browser has no room left, the waymarks go first. */
export const putTree = async (t: TreeRecord) => { const put = () => run('readwrite', (s) => s.put(t)); try { return await put(); } catch (e) { if ((e as DOMException | null)?.name !== 'QuotaExceededError') throw e; await run('readwrite', (s) => s.clear(), 'marks'); return put(); } };
export const dropTree = async (id: string) => { await run('readwrite', (s) => s.delete(id)); await dropMarks(id); };

/** The waymarks of a tree. What goes wrong here costs time and nothing else. */
const span = (id: string) => IDBKeyRange.bound([id, 0], [id, 1e9]), fine = () => {};
export const marksOf = (id: string): Promise<Mark[]> => run<Mark[]>('readonly', (s) => s.getAll(span(id)), 'marks').catch(() => []);
export const dropMarks = (id: string) => run('readwrite', (s) => s.delete(span(id)), 'marks').then(fine, fine);
/** Keep these, and of the older ones those that still have their place in a life of so many years. root: the first step of that life, which is always kept. */
export const keepMarks = (id: string, marks: Mark[], root: number, years: number) => run('readwrite', (s) => { for (const m of marks) s.put({ id, ...m }); const k = s.getAllKeys(span(id)); k.onsuccess = () => { for (const q of k.result as [string, number][]) if (q[1] !== root && !placed(q[1], years)) s.delete(q); }; return k; }, 'marks').then(fine, fine);

export interface Settings { quality: 'low' | 'medium' | 'high'; sound: boolean; wind: boolean; hints: boolean; theme: 'auto' | 'dark' | 'light' }
export function loadSettings(): Settings {
  const d: Settings = { quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high', sound: true, wind: !matchMedia('(prefers-reduced-motion: reduce)').matches, hints: true, theme: 'auto' };
  try { return { ...d, ...JSON.parse(localStorage.getItem('bonsai.settings') ?? '{}') }; } catch { return d; }
}
export const saveSettings = (s: Settings) => { try { localStorage.setItem('bonsai.settings', JSON.stringify(s)); } catch { /* storage is optional */ } };
