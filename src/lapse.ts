import type { CreateOpts, Req, Res, Snapshot } from './worker/protocol.ts';
import { STEPS_PER_YEAR, jointsOf, type SavedTree } from './sim/tree.ts';
import { nextMark, spacing, valid, type Mark } from './worker/marks.ts';

/** The life of a tree as a row of pictures, from the day it was planted to the tree as it stands now. Several simulations work on it at once, each on a stretch between two waymarks. Where there is time a stretch is grown again, with its seasons. Where there is not, the tree is drawn as it stood at its end. */
export interface Frame { t: number; snap: Snapshot }
interface Worker { ask(m: Req): Promise<Res>; close(): void }
type From = CreateOpts | SavedTree | Uint8Array<ArrayBuffer>;
interface Life { origin: CreateOpts; saved: SavedTree; marks: Mark[]; end: number }
interface Stop { t: number; at: From }
/** The first step of the life that can be shown: planted from seed, handed over as a sapling, or cut from another tree. */
export const rootOf = (s: SavedTree) => s.d.cutting ?? s.d.start * STEPS_PER_YEAR;

/** Where a life begins, its waymarks, and where it ends. */
function stopsOf(o: Life): Stop[] {
  const root = rootOf(o.saved), marks = valid(o.marks, o.saved.log, o.end * STEPS_PER_YEAR - 2), begin = marks.find((m) => m.s === root);
  return [{ t: root ? root / STEPS_PER_YEAR : 0.08, at: o.saved.first ?? begin?.b ?? o.origin }, ...marks.filter((m) => m.s > root + 4).map((m) => ({ t: m.s / STEPS_PER_YEAR, at: m.b as From })), { t: o.end, at: o.saved }];
}
/** Whether two stops lie further apart than waymarks do: what is between them has to be grown again, however long that takes. */
const apart = (a: Stop, b: Stop, years: number) => b.t - a.t > spacing(years) * 1.6 + 0.1;
/** Whether a life lacks waymarks somewhere, as that of a tree from a file does. */
export const bare = (o: Life) => { const s = stopsOf(o); return s.some((b, i) => i > 0 && apart(s[i - 1], b, o.end - s[0].t)); };
/** Grow what lacks waymarks again, unseen, and hand them over on the way. It asks for a quarter of a year at a time and rests in between: rest is told how many milliseconds that took, and answers false to stop. */
export async function lay(o: Life & { hand: Worker; keep: (m: Mark[]) => void; rest: (took: number) => Promise<boolean> }): Promise<void> {
  const s = stopsOf(o), years = o.end - s[0].t; for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i]; if (!apart(a, b, years)) continue; let t0 = performance.now(), t = a.t; const ask = async (m: Req) => { const r = await o.hand.ask(m); if (r.marks?.length) o.keep(r.marks); const now = performance.now(), go = await o.rest(now - t0); t0 = performance.now(); return go; };
    // Past the last waymark of a stretch there is nothing to fetch.
    let last = a.t; for (let n = nextMark(a.t * STEPS_PER_YEAR, years); n < b.t * STEPS_PER_YEAR - 2; n = nextMark(n, years)) last = n / STEPS_PER_YEAR;
    if (!await ask({ k: 'lapseOpen', from: a.at, log: o.saved.log, marks: true })) return; while (t < last - 1e-6) { t = Math.min(last, t + 0.25); if (!await ask({ k: 'lapse', t, end: o.end, blind: true })) return; }
  }
}

/** What this machine needs, in seconds: for a year of growth, for every thousand joints of the tree, for one drawing, and to draw the tree out of one waymark into the next. Learned on the way and kept for the next time. Until a first stretch has been grown there is nothing to go by. */
const pace = { year: 0, draw: 0.25, leap: 0.5 };

