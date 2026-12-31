import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, openDb } from '../server/index.ts';
import { addExamples } from '../server/examples.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import { Tree } from '../src/sim/tree.ts';

vi.setConfig({ testTimeout: 60_000 });

const t = Tree.create({ species: 'juniper', style: 'informal', seed: 3, start: 'sapling', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 } });
const data = await pack(t.save()), jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
let app: ReturnType<typeof createApp>, db: ReturnType<typeof openDb>;
beforeEach(() => { db = openDb(':memory:'); app = createApp(db); });
const J = { 'Content-Type': 'application/json' };
const send = (p: string, o: { method?: string; as?: string; json?: unknown; form?: FormData; headers?: Record<string, string> } = {}) => app.request('http://localhost/api' + p, { method: o.method ?? (o.json || o.form ? 'POST' : 'GET'), headers: { ...(o.json ? J : {}), ...(o.as ? { cookie: o.as } : {}), ...o.headers }, body: o.form ?? (o.json ? JSON.stringify(o.json) : undefined) });
const join = async (name: string) => { const r = await send('/signup', { json: { name, password: 'only-for-tests' } }); expect(r.status).toBe(200); return r.headers.get('set-cookie')!.split(';')[0]; };
const save = (rev = 0, d: Uint8Array<ArrayBuffer> = data) => { const f = new FormData(); f.set('meta', '{"name":"A"}'); f.set('rev', String(rev)); f.set('data', new Blob([d])); return f; };
const entry = (name = 'Old Friend', d: Uint8Array<ArrayBuffer> = data, i = jpg) => { const f = new FormData(); f.set('name', name); f.set('caption', 'words'); f.set('image', new Blob([i])); f.set('data', new Blob([d])); return f; };
const publish = async (as: string, n?: string) => (await (await send('/showcase', { as, form: entry(n) })).json()).id as string;

describe('accounts', () => {
  it('signs up, stays signed in and signs out', async () => { const a = await join('Aiko'); expect((await (await send('/me', { as: a })).json()).user).toBe('Aiko'); await send('/logout', { as: a, method: 'POST' }); expect((await (await send('/me', { as: a })).json()).user).toBeNull(); });
  it('keeps names unique whatever the case', async () => { await join('Aiko'); expect((await send('/signup', { json: { name: 'AIKO', password: 'only-for-tests' } })).status).toBe(409); });
  it('refuses weak passwords, odd names and wrong passwords', async () => { expect((await send('/signup', { json: { name: 'Bo Li', password: 'short' } })).status).toBe(400); expect((await send('/signup', { json: { name: '<b>x</b>', password: 'only-for-tests' } })).status).toBe(400); await join('Aiko'); expect((await send('/login', { json: { name: 'Aiko', password: 'not-the-password' } })).status).toBe(401); });
  it('slows down password guessing', async () => { await join('Aiko'); let last = 0; for (let i = 0; i < 13; i++) last = (await send('/login', { json: { name: 'Aiko', password: 'guess-' + i } })).status; expect(last).toBe(429); });
  it('stores neither passwords nor session tokens in the clear', async () => { const a = await join('Aiko'); expect(JSON.stringify(db.prepare('SELECT * FROM users').all())).not.toContain('only-for-tests'); expect(JSON.stringify(db.prepare('SELECT * FROM sessions').all())).not.toContain(a.split('=')[1]); });
  it('refuses writes from another site', async () => { const a = await join('Aiko'); expect((await send('/logout', { as: a, method: 'POST', headers: { origin: 'https://evil.example', host: 'localhost' } })).status).toBe(403); });
});

