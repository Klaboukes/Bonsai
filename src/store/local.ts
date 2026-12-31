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
  // A browser can close a database by itself, as when a visitor clears the site's data: the next call opens it again.
  r.onsuccess = () => { r.result.onclose = () => { delete dbs[store]; }; ok(r.result); }; r.onerror = () => { delete dbs[store]; no(r.error); };
});
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>, store: Store = 'trees'): Promise<T> {
  const db = await open(store);
  return new Promise((ok, no) => { const t = db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onabort = () => no(t.error ?? r.error); }); // what fails always ends in abort, and only then is the reason known
}
export const allTrees = () => run<TreeRecord[]>('readonly', (s) => s.getAll());
export const full = (e: unknown) => (e as DOMException | null)?.name === 'QuotaExceededError';
const newest = new Map<string, TreeRecord>();
/** Whether this browser ran out of room since the page was opened. Then no waymarks are laid that nobody asked for. */
export let cramped = false;
/** When the browser has no room left, the waymarks go first, and whatever comes of that the tree is tried again. A write that fails leaves the tree as it was stored before. */
export async function putTree(t: TreeRecord): Promise<void> {
  const put = () => run('readwrite', (s) => s.put(t)); newest.set(t.id, t);
  try { await put(); } catch (e) {
    if (!full(e)) throw e; cramped = true; await marks('readwrite', (s) => s.clear()).catch(() => {});
    // Meanwhile it may have been saved again, or released: then this older copy must not come after that.
    if (newest.get(t.id) === t) await put();
  }
}
export const dropTree = async (id: string) => { newest.delete(id); await run('readwrite', (s) => s.delete(id)); await dropMarks(id); };

/** The waymarks of a tree. What goes wrong here costs time and nothing else, and no one waits long for a database that does not answer. */
const marks = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => Promise.race([run(mode, f, 'marks'), new Promise<never>((_, no) => setTimeout(() => no(new Error('The waymarks do not answer')), 4000))]);
const span = (id: string) => IDBKeyRange.bound([id, 0], [id, 1e9]), fine = () => {};
export const marksOf = (id: string): Promise<Mark[]> => marks<Mark[]>('readonly', (s) => s.getAll(span(id))).catch(() => []);
export const dropMarks = (id: string) => marks('readwrite', (s) => s.delete(span(id))).then(fine, fine);
/** Keep these, and of the older ones those that still have their place in a life of so many years. root: the first step of that life, which is always kept. */
export const keepMarks = (id: string, list: Mark[], root: number, years: number) => marks('readwrite', (s) => { for (const m of list) s.put({ id, ...m }); const k = s.getAllKeys(span(id)); k.onsuccess = () => { for (const q of k.result as [string, number][]) if (q[1] !== root && !placed(q[1], years)) s.delete(q); }; return k; }).then(fine, fine);

export interface Settings { quality: 'low' | 'medium' | 'high'; sound: boolean; wind: boolean; hints: boolean; theme: 'auto' | 'dark' | 'light' }
export function loadSettings(): Settings {
  const d: Settings = { quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high', sound: true, wind: !matchMedia('(prefers-reduced-motion: reduce)').matches, hints: true, theme: 'auto' };
  try { return { ...d, ...JSON.parse(localStorage.getItem('bonsai.settings') ?? '{}') }; } catch { return d; }
}
export const saveSettings = (s: Settings) => { try { localStorage.setItem('bonsai.settings', JSON.stringify(s)); } catch { /* storage is optional */ } };
