// Starts the API and the Vite dev server together.
import { spawn } from 'node:child_process';
const run = (a) => spawn(process.execPath, a, { stdio: 'inherit' });
const kids = [run(['--watch', 'server/index.ts']), run(['node_modules/vite/bin/vite.js'])];
const stop = () => { for (const k of kids) k.kill(); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); for (const k of kids) k.on('exit', stop);
