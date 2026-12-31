// node scripts/size.ts [species,species] [ages, as 40,60,80,100,130] [seeds, as 3,42]   How large a tree is when it is packed, and what makes it so. One tree after the other, a line for every age as it comes. A life of 130 years takes ten minutes and more: run species side by side by hand.
// kB: packed. raw: before it is packed, against the 64 MB that unpack() takes. head, joints, rings, sheet: what each part comes to packed by itself. n: joints, winters: the rings of all of them together, cells: the points of the sheet, of which unpackSkin() takes 200000. REFUSED: unpack() does not take it, so it goes into no file and to no server; it is not followed any further.
// KEEP=0 leaves the keeper out and grows a tree that only has its caretaker. LIVING=0 grows without the sheet. OUT=dir keeps the packed trees there, and goes on from those it finds.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Tree, K } from '../src/sim/tree.ts';
import { pack, unpack } from '../src/sim/codec.ts';
import type { SpeciesId } from '../src/sim/species.ts';

const [spp = 'all', ages = '40,60,80,100,130', seeds = '3,42'] = process.argv.slice(2), list = spp === 'all' ? ['juniper', 'pine', 'maple', 'elm', 'ficus', 'azalea', 'cherry', 'larch'] : spp.split(','), keep = process.env.KEEP !== '0', out = process.env.OUT; if (out) mkdirSync(out, { recursive: true });
for (const sp of list) for (const seed of seeds.split(',')) {
  const make = () => Tree.create({ species: sp as SpeciesId, style: 'informal', seed: +seed, start: 'seed', durationMs: 36e5, relaxed: true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 }, ...(process.env.LIVING ? { sheet: process.env.LIVING !== '0' } : {}) });
  let t = make(); t.keeper = keep; const t0 = performance.now();
  for (const age of ages.split(',').map(Number)) {
    const file = out && `${out}/${sp}-${seed}-${age}${keep ? '' : '-wild'}.bonsai`; if (file && existsSync(file)) { t = Tree.load(await unpack(new Uint8Array(readFileSync(file)))); t.keeper = keep; } else t.advanceTo(age);
    const s = t.save(), b = await pack(s), raw = gunzipSync(b), h = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true) + 4, a = h + s.n.byteLength, r = a + s.r.byteLength, kb = (x: Uint8Array) => (gzipSync(x).length / 1e3).toFixed(0).padStart(4), no = await unpack(b).then(() => '', (e) => `, REFUSED: ${e.message}`); if (file && !no) writeFileSync(file, b);
    console.log(`${sp.padEnd(7)} ${seed.padStart(2)} ${String(age).padStart(3)}: ${(b.length / 1e3).toFixed(0).padStart(4)} kB, raw ${(raw.length / 1e6).toFixed(1).padStart(4)} MB | head ${kb(raw.subarray(0, h))} joints ${kb(raw.subarray(h, a))} rings ${kb(raw.subarray(a, r))} sheet ${kb(raw.subarray(r))} | n ${t.nodes.length} winters ${s.r.length / K} cells ${t.skin?.s.nv ?? 0} log ${s.log.length}${t.dead ? ' dead' : ''}${no} | ${((performance.now() - t0) / 1000).toFixed(0)} s`); if (no) break;
  }
}
