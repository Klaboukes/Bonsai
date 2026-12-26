import type { SavedTree } from '../sim/tree.ts';
import type { CreateOpts } from '../worker/protocol.ts';

export interface TreeRecord {
  id: string; name: string; owner: string | null; created: number;
  /** Real moment and simulated year that belong together; time runs on from here. */
  anchor: { real: number; sim: number }; paused: boolean;
  origin: CreateOpts; saved: SavedTree; savedAt: number;
  thumb: Blob | null; thumbAt: number; front: number;
  rev: number; dirty: boolean;
  scenery: string; light: string;
  finishedSeen?: boolean;
}
let dbp: Promise<IDBDatabase> | null = null;
const open = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('bonsai', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('trees', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); };
});
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction('trees', mode), r = f(t.objectStore('trees')); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });
}
export const allTrees = () => run<TreeRecord[]>('readonly', (s) => s.getAll());
export const putTree = (t: TreeRecord) => run('readwrite', (s) => s.put(t));
export const dropTree = (id: string) => run('readwrite', (s) => s.delete(id));

export interface Settings { quality: 'low' | 'medium' | 'high'; sound: boolean; wind: boolean; hints: boolean; theme: 'auto' | 'dark' | 'light' }
export function loadSettings(): Settings {
  const d: Settings = { quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high', sound: true, wind: !matchMedia('(prefers-reduced-motion: reduce)').matches, hints: true, theme: 'auto' };
  try { return { ...d, ...JSON.parse(localStorage.getItem('bonsai.settings') ?? '{}') }; } catch { return d; }
}
export const saveSettings = (s: Settings) => { try { localStorage.setItem('bonsai.settings', JSON.stringify(s)); } catch { /* storage is optional */ } };
