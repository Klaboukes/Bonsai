import type { Req, Res } from './protocol.ts';

/** One simulation thread. Requests are answered in order. */
export class Sim {
  private w = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
  private wait = new Map<number, { ok: (r: Res) => void; no: (e: Error) => void }>();
  private n = 0;
  /** How finely the wood is modelled, as a share. Phones get a coarser tree. */
  static detail = 1;
  constructor() {
    this.w.onmessage = (e: MessageEvent<{ id: number; r?: Res; err?: string }>) => {
      const p = this.wait.get(e.data.id); this.wait.delete(e.data.id);
      if (e.data.err) p?.no(new Error(e.data.err)); else p?.ok(e.data.r!);
    };
    this.w.onerror = (e) => { for (const p of this.wait.values()) p.no(new Error(e.message)); this.wait.clear(); };
  }
  get busy() { return this.wait.size > 0; }
  ask(m: Req): Promise<Res> { const id = ++this.n; return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.w.postMessage({ id, m, detail: Sim.detail }); }); }
  close() { this.w.terminate(); }
}
