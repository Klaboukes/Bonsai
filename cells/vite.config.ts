import { defineConfig } from 'vite';

// The experiment stands on its own: `npx vite cells` from the project folder, or `npx vite build cells`.
export default defineConfig({ root: import.meta.dirname, base: './', server: { fs: { strict: false }, port: 5190, strictPort: true }, worker: { format: 'es' }, build: { target: 'es2022', outDir: 'dist' } });
