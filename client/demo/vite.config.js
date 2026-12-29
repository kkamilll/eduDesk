// Buduje demo na GitHub Pages do katalogu dist-demo/. Uruchom: npm run build:demo
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Prawdziwa ścieżka: w Windows terminal otwarty na "c:\" zamiast "C:\" wczytywałby ten sam moduł dwa razy.
export const demoDir = fs.realpathSync.native(import.meta.dirname);
const shim = (name) => path.join(demoDir, 'shims', `${name}.js`);
const SHIMS = {
  'node:crypto': 'crypto', 'node:fs': 'fs', 'node:path': 'path', 'node:url': 'path', 'node:sqlite': 'sqlite', 'node:util': 'util', express: 'express',
  helmet: 'middleware', 'cookie-parser': 'middleware', 'express-rate-limit': 'middleware',
};
export const alias = Object.entries(SHIMS).map(([name, file]) => ({ find: new RegExp(`^${name}$`), replacement: shim(file) }));

const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
  + "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";
const EDITS = [
  ['<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`],
  ['<div id="root"></div>', `<div class="demo-bar"><span>Demo na fikcyjnych danych, zmiany znikają po odświeżeniu strony. Inne role: wyloguj się i wybierz konto.</span>
      <a href="https://github.com/kkamilll/eduDesk">Kod na GitHubie</a></div>
    <div id="root"></div>`],
  ['src="/src/main.jsx"', 'src="/demo/main.js"'],
];

export default defineConfig({
  root: path.join(demoDir, '..'),
  base: './',
  resolve: { alias },
  build: { outDir: '../dist-demo', emptyOutDir: true, target: 'es2022' },
  plugins: [react(), tailwindcss(), {
    name: 'demo-html',
    transformIndexHtml: {
      order: 'pre',
      // Brak dopasowania przerywa budowanie, żeby demo nie zepsuło się po cichu.
      handler: (html) => EDITS.reduce((text, [from, to]) => {
        if (!text.includes(from)) throw new Error(`demo: nie znaleziono w index.html: ${from}`);
        return text.replace(from, () => to);
      }, html),
    },
  }],
});
