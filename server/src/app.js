import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { loadConfig } from './config.js';
import { initDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { createSessionMiddleware, requireAuth, requireOwnPassword, requireRole } from './middleware/auth.js';
import { createCsrfMiddleware } from './security/csrf.js';
import { createRateLimiters } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.js';
import { createSchoolRouter } from './routes/school.js';
import { createGradesRouter } from './routes/grades.js';
import { createAttendanceRouter } from './routes/attendance.js';
import { createTimetableRouter } from './routes/timetable.js';
import { createBoardRouter } from './routes/board.js';
import { createAdminRouter } from './routes/admin.js';

export function createApp(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const db = initDatabase(config.dbPath);
  seedDatabase(db, config);

  const purgeExpiredSessions = () => {
    if (db.isOpen) db.prepare("DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')").run();
  };
  purgeExpiredSessions();
  setInterval(purgeExpiredSessions, 60 * 60 * 1000).unref();

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      hsts: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    })
  );

  const { authLimiter, apiLimiter } = createRateLimiters(config);
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });
  app.use('/api', apiLimiter); // before the body is read, so blocked requests cost nothing
  app.use(cookieParser());
  app.use(express.json({ limit: '256kb' }));
  app.use('/api', createSessionMiddleware(db, config));
  app.use('/api', createCsrfMiddleware(config));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', createAuthRouter(db, config, authLimiter));

  // Everything below requires a signed-in user with their own password
  app.use('/api', requireAuth, requireOwnPassword);
  app.use('/api/admin', requireRole('admin'), createAdminRouter(db));
  app.use('/api', createSchoolRouter(db));
  app.use('/api', createGradesRouter(db));
  app.use('/api', createAttendanceRouter(db));
  app.use('/api', createTimetableRouter(db));
  app.use('/api', createBoardRouter(db));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Nie znaleziono zasobu API.' }));

  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    app.get(/.*/, (_req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return { app, db, config };
}