export class Reel {
  readonly from: number;
  /** How much of it was grown again, in years, and how much was drawn from waymarks. */
  grown = 0; leapt = 0;
  private stops: Stop[]; private reach: number[]; private rows: Frame[][]; private ended: boolean[]; private job = 0; private i = 0; private shut = false; private bell: (() => void)[] = []; private crew: Worker[]; private fault: unknown = null; private seen = false; private o;
  constructor(o: Life & { seconds: number; crew: Worker[]; keep: (m: Mark[]) => void; /** The time in seconds, where it is not that of the machine: a test sets its own, so that it does not go by how busy the machine is. */ clock?: () => number }) {
    this.o = o; this.crew = o.crew; this.stops = stopsOf(o); this.from = this.stops[0].t; this.reach = this.stops.slice(0, -1).map((s) => s.t);
    this.rows = this.stops.slice(1).map(() => []); this.ended = this.rows.map(() => false); for (const w of o.crew) void this.work(w);
  }
  private ring() { const b = this.bell; this.bell = []; for (const f of b) f(); }
  private wait() { return new Promise<void>((f) => { this.bell.push(f); }); }
  private async work(w: Worker) {
    // The first picture goes before everything else: the other hands start when it is there.
    if (w !== this.crew[0]) while (!this.shut && !this.seen && !this.fault) await this.wait();
    try { while (!this.shut && this.job < this.rows.length) { const j = this.job, k = this.far(j); this.job = k; while (!this.shut && j > this.i + this.crew.length) await this.wait(); if (this.shut) return; await this.stretch(w, j, k); this.ended.fill(true, j, k); this.ring(); } } catch (e) { this.fault = e; this.ring(); }
  }
  private slot(j: number, k: number) { return ((this.stops[k].t - this.stops[j].t) / Math.max(0.01, this.o.end - this.from)) * this.o.seconds; }
  /** Without waymarks a stretch has to be grown, however long that takes. */
  private wild(j: number) { return apart(this.stops[j], this.stops[j + 1], this.o.end - this.from); }
  /** Up to which year nothing is left to grow for want of waymarks. */
  get ready(): number { for (let j = this.i; j < this.rows.length; j++) if (!this.ended[j] && this.wild(j)) return this.reach[j]; return this.o.end; }
  /** Where the stretch that begins at waymark j ends: at the next, or further on when there is no time to draw them all, but never past one that still has to be grown. */
  private far(j: number) { let k = j + 1; if (j && !this.wild(j)) while (k < this.rows.length && k < j + 8 && !this.wild(k) && this.slot(j, k) < pace.leap / this.crew.length) k++; return k; }
  private async stretch(w: Worker, j: number, k: number) {
    const a = this.stops[j], b = this.stops[k], end = this.o.end, years = b.t - a.t, all = Math.max(0.01, end - this.from), slot = this.slot(j, k), last = k === this.rows.length, clock = this.o.clock ?? (() => performance.now() / 1000), begun = clock(), hands = this.crew.length;
    const put = (r: Res, t: number) => { if (r.marks?.length) this.o.keep(r.marks); if (this.shut) return; this.seen = true; this.reach[j] = t; this.rows[j].push({ t, snap: r.snap! }); this.ring(); };
    // What is grown for want of waymarks leaves some for the next time.
    const wild = this.wild(j) && k === j + 1; const open = await w.ask({ k: 'lapseOpen', from: a.at, log: this.o.saved.log, marks: wild }); if (open.marks?.length) this.o.keep(open.marks); if (!j) put(await w.ask({ k: 'lapse', t: a.t, end, first: true }), a.t);
    const year = (pace.year * jointsOf(this.o.saved)) / 1000; let t = a.t; if (wild || (!pace.year ? !j : (year * years + 2 * pace.draw) / hands < slot)) {
      const n = Math.max(2, Math.min(Math.ceil(slot / 0.14), Math.floor((slot * hands - year * years) / pace.draw))); let dt = wild ? Math.min(years / n, 0.5) : years / n; /* so that a picture comes soon, and the pace is learned from it */ this.grown += years;
      while (t < b.t - 1e-6 && !this.shut) {
        const u = t + dt > b.t - dt * 0.3 ? b.t : t + dt, t0 = clock(), r = await w.ask({ k: 'lapse', t: u, end }), took = clock() - t0; if (!last || u < b.t) put(r, u); else if (r.marks?.length) this.o.keep(r.marks);
        // Growing and drawing are not told apart on the way: a picture is taken for a fifth of a second and more on an old tree, the rest was growth.
        const now = Math.max(0.01, took - pace.draw) / (u - t) / Math.max(0.05, r.snap!.vitals.nodes / 1000); pace.year += (now - pace.year) * (pace.year ? 0.35 : 1); if (wild) dt = (Math.min(1.5, Math.max(0.14, took * 1.15 + 0.025)) / this.o.seconds) * all; t = u;
      }
      if (!last) return;
    } else this.leapt += years;
    const t0 = clock(); put(await w.ask({ k: 'lapse', t: b.t, end, leap: b.at as SavedTree }), b.t); pace.draw += (clock() - t0 - pace.draw) * 0.5; if (t === a.t && j) pace.leap += (clock() - begun - pace.leap) * 0.5;
  }
  /** The next picture, or null after the last. */
  async next(): Promise<Frame | null> {
    for (;;) { if (this.fault) throw this.fault; if (this.shut) return null; const f = this.rows[this.i]?.shift(); if (f) return f; if (this.i >= this.rows.length) return null; if (this.ended[this.i]) { this.i++; this.ring(); continue; } await this.wait(); }
  }
  close() { this.shut = true; for (const w of this.crew) w.close(); this.ring(); }
}
