import { sha256Hex } from '../security/password.js';

/**
 * Attaches req.user and req.session if a valid, non-expired session cookie is present.
 */
export function createSessionMiddleware(db, config) {
  return function sessionMiddleware(req, res, next) {
    req.user = null;
    req.session = null;

    const rawToken = req.cookies?.[config.cookieName];
    if (!rawToken || typeof rawToken !== 'string') {
      return next();
    }

    const tokenHash = sha256Hex(rawToken);
    const row = db
      .prepare(`
        SELECT
          s.id AS session_id,
          s.csrf_token,
          s.expires_at,
          u.id AS user_id,
          u.email,
          u.full_name,
          u.role,
          u.is_active,
          u.must_change_password
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
      `)
      .get(tokenHash);

    if (!row) {
      return next();
    }

    // Check expiration and active status
    if (new Date(row.expires_at).getTime() <= Date.now() || !row.is_active) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
      res.clearCookie(config.cookieName, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.cookieSecure,
        path: '/',
      });
      return next();
    }

    req.session = {
      id: row.session_id,
      csrf_token: row.csrf_token,
      expires_at: row.expires_at,
    };
    req.user = {
      id: row.user_id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      mustChangePassword: Boolean(row.must_change_password),
    };

    return next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Wymagane uwierzytelnienie.', code: 'UNAUTHORIZED' });
  }
  return next();
}

/** Until the starting password is changed, only /api/auth works. */
export function requireOwnPassword(req, res, next) {
  if (req.user.mustChangePassword) {
    return res.status(403).json({ error: 'Najpierw ustaw własne hasło.', code: 'PASSWORD_CHANGE_REQUIRED' });
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return function roleGuard(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Wymagane uwierzytelnienie.', code: 'UNAUTHORIZED' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Brak uprawnień do wykonania tej operacji.', code: 'FORBIDDEN' });
    }
    return next();
  };
}
