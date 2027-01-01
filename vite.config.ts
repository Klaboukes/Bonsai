/// <reference types="vitest/config" />
import { copyFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// `--mode pages` builds the copy for GitHub Pages: no server, and in a folder named after the repository.
export default defineConfig(async ({ mode }) => {
  const pages = mode === 'pages', sequencer = mode === 'test' ? await order() : undefined;
  return {
    base: process.env.BASE_PATH ?? (pages ? '/Bonsai/' : '/'),
    define: { 'import.meta.env.VITE_ONLINE': JSON.stringify(process.env.VITE_ONLINE ?? (pages ? 'off' : 'on')) },
    // GitHub Pages serves garden.html at /garden, and 404.html for addresses it does not know, such as one tree.
    plugins: pages ? [{ name: 'pages', apply: 'build', writeBundle: ({ dir }) => { for (const p of ['garden', 'plant', 'handbook', '404']) copyFileSync(`${dir}/index.html`, `${dir}/${p}.html`); } }] : [],
    server: { port: 5173, strictPort: true, proxy: { '/api': process.env.API ?? 'http://localhost:8787' } },
    worker: { format: 'es' },
    test: { setupFiles: ['tests/setup.ts'], globalSetup: ['tests/keep.ts'], sequence: { sequencer } },
    build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1600, outDir: pages ? 'dist-pages' : 'dist' },
  };
});

/** The surgeries take longest and begin first, or a whole run waits for one of them at the end. Where there is no earlier run to go by, the largest file goes first, and theirs are a few lines. */
async function order() {
  const { BaseSequencer } = await import('vitest/node'), last = (f: string) => ['/surgery-old', '/surgery-repotted', '/surgery-'].findIndex((x) => f.includes(x)) & 3;
  return class extends BaseSequencer { override async sort(files: Parameters<BaseSequencer['sort']>[0]) { return (await super.sort(files)).sort((a, b) => last(a.moduleId) - last(b.moduleId)); } };
}
