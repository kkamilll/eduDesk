import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');

const envFile = path.join(PROJECT_ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

/** Settings that would quietly make the server unsafe stop it from starting. */
function checkConfig(config) {
  if (!config.isProd && (config.trustProxy || !LOOPBACK.has(config.host))) {
    throw new Error('Konta demo mają publicznie znane hasła, więc działają tylko lokalnie (HOST=127.0.0.1, TRUST_PROXY=false). Na serwerze ustaw NODE_ENV=production.');
  }
  if (!config.clientOrigin) throw new Error('Ustaw CLIENT_ORIGIN na adres strony, np. https://dziennik.example.com');
  if (!URL.canParse(config.clientOrigin)) throw new Error('CLIENT_ORIGIN nie jest poprawnym adresem.');
  if (!(config.sessionTtlHours > 0 && config.sessionTtlHours <= 720)) throw new Error('SESSION_TTL_HOURS musi być liczbą od 1 do 720.');
  // The browser sends the origin without a path or a trailing slash
  return { ...config, clientOrigin: new URL(config.clientOrigin).origin };
}

export function loadConfig(overrides = {}) {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  const cookieSecure = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd;

  return checkConfig({
    host: overrides.host ?? process.env.HOST ?? (isProd ? '0.0.0.0' : '127.0.0.1'),
    port: Number(overrides.port ?? process.env.PORT ?? 3002),
    nodeEnv,
    isProd,
    clientOrigin: overrides.clientOrigin ?? process.env.CLIENT_ORIGIN ?? (isProd ? '' : 'http://localhost:5174'),
    clientDist: path.join(PROJECT_ROOT, 'client', 'dist'),
    dbPath: overrides.dbPath ?? process.env.DB_PATH ?? path.join(SERVER_ROOT, 'data', 'school.db'),
    sessionTtlHours: Number(overrides.sessionTtlHours ?? process.env.SESSION_TTL_HOURS ?? 12),
    trustProxy: overrides.trustProxy ?? process.env.TRUST_PROXY === 'true',
    cookieSecure,
    // With the __Host- prefix the browser rejects a cookie planted from a subdomain
    cookieName: cookieSecure ? '__Host-edu_session' : 'edu_session',
    maxLoginAttempts: 5,
    lockoutMinutes: 15,
    disableRateLimit: Boolean(overrides.disableRateLimit),
    admin: overrides.admin ?? {
      email: process.env.ADMIN_EMAIL,
      name: process.env.ADMIN_NAME || 'Administrator',
      password: process.env.ADMIN_PASSWORD,
    },
  });
}
