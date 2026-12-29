import { type Cells, levels } from './sim/coarse.ts';

/** Puts the cells of a tree in order for the painter, beside the worker that grows it: for an old tree this takes the better part of a second, and the tree need not wait for it. */
self.onmessage = (e: MessageEvent<Cells[]>) => { const l = levels(e.data); (self as unknown as Worker).postMessage(l, [l.cells, l.parts.buffer]); };
