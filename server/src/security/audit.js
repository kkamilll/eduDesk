/**
 * Immutable security audit logger.
 */
export function logAudit(db, { userId = null, action, targetType = null, targetId = null, ip = null, userAgent = null, details = null }) {
  try {
    const stmt = db.prepare(`
      INSERT INTO audit_logs (user_id, action, target_type, target_id, ip_address, user_agent, details)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      userId,
      action,
      targetType,
      targetId != null ? String(targetId) : null,
      ip ? String(ip).slice(0, 64) : null,
      userAgent ? String(userAgent).slice(0, 255) : null,
      details ? JSON.stringify(details).slice(0, 2000) : null
    );
  } catch (err) {
    // Audit failure must never crash the request, but should be logged server-side
    console.error('[AUDIT_ERROR]', err.message);
  }
}

export function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/** Shorthand for actions of the signed-in user. */
export function auditFromRequest(db, req, action, targetType, targetId, details = null) {
  logAudit(db, {
    userId: req.user.id,
    action,
    targetType,
    targetId,
    ip: getClientIp(req),
    userAgent: req.headers['user-agent'],
    details,
  });
}
