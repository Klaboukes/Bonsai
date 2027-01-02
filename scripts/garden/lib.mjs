// Opens the lab and puts the garden into it. The lab runs in the development server (BASE for another address).
import { writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { BASE, launch } from '../lib-browser.mjs';
export const save = (f, r) => writeFileSync(f, Buffer.from(r.split(',')[1], 'base64'));
// without the line to the server, so that the page does not reload when somebody edits the project meanwhile
export async function lab(q, w = 200, h = 160, files = ['garden.js']) { const b = await launch(), p = await b.newPage({ viewport: { width: w, height: h } }); p.setDefaultTimeout(600000); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && !/404|WebSocket|vite/.test(m.text()) && console.log(m.text().slice(0, 900))); await p.addInitScript(() => { window.WebSocket = class { addEventListener() {} send() {} close() {} }; }); await p.goto(`${BASE}/lab.html?freeze=1&${q}`); await p.waitForFunction('window.lab'); for (const f of files) await p.addScriptTag({ path: join(import.meta.dirname, f) }); return [b, p]; }
