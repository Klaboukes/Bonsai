import type { CategoryId, GardenMeta, Post } from '../shared.ts';

export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await fetch('/api' + path, { credentials: 'same-origin', ...init }); } catch { throw new ApiError('No connection to the garden server.', 0); }
  if (!r.ok) { const j = await r.json().catch(() => null) as { error?: string } | null; throw new ApiError(j?.error ?? 'The garden server did not answer.', r.status); }
  return r.json() as Promise<T>;
}
const json = (method: string, b: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const bytes = async (p: string) => { const r = await fetch('/api' + p); if (!r.ok) throw new ApiError('The tree could not be loaded.', r.status); return new Uint8Array(await r.arrayBuffer()); };
const form = (o: Record<string, string | Blob>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

export const api = {
  me: () => call<{ user: string | null }>('/me'),
  signup: (name: string, password: string) => call<{ user: string }>('/signup', json('POST', { name, password })),
  login: (name: string, password: string) => call<{ user: string }>('/login', json('POST', { name, password })),
  logout: () => call('/logout', { method: 'POST' }),
  garden: () => call<{ trees: (GardenMeta & Record<string, unknown>)[] }>('/garden'),
  gardenTree: (id: string) => bytes('/garden/' + id),
  putTree: (id: string, meta: unknown, data: Uint8Array<ArrayBuffer>, rev: number) => call<{ rev: number }>('/garden/' + id, { method: 'PUT', body: form({ meta: JSON.stringify(meta), rev: String(rev), data: new Blob([data]) }) }),
  dropTree: (id: string) => call('/garden/' + id, { method: 'DELETE' }),
  showcase: (q: { sort: string; category?: string; species?: string; period?: string; page?: number }) => call<{ posts: Post[]; more: boolean }>('/showcase?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))),
  post: (id: string) => call<Post>('/showcase/' + id),
  postTree: (id: string) => bytes(`/showcase/${id}/data`),
  publish: (name: string, caption: string, image: Blob, data: Uint8Array<ArrayBuffer>) => call<{ id: string }>('/showcase', { method: 'POST', body: form({ name, caption, image, data: new Blob([data]) }) }),
  vote: (id: string, category: CategoryId, on: boolean) => call<Post>(`/showcase/${id}/vote`, json('POST', { category, on })),
  report: (id: string) => call(`/showcase/${id}/report`, { method: 'POST' }),
  unpublish: (id: string) => call('/showcase/' + id, { method: 'DELETE' }),
};
