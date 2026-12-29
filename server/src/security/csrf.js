import crypto from 'node:crypto';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection middleware:
 * 1. For state-changing methods on authenticated sessions, validates `X-CSRF-Token`
 *    against the session's bound CSRF token using constant-time comparison.
 * 2. Also checks Origin header when present against allowed origins.
 */
export function createCsrfMiddleware(config) {
  const allowedOrigins = new Set([
    config.clientOrigin,
    ...(config.isProd ? [] : [`http://localhost:${config.port}`, `http://127.0.0.1:${config.port}`]),
  ]);

  return function csrfProtection(req, res, next) {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    // Check Origin header (or fallback to Referer) when present
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.has(origin)) {
      return res.status(403).json({
        error: 'Niedozwolone źródło żądania (Origin mismatch).',
        code: 'CSRF_ORIGIN_MISMATCH',
      });
    }
    if (!origin && req.headers.referer) {
      try {
        const refOrigin = new URL(req.headers.referer).origin;
        if (!allowedOrigins.has(refOrigin)) {
          return res.status(403).json({
            error: 'Niedozwolony nagłówek Referer.',
            code: 'CSRF_REFERER_MISMATCH',
          });
        }
      } catch {
        return res.status(403).json({ error: 'Nieprawidłowy nagłówek Referer.', code: 'CSRF_REFERER_MISMATCH' });
      }
    }

    // Enforce safe Content-Type on state-changing requests with a body (blocks HTML form CSRF)
    const contentLength = Number(req.headers['content-length'] || 0);
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentLength > 0 && !contentType.startsWith('application/json') && !contentType.startsWith('multipart/form-data')) {
      return res.status(415).json({
        error: 'Nieobsługiwany typ zawartości (wymagane application/json lub multipart/form-data).',
        code: 'UNSUPPORTED_MEDIA_TYPE',
      });
    }

    // Public auth endpoints (login/register) don't have an active session yet
    if (!req.session) {
      return next();
    }

    const headerToken = req.headers['x-csrf-token'];
    if (typeof headerToken !== 'string' || !headerToken) {
      return res.status(403).json({
        error: 'Brak tokenu CSRF.',
        code: 'CSRF_MISSING',
      });
    }

    const expected = Buffer.from(req.session.csrf_token, 'utf8');
    const provided = Buffer.from(headerToken, 'utf8');
    if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
      return res.status(403).json({
        error: 'Nieprawidłowy token CSRF.',
        code: 'CSRF_INVALID',
      });
    }

    return next();
  };
}
