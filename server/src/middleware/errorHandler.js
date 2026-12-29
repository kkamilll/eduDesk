import { HttpError } from '../utils/http.js';

export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Nieprawidłowy format JSON.', code: 'INVALID_JSON' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Żądanie jest zbyt duże.', code: 'PAYLOAD_TOO_LARGE' });
  }
  // Other client errors reported by Express (e.g. malformed URL encoding)
  if (err?.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'Nieprawidłowe żądanie.', code: 'BAD_REQUEST' });
  }

  // SQLite constraint violations: 2067 = UNIQUE, the rest are mostly foreign keys
  if (err?.code === 'ERR_SQLITE_ERROR' && (err.errcode & 0xff) === 19) {
    return res.status(409).json({
      error: err.errcode === 2067
        ? 'Taki wpis już istnieje.'
        : 'Nie można wykonać operacji: element jest używany albo wskazany wpis nie istnieje.',
      code: 'CONFLICT',
    });
  }

  console.error('[SERVER_ERROR]', err);
  return res.status(500).json({ error: 'Wystąpił wewnętrzny błąd serwera.', code: 'INTERNAL_ERROR' });
}
