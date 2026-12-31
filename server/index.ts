import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { secureHeaders } from 'hono/secure-headers';
import { getConnInfo } from '@hono/node-server/conninfo';
import { unpack } from '../src/sim/codec.ts';
import { addExamples } from './examples.ts';
import { CATEGORIES, MAX_TREES, type CategoryId, type Post } from '../src/shared.ts';

const hashPw = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const PROD = process.env.NODE_ENV === 'production';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const WEEK = 7 * 864e5, SESSION = 60 * 864e5, REPORTS_TO_HIDE = 4;

interface User { id: string; name: string }
type Env = { Variables: { user: User | null } };

export function openDb(file: string): DatabaseSync {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;
  CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS trees(id TEXT NOT NULL, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, meta TEXT NOT NULL, data BLOB NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(user,id));
  CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY, user TEXT REFERENCES users(id) ON DELETE CASCADE, example INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, caption TEXT NOT NULL, species TEXT NOT NULL, style TEXT NOT NULL, years REAL NOT NULL, grown INTEGER NOT NULL, image BLOB NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS votes(post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, category TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(post,user,category));
  CREATE TABLE IF NOT EXISTS reports(post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL, PRIMARY KEY(post,user));
  CREATE INDEX IF NOT EXISTS posts_created ON posts(created); CREATE INDEX IF NOT EXISTS votes_cat ON votes(category,post);`);
  return db;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const body = async (c: Context): Promise<Record<string, unknown>> => { try { const j = await c.req.json(); return j && typeof j === 'object' ? (j as Record<string, unknown>) : {}; } catch { return {}; } };
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Fixed-window limiter, enough for a single server. */
function limiter() {
  const m = new Map<string, { n: number; t: number }>();
  return (key: string, max: number, ms: number) => {
    const now = Date.now(); if (m.size > 5000) for (const [k, v] of m) if (v.t < now) m.delete(k);
    const e = m.get(key); if (!e || e.t < now) { m.set(key, { n: 1, t: now + ms }); return true; } return ++e.n <= max;
  };
}

export function createApp(db: DatabaseSync) {
  const app = new Hono<Env>(), allow = limiter();
  const ip = (c: Context) => { if (TRUST_PROXY) { const f = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim(); if (f) return f; } try { return getConnInfo(c).remote.address ?? 'local'; } catch { return 'local'; } };
  const fail = (c: Context, code: 400 | 401 | 403 | 404 | 409 | 413 | 429, msg: string) => c.json({ error: msg }, code);

  app.use(secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'blob:', 'data:'], styleSrc: ["'self'", "'unsafe-inline'"], workerSrc: ["'self'", 'blob:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'self'"], baseUri: ["'self'"] } }));
  app.use('/api/*', bodyLimit({ maxSize: 4e6, onError: (c) => fail(c, 413, 'That is too large to send.') }));
  app.use('/api/*', async (c, next) => {
    // Browsers always attach Origin to cross-site writes; refuse any that is not ours.
    if (c.req.method !== 'GET') { const o = c.req.header('origin'); if (o) { const h = c.req.header('x-forwarded-host') ?? c.req.header('host'); const oh = URL.canParse(o) ? new URL(o) : null; if (!oh || (oh.host !== h && !(!PROD && oh.hostname === 'localhost'))) return fail(c, 403, 'Request refused.'); } if (!allow('w' + ip(c), 240, 60e3)) return fail(c, 429, 'Too many requests. Wait a minute.'); }
    const t = getCookie(c, 'bonsai'); let u: User | null = null;
    if (t) u = (db.prepare('SELECT u.id, u.name FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND s.expires>?').get(sha(t), Date.now()) as unknown as User) ?? null;
    c.set('user', u); await next(); c.header('Cache-Control', c.res.headers.get('Cache-Control') ?? 'no-store');
  });
  const login = (c: Context, id: string) => { const t = randomBytes(32).toString('base64url'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), id, Date.now() + SESSION); db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()); setCookie(c, 'bonsai', t, { httpOnly: true, sameSite: 'Lax', secure: PROD, path: '/', maxAge: SESSION / 1000 }); };

  /* accounts */
  app.get('/api/me', (c) => c.json({ user: c.get('user')?.name ?? null }));
  app.post('/api/signup', async (c) => {
    if (!allow('s' + ip(c), 8, 36e5)) return fail(c, 429, 'Too many new accounts from here. Try again later.');
    const b = await body(c); const name = clean(b.name, 24), pw = String(b.password ?? '');
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,22}[\p{L}\p{N}]$/u.test(name)) return fail(c, 400, 'Choose a name of 3 to 24 letters, numbers, spaces, dots or dashes.');
    if (pw.length < 8 || pw.length > 200) return fail(c, 400, 'Use a password of at least 8 characters.');
    const salt = randomBytes(16), id = randomUUID(), h = await hashPw(pw, salt, 64);
    try { db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, name, salt.toString('hex') + ':' + h.toString('hex'), Date.now()); } catch { return fail(c, 409, 'That name is taken.'); }
    login(c, id); return c.json({ user: name });
  });
  app.post('/api/login', async (c) => {
    const b = await body(c); const name = clean(b.name, 24);
    if (!allow('l' + ip(c), 30, 9e5) || !allow('n' + name.toLowerCase(), 12, 9e5)) return fail(c, 429, 'Too many attempts. Wait fifteen minutes.');
    const u = db.prepare('SELECT id,name,pass FROM users WHERE name=?').get(name) as { id: string; name: string; pass: string } | undefined;
    const [s, h] = (u?.pass ?? '00'.repeat(16) + ':' + '00'.repeat(64)).split(':'); const got = await hashPw(String(b.password ?? '').slice(0, 200), Buffer.from(s, 'hex'), 64);
    if (!timingSafeEqual(got, Buffer.from(h, 'hex')) || !u) return fail(c, 401, 'That name and password do not match.');
    login(c, u.id); return c.json({ user: u.name });
  });
  app.post('/api/logout', (c) => { const t = getCookie(c, 'bonsai'); if (t) db.prepare('DELETE FROM sessions WHERE token=?').run(sha(t)); deleteCookie(c, 'bonsai', { path: '/' }); return c.json({ ok: true }); });

  /* garden */
  const need = async (c: Context<Env>, next: () => Promise<void>) => { if (!c.get('user')) return fail(c, 401, 'Sign in first.'); await next(); };
  app.use('/api/garden', need); app.use('/api/garden/*', need);
  app.get('/api/garden', (c) => c.json({ trees: (db.prepare('SELECT id,meta,rev,updated FROM trees WHERE user=?').all(c.get('user')!.id) as { id: string; meta: string; rev: number; updated: number }[]).map((r) => ({ ...JSON.parse(r.meta), id: r.id, rev: r.rev, updated: r.updated })) }));
  app.get('/api/garden/:id', (c) => { const r = db.prepare('SELECT data FROM trees WHERE user=? AND id=?').get(c.get('user')!.id, (c.req.param('id') ?? '')) as { data: Uint8Array<ArrayBuffer> } | undefined; return r ? c.body(r.data, 200, { 'Content-Type': 'application/octet-stream' }) : fail(c, 404, 'No such tree.'); });
  app.put('/api/garden/:id', async (c) => {
    const id = (c.req.param('id') ?? ''), u = c.get('user')!.id; if (!/^[\w-]{8,40}$/.test(id)) return fail(c, 400, 'Bad tree id.');
    const f = await c.req.formData().catch(() => null), meta = String(f?.get('meta') ?? ''), file = f?.get('data'); if (!(file instanceof File) || meta.length > 4000) return fail(c, 400, 'Incomplete save.');
    let m: unknown; const data = new Uint8Array(await file.arrayBuffer()); try { m = JSON.parse(meta); await unpack(data); } catch { return fail(c, 400, 'The saved tree is damaged.'); }
    const old = db.prepare('SELECT rev FROM trees WHERE user=? AND id=?').get(u, id) as { rev: number } | undefined, base = Number(f!.get('rev') ?? 0);
    if (old && old.rev !== base) return c.json({ error: 'A newer copy of this tree was saved elsewhere.', rev: old.rev }, 409);
    if (!old && (db.prepare('SELECT count(*) n FROM trees WHERE user=?').get(u) as { n: number }).n >= MAX_TREES) return fail(c, 409, `A garden holds ${MAX_TREES} trees.`);
    const rev = (old?.rev ?? 0) + 1; db.prepare('INSERT INTO trees VALUES(?,?,?,?,?,?) ON CONFLICT(user,id) DO UPDATE SET meta=excluded.meta,data=excluded.data,rev=excluded.rev,updated=excluded.updated').run(id, u, JSON.stringify(m), data, rev, Date.now()); return c.json({ rev });
  });
  app.delete('/api/garden/:id', (c) => { db.prepare('DELETE FROM trees WHERE user=? AND id=?').run(c.get('user')!.id, (c.req.param('id') ?? '')); return c.json({ ok: true }); });

  /* showcase */
  const COLS = 'p.id,p.name,p.caption,p.species,p.style,p.years,p.grown,p.example,p.user,p.created,u.name author';
  type Row = Omit<Post, 'mine' | 'votes' | 'voted' | 'total' | 'example'> & { user: string | null; example: number };
  const shape = (r: Row, me: User | null): Post => {
    const votes = Object.fromEntries(CATEGORIES.map((k) => [k.id, 0])) as Record<CategoryId, number>; let total = 0;
    for (const v of db.prepare('SELECT category,count(*) n FROM votes WHERE post=? GROUP BY category').all(r.id) as { category: CategoryId; n: number }[]) { votes[v.category] = v.n; total += v.n; }
    const voted = me ? (db.prepare('SELECT category FROM votes WHERE post=? AND user=?').all(r.id, me.id) as { category: CategoryId }[]).map((v) => v.category) : [];
    const { user, ...rest } = r; return { ...rest, author: r.author ?? 'The nursery', example: !!r.example, mine: !!me && me.id === user, votes, voted, total };
  };
  app.get('/api/showcase', (c) => {
    const q = c.req.query(), cat = CATEGORIES.find((k) => k.id === q.category)?.id, page = Math.max(0, Math.min(500, Math.floor(Number(q.page) || 0))), per = 18;
    const since = q.period === 'week' ? Date.now() - WEEK : q.period === 'month' ? Date.now() - 30 * 864e5 : 0;
    const args: (string | number)[] = [], where = ['p.hidden=0']; if (q.species) { where.push('p.species=?'); args.push(q.species.slice(0, 20)); }
    const rank = q.sort !== 'new'; let sql: string;
    if (rank) sql = `SELECT ${COLS},(SELECT count(*) FROM votes v WHERE v.post=p.id AND v.created>? ${cat ? 'AND v.category=?' : ''}) score FROM posts p LEFT JOIN users u ON u.id=p.user WHERE ${where.join(' AND ')} ORDER BY p.example ASC, score DESC, p.created DESC LIMIT ? OFFSET ?`;
    else sql = `SELECT ${COLS} FROM posts p LEFT JOIN users u ON u.id=p.user WHERE ${where.join(' AND ')} ORDER BY p.example ASC, p.created DESC LIMIT ? OFFSET ?`;
    const rows = db.prepare(sql).all(...(rank ? [since, ...(cat ? [cat] : [])] : []), ...args, per + 1, page * per) as unknown as (Row & { score?: number })[];
    return c.json({ posts: rows.slice(0, per).map(({ score, ...r }) => { void score; return shape(r as Row, c.get('user')); }), more: rows.length > per });
  });
  const visible = (id: string, me: User | null) => { const r = db.prepare(`SELECT ${COLS},p.hidden FROM posts p LEFT JOIN users u ON u.id=p.user WHERE p.id=?`).get(id) as (Row & { hidden: number }) | undefined; if (!r || (r.hidden && r.user !== me?.id)) return null; const { hidden, ...x } = r; void hidden; return x as Row; };
  app.get('/api/showcase/:id', (c) => { const r = visible((c.req.param('id') ?? ''), c.get('user')); return r ? c.json(shape(r, c.get('user'))) : fail(c, 404, 'This tree is no longer on show.'); });
  for (const [kind, type] of [['image', 'image/jpeg'], ['data', 'application/octet-stream']] as const)
    app.get(`/api/showcase/:id/${kind}`, (c) => { const p = visible((c.req.param('id') ?? ''), c.get('user')); if (!p) return fail(c, 404, 'Not found.'); const r = db.prepare(`SELECT ${kind} b FROM posts WHERE id=?`).get((c.req.param('id') ?? '')) as { b: Uint8Array<ArrayBuffer> }; return c.body(r.b, 200, { 'Content-Type': type, 'Cache-Control': `public, max-age=${p.example ? 300 : 86400}` }); }); // A nursery tree can be another one after the next start.
  app.post('/api/showcase', need, async (c) => {
    const u = c.get('user')!; if (!allow('p' + u.id, 12, 864e5)) return fail(c, 429, 'That is enough entries for one day.');
    const f = await c.req.formData().catch(() => null), img = f?.get('image'), dat = f?.get('data'); if (!(img instanceof File) || !(dat instanceof File)) return fail(c, 400, 'A photograph and a tree are needed.');
    const name = clean(f!.get('name'), 40), caption = clean(f!.get('caption'), 240); if (!name) return fail(c, 400, 'Give the tree a name.');
    const ib = new Uint8Array(await img.arrayBuffer()), db0 = new Uint8Array(await dat.arrayBuffer()); if (ib.length > 1.5e6 || ib[0] !== 0xff || ib[1] !== 0xd8 || ib[2] !== 0xff) return fail(c, 400, 'The photograph could not be read.');
    let s; try { s = await unpack(db0); } catch { return fail(c, 400, 'The tree data is damaged.'); }
    const id = randomUUID(); db.prepare('INSERT INTO posts(id,user,example,name,caption,species,style,years,grown,image,data,created) VALUES(?,?,0,?,?,?,?,?,?,?,?,?)').run(id, u.id, name, caption, s.d.species, s.d.aim, s.d.step / 48, Math.round(s.d.durationMs), ib, db0, Date.now()); return c.json({ id });
  });
  app.post('/api/showcase/:id/vote', need, async (c) => {
    const u = c.get('user')!, id = (c.req.param('id') ?? ''), b = await body(c), cat = CATEGORIES.find((k) => k.id === b.category); const r = visible(id, u);
    if (!r || !cat) return fail(c, 404, 'This tree is no longer on show.'); if (r.user === u.id) return fail(c, 403, 'You cannot vote for your own tree.'); if (r.example) return fail(c, 403, 'Nursery examples do not take part in the voting.');
    if (b.on) db.prepare('INSERT OR IGNORE INTO votes VALUES(?,?,?,?)').run(id, u.id, cat.id, Date.now()); else db.prepare('DELETE FROM votes WHERE post=? AND user=? AND category=?').run(id, u.id, cat.id); return c.json(shape(r, u));
  });
  app.post('/api/showcase/:id/report', need, (c) => {
    const id = (c.req.param('id') ?? ''), u = c.get('user')!; if (!visible(id, u)) return fail(c, 404, 'Not found.'); db.prepare('INSERT OR IGNORE INTO reports VALUES(?,?,?)').run(id, u.id, Date.now());
    if ((db.prepare('SELECT count(*) n FROM reports WHERE post=?').get(id) as { n: number }).n >= REPORTS_TO_HIDE) db.prepare('UPDATE posts SET hidden=1 WHERE id=? AND example=0').run(id); return c.json({ ok: true });
  });
  app.delete('/api/showcase/:id', need, (c) => { const r = db.prepare('DELETE FROM posts WHERE id=? AND user=?').run((c.req.param('id') ?? ''), c.get('user')!.id); return r.changes ? c.json({ ok: true }) : fail(c, 404, 'Not found.'); });
  app.all('/api/*', (c) => fail(c, 404, 'Not found.'));

  const dist = path.join(import.meta.dirname, '..', 'dist');
  if (existsSync(dist)) { const root = path.relative(process.cwd(), dist) || '.'; app.use('/assets/*', async (c, next) => { await next(); if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable'); }); app.use('*', serveStatic({ root })); app.get('*', serveStatic({ root, path: 'index.html' })); }
  return app;
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8787), file = process.env.BONSAI_DB ?? path.join(import.meta.dirname, '..', 'data', 'bonsai.db');
  const db = openDb(file);
  // The gardens of players do not wait for the nursery.
  await addExamples(db).catch((e) => console.error('The nursery trees could not be brought up to date.', e));
  serve({ fetch: createApp(db).fetch, port }, () => console.log(`Bonsai is listening on http://localhost:${port}`));
}
