import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { unpack } from '../src/sim/codec.ts';

/** Puts the nursery's own trees on show in a new database, marked as examples. */
export async function addExamples(db: DatabaseSync, dir = path.join(import.meta.dirname, 'examples')): Promise<number> {
  const list = path.join(dir, 'list.json');
  if (!existsSync(list) || (db.prepare('SELECT count(*) n FROM posts WHERE example=1').get() as { n: number }).n > 0) return 0;
  let k = 0;
  for (const e of JSON.parse(readFileSync(list, 'utf8')) as { id: string; name: string; caption: string }[]) {
    const image = new Uint8Array(readFileSync(path.join(dir, e.id + '.jpg'))), data = new Uint8Array(readFileSync(path.join(dir, e.id + '.bonsai'))), s = await unpack(data);
    db.prepare('INSERT INTO posts(id,user,example,name,caption,species,style,years,grown,image,data,created) VALUES(?,NULL,1,?,?,?,?,?,?,?,?,?)').run('nursery-' + e.id, e.name, e.caption, s.d.species, s.d.style, s.d.step / 48, Math.round(s.d.durationMs), image, data, Date.now() - k++ * 1000);
  }
  return k;
}
