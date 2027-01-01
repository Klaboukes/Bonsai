import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KEPT, ROOT, closure, codeOf, hash, heard, MACHINE, sweep, using } from '../scripts/lib-kept.ts';

/** Before the first test: read all code that has a say in how a tree grows, for tests/kept.ts. Read once for the whole run, since the tests go on with what was read first when a file is written meanwhile. */
export default function () {
  delete process.env.KEPT_CODE; if (!KEPT) return; const { files, loose } = closure(join(ROOT, 'tests/kept.ts'), join(ROOT, 'tests/setup.ts')); if (loose.length) return;
  const code = codeOf(files), src = files.filter((f) => f.startsWith(join(ROOT, 'src'))); code.hash = hash(code.hash, heard(src.map((f) => readFileSync(f, 'utf8')).join('\n'), process.env)); process.env.KEPT_CODE = JSON.stringify(code); sweep(); using(join(KEPT, 'trees', hash(code.hash, MACHINE).slice(0, 24)));
}
