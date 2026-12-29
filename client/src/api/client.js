/**
 * Secure API client:
 * - Always sends HttpOnly session cookies via credentials: 'include'
 * - Stores CSRF token in memory only (never localStorage)
 * - Automatically attaches X-CSRF-Token on state-changing requests
 */
let csrfToken = null;

export function setCsrfToken(token) {
  csrfToken = token || null;
}

let onSessionExpired = () => {};

/** Registers what to do when the server no longer recognises the session. */
export function setSessionExpiredHandler(handler) {
  onSessionExpired = handler;
}

export function getCsrfToken() {
  return csrfToken;
}

export async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;

  if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body: isFormData ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const err = new Error(data?.error || `Błąd żądania (${response.status})`);
    err.status = response.status;
    err.code = data?.code;
    if (response.status === 401 && err.code === 'UNAUTHORIZED') onSessionExpired();
    throw err;
  }

  return data;
}
