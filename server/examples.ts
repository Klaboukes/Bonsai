import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { unpack } from '../src/sim/codec.ts';

/** Puts the nursery's own trees on show, marked as examples, and brings those an older database holds up to date with the files. A tree that changed keeps its id, its place and its date, so links to it go on working. One that is no longer in the list goes. Entries of players are not looked at. Returns how many were put in, changed or taken out. */
export async function addExamples(db: DatabaseSync, dir = path.join(import.meta.dirname, 'examples')): Promise<number> {
  const file = path.join(dir, 'list.json'); if (!existsSync(file)) return 0;
  const list = JSON.parse(readFileSync(file, 'utf8')) as { id: string; name: string; caption: string }[], held = db.prepare('SELECT name,caption,image,data FROM posts WHERE id=? AND example=1'), rows: (string | number | Uint8Array)[][] = [];
  for (const [k, e] of list.entries()) {
    const image = readFileSync(path.join(dir, e.id + '.jpg')), data = readFileSync(path.join(dir, e.id + '.bonsai')), was = held.get('nursery-' + e.id) as { name: string; caption: string; image: Uint8Array; data: Uint8Array } | undefined;
    if (was && was.name === e.name && was.caption === e.caption && image.equals(was.image) && data.equals(was.data)) continue;
    const s = await unpack(new Uint8Array(data)); rows.push(['nursery-' + e.id, e.name, e.caption, s.d.species, s.d.aim, s.d.step / 48, Math.round(s.d.durationMs), image, data, Date.now() - k * 1000]);
  }
  const keep = new Set(list.map((e) => 'nursery-' + e.id)), gone = (db.prepare("SELECT id FROM posts WHERE example=1 AND user IS NULL AND id LIKE 'nursery-%'").all() as { id: string }[]).filter((r) => !keep.has(r.id)); if (!rows.length && !gone.length) return 0;
  db.exec('BEGIN');
  try {
    const put = db.prepare('INSERT INTO posts(id,user,example,name,caption,species,style,years,grown,image,data,created) VALUES(?,NULL,1,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,caption=excluded.caption,species=excluded.species,style=excluded.style,years=excluded.years,grown=excluded.grown,image=excluded.image,data=excluded.data');
    for (const r of rows) put.run(...r); for (const r of gone) db.prepare('DELETE FROM posts WHERE id=?').run(r.id); db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return rows.length + gone.length;
}