describe('garden', () => {
  it('needs an account', async () => { expect((await send('/garden')).status).toBe(401); });
  it('saves, returns and removes a tree, privately', async () => { const a = await join('Aiko'), b = await join('Ben'); expect((await send('/garden/tree-0001', { method: 'PUT', as: a, form: save() })).status).toBe(200); expect(new Uint8Array(await (await send('/garden/tree-0001', { as: a })).arrayBuffer())).toEqual(data); expect((await send('/garden/tree-0001', { as: b })).status).toBe(404); await send('/garden/tree-0001', { method: 'DELETE', as: a }); expect((await (await send('/garden', { as: a })).json()).trees).toHaveLength(0); });
  it('holds ten trees and no more', async () => { const a = await join('Aiko'); for (let i = 0; i < 10; i++) expect((await send('/garden/tree-000' + i, { method: 'PUT', as: a, form: save() })).status).toBe(200); expect((await send('/garden/tree-0010', { method: 'PUT', as: a, form: save() })).status).toBe(409); expect((await send('/garden/tree-0003', { method: 'PUT', as: a, form: save(1) })).status).toBe(200); });
  it('never overwrites a newer copy', async () => { const a = await join('Aiko'); await send('/garden/tree-0001', { method: 'PUT', as: a, form: save() }); await send('/garden/tree-0001', { method: 'PUT', as: a, form: save(1) }); const r = await send('/garden/tree-0001', { method: 'PUT', as: a, form: save(1) }); expect(r.status).toBe(409); expect((await r.json()).rev).toBe(2); });
  it('takes a tree that was cut from another, and not one cut off in its future', async () => { const a = await join('Aiko'), s = t.save(), put = async (cutting: number, first = true) => { s.d.cutting = cutting; s.first = first ? { ...structuredClone(s), log: [], first: undefined } : undefined; const f = await pack(s); return send('/garden/tree-0001', { method: 'PUT', as: a, form: save(0, f) }); }; expect((await put(s.d.step + 1)).status).toBe(400); expect((await put(s.d.step, false)).status).toBe(400); expect((await put(s.d.step)).status).toBe(200); });
  it('refuses damaged trees', async () => { const a = await join('Aiko'); expect((await send('/garden/tree-0001', { method: 'PUT', as: a, form: save(0, new Uint8Array([9, 9, 9])) })).status).toBe(400); });
});

