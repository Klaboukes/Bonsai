import type { ComponentChildren, JSX, RefObject } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useId, useMemo, useRef } from 'preact/hooks';
import { noise3 } from '../sim/math.ts';
import { here, url } from '../site.ts';
import { Icon } from './icons.tsx';

/* ---------- routing ---------- */
export const path = signal(here());
export function go(to: string, replace = false) { if (to === path.value) return; history[replace ? 'replaceState' : 'pushState'](null, '', url(to)); path.value = here(); window.scrollTo(0, 0); }
window.addEventListener('popstate', () => { path.value = here(); });
export const Link = ({ to, children, ...p }: { to: string; children: ComponentChildren; class?: string; 'aria-label'?: string; 'aria-current'?: 'page'; 'data-tip'?: string }) =>
  <a href={url(to)} {...p} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to); }}>{children}</a>;

export const SEASON_COLORS = ['#a9bccb', '#a8c169', '#5f9150', '#dd7a3a'];
export const seasonIndex = (p: number) => (p < 0.17 || p > 0.92 ? 0 : p < 0.4 ? 1 : p < 0.7 ? 2 : 3);

/** A cut trunk: one ring for every year, the current year still open and coloured by its season. */
export function Rings({ years, phase, size = 64, seed = 1 }: { years: number; phase: number; size?: number; seed?: number }) {
  const n = Math.max(0, Math.min(400, Math.floor(years)));
  const done = useMemo(() => {
    const out: string[] = [];
    const gap = Math.max(size < 100 && n > 12 ? 2 : 1, Math.ceil(n / (size < 100 ? 16 : 32))); for (let k = gap; k <= n; k += gap) { const r = (k / (n + 1.6)) * 44; let d = ''; for (let i = 0; i <= 40; i++) { const a = (i / 40) * 6.2832, w = r * (1 + 0.09 * noise3(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3, k * 0.13)); d += `${i ? 'L' : 'M'}${(50 + Math.cos(a) * w).toFixed(1)} ${(50 + Math.sin(a) * w).toFixed(1)}`; } out.push(d + 'Z'); }
    return out;
  }, [n, seed]);
  const f = years - Math.floor(years), a = Math.min(0.999, f) * Math.PI * 2 - Math.PI / 2, big = f > 0.5 ? 1 : 0;
  return <svg class="rings" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    {done.map((d, i) => <path d={d} fill="none" stroke="currentColor" stroke-width={i % 3 ? 0.9 : 1.5} opacity={0.32 + 0.3 * (i / Math.max(1, n))} />)}
    <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="1" opacity=".16" />
    <path d={`M50 4A46 46 0 ${big} 1 ${50 + 46 * Math.cos(a)} ${50 + 46 * Math.sin(a)}`} fill="none" stroke={SEASON_COLORS[seasonIndex(phase)]} stroke-width="4" stroke-linecap="round" />
  </svg>;
}

export function Button({ kind = 'plain', icon, children, ...p }: { kind?: 'main' | 'plain' | 'quiet' | 'danger'; icon?: string; children?: ComponentChildren } & JSX.IntrinsicElements['button']) {
  return <button type="button" {...p} class={`btn ${kind} ${p.class ?? ''}`}>{icon && <Icon n={icon} s={18} />}{children && <span>{children}</span>}</button>;
}
export function IconButton({ icon, label, on, ...p }: { icon: string; label: string; on?: boolean } & JSX.IntrinsicElements['button']) {
  return <button type="button" {...p} class={`iconbtn ${on ? 'on' : ''}`} aria-label={label} aria-pressed={on} data-tip={label}><Icon n={icon} /></button>;
}
export function Choice<T extends string | number>({ label, options, value, set }: { label: string; options: { id: T; name: string }[]; value: T; set: (v: T) => void }) {
  const n = useId();
  return <fieldset class="choice"><legend>{label}</legend><div>{options.map((o) => <label class={o.id === value ? 'on' : ''}><input type="radio" name={n} checked={o.id === value} onChange={() => set(o.id)} />{o.name}</label>)}</div></fieldset>;
}
export function Range({ label, value, min, max, step, set, show }: { label: string; value: number; min: number; max: number; step: number; set: (v: number) => void; show?: string }) {
  return <label class="range"><span>{label}{show && <b>{show}</b>}</span><input type="range" min={min} max={max} step={step} value={value} style={{ '--f': `${((value - min) / (max - min)) * 100}%` }} onInput={(e) => set(Number(e.currentTarget.value))} /></label>;
}
export function Toggle({ label, note, value, set }: { label: string; note?: string; value: boolean; set: (v: boolean) => void }) {
  return <label class="toggle"><span>{label}{note && <small>{note}</small>}</span><input type="checkbox" role="switch" checked={value} onChange={(e) => set(e.currentTarget.checked)} /><i /></label>;
}

/** A small either-or, on one line. */
export function Seg<T extends string>({ label, options, value, set }: { label: string; options: { id: T; name: string }[]; value: T; set: (v: T) => void }) {
  const n = useId();
  return <div class="seg" role="radiogroup" aria-label={label}>{options.map((o) => <label class={o.id === value ? 'on' : ''}><input type="radio" name={n} checked={o.id === value} onChange={() => set(o.id)} />{o.name}</label>)}</div>;
}
/** Close something opened from a button: on Escape, or on a press anywhere outside `inside`. */
export function useDismiss(open: boolean, inside: RefObject<HTMLElement | null>, close: () => void) {
  const f = useRef(close); f.current = close;
  useEffect(() => {
    if (!open) return;
    const press = (e: PointerEvent) => { if (!inside.current?.contains(e.target as Node)) f.current(); };
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopImmediatePropagation(); const b = inside.current?.querySelector<HTMLElement>('[aria-expanded=true]'); f.current(); b?.focus(); };
    document.addEventListener('pointerdown', press, true); window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', press, true); window.removeEventListener('keydown', key, true); };
  }, [open]);
}

/** Native dialog, so focus and Escape behave. */
export function Dialog({ title, close, children, wide }: { title: string; close: () => void; children: ComponentChildren; wide?: boolean }) {
  const r = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = r.current!; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={r} class={wide ? 'wide' : ''} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); close(); }} onMouseDown={(e) => { if (e.target === r.current) close(); }}>
    <div class="dlg"><header><h2 id={id}>{title}</h2><IconButton icon="close" label="Close" onClick={close} /></header>{children}</div>
  </dialog>;
}
