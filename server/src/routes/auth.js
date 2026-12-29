import express from 'express';
import { z } from 'zod';
import { hashPassword, verifyPassword, validatePasswordStrength, generateOpaqueToken, sha256Hex } from '../security/password.js';
import { logAudit, getClientIp, auditFromRequest } from '../security/audit.js';
import { requireAuth } from '../middleware/auth.js';
import { HttpError, parse } from '../utils/http.js';

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(150),
  password: z.string().min(1).max(128),
});
const MAX_UNKNOWN_EMAILS = 5000;
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().max(128),
});

export function createAuthRouter(db, config, authLimiter) {
  const router = express.Router();
  // Compared against when the e-mail is unknown, so response time does not reveal which accounts exist
  const DUMMY_PASSWORD_HASH = hashPassword('Dummy!TimingGuard2026#Safe');
  // Unknown e-mails get "locked" like real accounts; otherwise the lock would reveal which accounts exist
  const unknownEmails = new Map();
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, path: '/' };

  router.get('/config', (_req, res) => res.json({ demoMode: !config.isProd }));

  router.get('/me', (req, res) => {
    // 200 with null: "not signed in" is a normal answer when the app starts
    res.json({ user: req.user, csrfToken: req.session?.csrf_token ?? null });
  });

  router.post('/login', authLimiter, (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const audit = (action, details) =>
      logAudit(db, {
        userId: user?.id ?? null,
        action,
        targetType: 'user',
        targetId: user?.id ?? email,
        ip: getClientIp(req),
        userAgent: req.headers['user-agent'],
        details,
      });

    const account = user ?? unknownEmails.get(email) ?? { failed_login_attempts: 0, locked_until: null };
    if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) {
      audit('auth.login_blocked_locked');
      throw new HttpError(423, 'Konto jest tymczasowo zablokowane po zbyt wielu nieudanych próbach logowania. Spróbuj później.', 'ACCOUNT_LOCKED');
    }

    if (!verifyPassword(password, user?.password_hash ?? DUMMY_PASSWORD_HASH) || !user) {
      // Reaching this point with locked_until set means the lock has expired, so counting starts over
      const attempts = (account.locked_until ? 0 : account.failed_login_attempts) + 1;
      const lock = attempts >= config.maxLoginAttempts;
      const lockedUntil = lock ? new Date(Date.now() + config.lockoutMinutes * 60000).toISOString() : null;
      if (user) {
        db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(attempts, lockedUntil, user.id);
        audit(lock ? 'auth.account_locked' : 'auth.login_failed', { attempts });
      } else {
        unknownEmails.delete(email); // re-added at the end, so the oldest entry is always first
        if (unknownEmails.size >= MAX_UNKNOWN_EMAILS) unknownEmails.delete(unknownEmails.keys().next().value);
        unknownEmails.set(email, { failed_login_attempts: attempts, locked_until: lockedUntil });
        audit('auth.login_failed', { reason: 'unknown_user' });
      }
      throw new HttpError(401, 'Nieprawidłowy adres e-mail lub hasło.', 'BAD_CREDENTIALS');
    }

    if (!user.is_active) {
      audit('auth.login_blocked_inactive');
      throw new HttpError(403, 'Konto zostało dezaktywowane. Skontaktuj się z administratorem.', 'INACTIVE');
    }

    db.prepare("UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?").run(user.id);
    if (req.session) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.id);

    const rawToken = generateOpaqueToken(32);
    const csrfToken = generateOpaqueToken(24);
    const ttl = config.sessionTtlHours * 3600 * 1000;
    db.prepare('INSERT INTO sessions (token_hash, user_id, csrf_token, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      sha256Hex(rawToken),
      user.id,
      csrfToken,
      getClientIp(req),
      String(req.headers['user-agent'] || '').slice(0, 255),
      new Date(Date.now() + ttl).toISOString()
    );
    res.cookie(config.cookieName, rawToken, { ...cookieOptions, maxAge: ttl });
    audit('auth.login_success');
    res.json({ user: { id: user.id, email: user.email, fullName: user.full_name, role: user.role, mustChangePassword: Boolean(user.must_change_password) }, csrfToken });
  });

  router.post('/logout', requireAuth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.id);
    res.clearCookie(config.cookieName, cookieOptions);
    auditFromRequest(db, req, 'auth.logout', 'user', req.user.id);
    res.json({ ok: true });
  });

  router.post('/change-password', requireAuth, authLimiter, (req, res) => {
    const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) throw new HttpError(400, strength.message);

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(currentPassword, row.password_hash)) throw new HttpError(400, 'Obecne hasło jest nieprawidłowe.');
    if (newPassword === currentPassword) throw new HttpError(400, 'Nowe hasło musi być inne niż obecne.');

    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?").run(hashPassword(newPassword), req.user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(req.user.id, req.session.id);
    auditFromRequest(db, req, 'auth.password_changed', 'user', req.user.id);
    res.json({ ok: true });
  });

  return router;
}
