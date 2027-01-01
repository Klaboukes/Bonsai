// What the count-*.ts scripts share. Each of them asks one thing of one tree and prints a line of JSON, so that `scripts/batch.ts` can run it on forty seeds. SIM another copy of the sim, LIVING=0 without the sheet, UNITS=0 water in shares.
const env = process.env;
export const sim = await import((env.SIM ?? new URL('../src/sim', import.meta.url).href) + '/tree.ts') as typeof import('../src/sim/tree.ts');
export const at = (y: number, ph: number) => y + ph - sim.phaseOf(0), R = (n: { area: number }) => Math.sqrt(n.area / Math.PI), f3 = (x: number) => +x.toFixed(3);
export const plant = (species: string, seed: number, o: { start?: 'seed' | 'sapling'; keeper?: boolean; relaxed?: boolean } = {}) => { const t = sim.Tree.create({ species: species as 'elm', style: 'informal', seed, start: o.start ?? 'sapling', durationMs: 36e5, relaxed: o.relaxed ?? true, pot: { shape: 'oval', glaze: 'tokoname', size: 1 }, ...(env.LIVING === '0' ? { sheet: false } : {}), ...(env.UNITS === '0' ? { units: false } : {}) }); t.keeper = !!o.keeper; return t; };
export const copy = (t: any): any => sim.Tree.load(structuredClone(t.save()));
