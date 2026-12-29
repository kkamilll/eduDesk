// Serwer uruchomiony w przeglądarce: ten sam kod z server/src, moduły Node.js podmienia demo/vite.config.js.
import './shims/globals.js';
import initSqlJs from 'sql.js';
import { z } from '../../server/node_modules/zod/index.js';
import { use } from './shims/sqlite.js';
import { createApp } from '../../server/src/app.js';

z.config({ jitless: true }); // CSP strony nie pozwala tworzyć kodu w locie

const cookies = {};
let app;

export async function start(wasmBinary) {
  use(await initSqlJs({ wasmBinary }));
  ({ app } = createApp({ nodeEnv: 'demo', dbPath: ':memory:', disableRateLimit: true }));
}

/** Wykonuje żądanie do API. body: tekst JSON. Zwraca { status, headers, body }. */
export async function handle(method, address, { headers = {}, body } = {}) {
  const url = new URL(address, 'http://demo');
  const req = {
    method, path: url.pathname, query: Object.fromEntries(url.searchParams), ip: 'demo', cookies: { ...cookies },
    headers: { 'user-agent': 'Przeglądarka (demo)', ...Object.fromEntries(new Headers(headers)) },
    body: body ? JSON.parse(body) : undefined,
  };
  return new Promise((resolve, reject) => {
    const out = {};
    const res = {
      code: 200,
      status(code) { res.code = code; return res; },
      setHeader(k, v) { out[k.toLowerCase()] = String(v); },
      json(data) { res.setHeader('Content-Type', 'application/json'); return res.send(JSON.stringify(data)); },
      send(data) { resolve({ status: res.code, headers: out, body: data }); return res; },
      cookie(name, value) { cookies[name] = value; },
      clearCookie(name) { delete cookies[name]; },
    };
    app(req, res, (err) => reject(err || new Error('Brak odpowiedzi'))).catch(reject);
  });
}
