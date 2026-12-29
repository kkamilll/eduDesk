import crypto from 'node:crypto';
import { promisify } from 'node:util';

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/**
 * Hash a password using Node's built-in crypto.scrypt with a unique 16-byte random salt.
 * Format: scrypt$N$r$p$<saltHex>$<hashHex>
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derivedKey = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
  return `scrypt$${SCRYPT_OPTIONS.N}$${SCRYPT_OPTIONS.r}$${SCRYPT_OPTIONS.p}$${salt.toString('hex')}$${derivedKey.toString('hex')}`;
}

/** Same hash, computed off the main thread, so a large import does not freeze the server. */
export async function hashPasswordAsync(password) {
  const salt = crypto.randomBytes(16);
  const key = await promisify(crypto.scrypt)(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
  return `scrypt$${SCRYPT_OPTIONS.N}$${SCRYPT_OPTIONS.r}$${SCRYPT_OPTIONS.p}$${salt.toString('hex')}$${key.toString('hex')}`;
}

/** Random starting password such as "Kfmp-7294-xbtw", without characters that are easy to confuse. */
export function generatePassword() {
  const pick = (chars, n) => Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join('');
  const letters = 'abcdefghijkmnpqrstuvwxyz';
  return `${pick(letters.toUpperCase().replace(/[IO]/g, ''), 1)}${pick(letters, 3)}-${pick('23456789', 4)}-${pick(letters, 4)}`;
}

/**
 * Constant-time password verification to prevent timing attacks.
 */
export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const [, nStr, rStr, pStr, saltHex, hashHex] = parts;
  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return false;

  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const derived = crypto.scryptSync(password, salt, expected.length, {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  });

  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Validate strong password policy:
 * - min 10 chars, max 128 chars
 * - at least 1 uppercase, 1 lowercase, 1 digit, 1 special character
 */
export function validatePasswordStrength(password) {
  if (typeof password !== 'string') {
    return { valid: false, message: 'Hasło jest wymagane.' };
  }
  if (password.length < 10) {
    return { valid: false, message: 'Hasło musi mieć co najmniej 10 znaków.' };
  }
  if (password.length > 128) {
    return { valid: false, message: 'Hasło może mieć maksymalnie 128 znaków.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: 'Hasło musi zawierać co najmniej jedną małą literę.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: 'Hasło musi zawierać co najmniej jedną wielką literę.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, message: 'Hasło musi zawierać co najmniej jedną cyfrę.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, message: 'Hasło musi zawierać co najmniej jeden znak specjalny.' };
  }
  return { valid: true };
}

export function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
