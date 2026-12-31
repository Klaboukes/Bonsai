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
let dbp: Promise<IDBDatabase> | null = null;
const open = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('bonsai', 2);
  r.onupgradeneeded = () => { for (const [n, keyPath] of [['trees', 'id'], ['marks', ['id', 's']]] as const) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: keyPath as string }); };
  // A page with a newer version waits until the older ones let go.
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; ok(r.result); }; r.onerror = () => { dbp = null; no(r.error); };
});
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>, store = 'trees'): Promise<T> {
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });
}
export const allTrees = () => run<TreeRecord[]>('readonly', (s) => s.getAll());
export const putTree = (t: TreeRecord) => run('readwrite', (s) => s.put(t));
export const dropTree = async (id: string) => { await run('readwrite', (s) => s.delete(id)); await dropMarks(id); };

/** The waymarks of a tree, in a store of their own: they are only read to show its life. What goes wrong here costs time and nothing else. */
const span = (id: string) => IDBKeyRange.bound([id, 0], [id, 1e9]);
export const marksOf = (id: string): Promise<Mark[]> => run<Mark[]>('readonly', (s) => s.getAll(span(id)), 'marks').catch(() => []);
export const dropMarks = (id: string) => run('readwrite', (s) => s.delete(span(id)), 'marks').then(() => {}, () => {});
/** Keep these, and of the older ones those that still have their place in a life of so many years. root: the first step of that life, which is always kept. */
export const keepMarks = (id: string, marks: Mark[], root: number, years: number) => run('readwrite', (s) => { for (const m of marks) s.put({ id, ...m }); const k = s.getAllKeys(span(id)); k.onsuccess = () => { for (const q of k.result as [string, number][]) if (q[1] !== root && !placed(q[1], years)) s.delete(q); }; return k; }, 'marks').then(() => {}, () => {});

export interface Settings { quality: 'low' | 'medium' | 'high'; sound: boolean; wind: boolean; hints: boolean; theme: 'auto' | 'dark' | 'light' }
export function loadSettings(): Settings {
  const d: Settings = { quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high', sound: true, wind: !matchMedia('(prefers-reduced-motion: reduce)').matches, hints: true, theme: 'auto' };
  try { return { ...d, ...JSON.parse(localStorage.getItem('bonsai.settings') ?? '{}') }; } catch { return d; }
}
export const saveSettings = (s: Settings) => { try { localStorage.setItem('bonsai.settings', JSON.stringify(s)); } catch { /* storage is optional */ } };
