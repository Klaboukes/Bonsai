// Shared helpers for the browser checks.
import { chromium } from 'playwright-core';
export const BASE = process.env.BASE ?? 'http://localhost:5173';
export const ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
export const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: ARGS });
export async function open(b, o = {}) {
  const c = await b.newContext({ viewport: { width: 1440, height: 860 }, acceptDownloads: true, ...o }), p = await c.newPage(); p.errs = [];
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/X3595|GPU stall|X4122/.test(m.text())) p.errs.push(m.type() + ' ' + m.text().slice(0, 500)); });
  p.on('pageerror', (e) => p.errs.push('PAGE ' + e.message + (e.stack ?? '').split('\n').slice(0, 3).join(' | ')));
  p.on('response', (r) => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); });
  return p;
}