describe('showcase', () => {
  it('is open to everyone, but only members enter', async () => { expect((await send('/showcase', { form: entry() })).status).toBe(401); const a = await join('Aiko'), id = await publish(a), p = await (await send('/showcase/' + id)).json(); expect(p).toMatchObject({ name: 'Old Friend', author: 'Aiko', species: 'juniper', mine: false, total: 0 }); expect(JSON.stringify(p)).not.toContain('user'); expect((await send(`/showcase/${id}/image`)).headers.get('content-type')).toBe('image/jpeg'); });
  it('refuses files that are not photographs', async () => { const a = await join('Aiko'); expect((await send('/showcase', { as: a, form: entry('x', data, new TextEncoder().encode('<svg>')) })).status).toBe(400); });
  it('gives each member one vote per category, never for their own tree', async () => {
    const a = await join('Aiko'), b = await join('Ben'), id = await publish(a), v = (as: string, category: string, on = true) => send(`/showcase/${id}/vote`, { as, json: { category, on } });
    expect((await v(a, 'trunk')).status).toBe(403); await v(b, 'trunk'); await v(b, 'trunk'); await v(b, 'season'); let p = await (await send('/showcase/' + id, { as: b })).json(); expect(p.votes.trunk).toBe(1); expect(p.total).toBe(2); expect(p.voted.sort()).toEqual(['season', 'trunk']); await v(b, 'trunk', false); p = await (await send('/showcase/' + id)).json(); expect(p.votes.trunk).toBe(0); expect((await v(b, 'prettiest')).status).toBe(404); expect((await send(`/showcase/${id}/vote`, { json: { category: 'trunk', on: true } })).status).toBe(401);
  });
  it('ranks by the chosen category and period', async () => {
    const a = await join('Aiko'), b = await join('Ben'), x = await publish(a, 'X'), y = await publish(a, 'Y'); await send(`/showcase/${x}/vote`, { as: b, json: { category: 'trunk', on: true } }); await send(`/showcase/${y}/vote`, { as: b, json: { category: 'season', on: true } });
    const names = async (q: string) => (await (await send('/showcase?sort=top&' + q)).json()).posts.map((p: { name: string }) => p.name); expect(await names('category=trunk')).toEqual(['X', 'Y']); expect(await names('category=season')).toEqual(['Y', 'X']);
    db.prepare("UPDATE votes SET created=? WHERE category='trunk'").run(Date.now() - 20 * 864e5); expect((await names('category=trunk&period=week'))[0]).toBe('Y'); expect((await names('category=trunk&period=month'))[0]).toBe('X'); expect(await names('species=maple')).toEqual([]);
  });
  it('hides an entry after four reports, except from its owner', async () => { const a = await join('Aiko'), id = await publish(a); for (const n of ['Ben', 'Cleo', 'Dana', 'Evi']) { const c = await join(n); await send(`/showcase/${id}/report`, { as: c, method: 'POST' }); await send(`/showcase/${id}/report`, { as: c, method: 'POST' }); } expect((await send('/showcase/' + id)).status).toBe(404); expect((await send('/showcase/' + id, { as: a })).status).toBe(200); });
  it('lets only the owner take an entry down', async () => { const a = await join('Aiko'), b = await join('Ben'), id = await publish(a); expect((await send('/showcase/' + id, { method: 'DELETE', as: b })).status).toBe(404); expect((await send('/showcase/' + id, { method: 'DELETE', as: a })).status).toBe(200); expect((await send('/showcase/' + id)).status).toBe(404); });
  it('puts the nursery on show once, below the entries of players', async () => { expect(await addExamples(db)).toBe(10); expect(await addExamples(db)).toBe(0); const a = await join('Aiko'); await publish(a, 'Mine'); const { posts } = await (await send('/showcase')).json(); expect(posts).toHaveLength(11); expect(posts[0].name).toBe('Mine'); expect(posts[5]).toMatchObject({ author: 'The nursery', example: true }); });
  it('brings the nursery of an older database up to date, and leaves what players have there alone', async () => {
    // The tree a player holds is one this version cannot open either: it stays as it is all the same.
    const a = await join('Aiko'), b = await join('Ben'), id = await publish(a, 'Mine'), old = new Uint8Array([9, 9, 9]), at = Date.now() - 9e7, row = (n: string) => db.prepare('SELECT * FROM posts WHERE id=?').get(n) as Record<string, unknown> | undefined, all = (t: string) => db.prepare(`SELECT * FROM ${t}`).all();
    await send('/garden/tree-0001', { method: 'PUT', as: a, form: save() }); db.prepare('UPDATE trees SET data=?').run(old); await send(`/showcase/${id}/vote`, { as: b, json: { category: 'trunk', on: true } }); await addExamples(db);
    db.prepare("UPDATE posts SET data=?,image=?,name='Old Name',years=3,created=? WHERE id='nursery-elm'").run(old, jpg, at); db.prepare("INSERT INTO posts SELECT 'nursery-gone',NULL,1,name,caption,species,style,years,grown,image,data,created,0 FROM posts WHERE id='nursery-elm'").run(); await send('/showcase/nursery-elm/report', { as: b, method: 'POST' });
    const still = () => ['users', 'sessions', 'trees', 'votes', 'reports', "posts WHERE example=0 OR id IN ('nursery-maple','nursery-pine')"].map(all), was = still(); expect(was.every((x) => x.length > 0)).toBe(true);
    expect(await addExamples(db)).toBe(2); expect(still()).toEqual(was); expect(row('nursery-gone')).toBeUndefined(); expect(row('nursery-elm')).toMatchObject({ created: at, example: 1, user: null }); expect(row('nursery-elm')!.name).not.toBe('Old Name'); expect(row('nursery-elm')!.years).toBeGreaterThan(3);
    const r = await send('/showcase/nursery-elm/data'); expect((await unpack(new Uint8Array(await r.arrayBuffer()))).d.species).toBe('elm'); expect(await addExamples(db)).toBe(0);
  });
  it('keeps nursery examples out of the voting', async () => { const a = await join('Aiko'), id = await publish(a); db.prepare('UPDATE posts SET example=1,user=NULL WHERE id=?').run(id); expect((await send(`/showcase/${id}/vote`, { as: a, json: { category: 'trunk', on: true } })).status).toBe(403); });
});
