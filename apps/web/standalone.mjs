// Produce a self-contained, network-isolated local trial. Production still uses
// the regular Vite build, BrowserRouter, workers and service worker.
import { build } from 'vite';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

import pkg from '../../package.json' with { type: 'json' };
const { version } = pkg;

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const icon = 'data:image/png;base64,' + (await readFile('public/icon-192.png')).toString('base64');
const wasm = (await readFile('public/sql-wasm-browser.wasm')).toString('base64');
const result = await build({
  configFile: false,
  publicDir: false,
  envDir: false,
  resolve: { alias: { '@': resolve('src') } },
  define: {
    __CARBON_TRIAL_WASM__: JSON.stringify(wasm),
    __APP_VERSION__: JSON.stringify(version),
    __GIT_HASH__: JSON.stringify('offline trial'),
  },
  plugins: [
    {
      name: 'carbon-offline',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'virtual:pwa-register') return '\0' + id;
      },
      load(id) {
        if (id === '\0virtual:pwa-register') return 'export function registerSW() {}';
      },
      transform(src, id) {
        if (id.includes('/src/') && id.endsWith('.tsx'))
          return src.replaceAll('/icon-192.png', icon);
      },
    },
    react(),
    tailwindcss(),
  ],
  build: {
    write: false,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: {
      input: resolve('src/boot.tsx'),
      output: { codeSplitting: false, format: 'es' },
    },
  },
});
const parts = result.output;
const script = parts.find((p) => p.isEntry).code;
const css = parts.find((p) => p.fileName.endsWith('.css')).source;
if (!script.includes(wasm.slice(0, 128)) || script.includes('import(' + '"/assets/'))
  throw Error('Standalone assets missing');
if (!css || !script.includes('carbon_trial_meta')) throw Error('Incomplete standalone build');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src blob: data:; font-src data:">
<link rel="icon" href="${icon}"><title>Carbon ${version} · Offline trial</title>
<style>${css}</style></head><body><div id="root">Opening Carbon…</div>
<script type="module">${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await mkdir('out', { recursive: true });
await writeFile('out/Carbon-' + version + '.html', html);
