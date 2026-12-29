import { z } from 'zod';

z.config(z.locales.pl());

/** Error whose message is safe to show to the user. */
export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
    this.expose = true;
  }
}

export const forbidden = (message = 'Brak uprawnień do wykonania tej operacji.') => new HttpError(403, message, 'FORBIDDEN');
export const notFound = (message = 'Nie znaleziono zasobu.') => new HttpError(404, message, 'NOT_FOUND');

export function parse(schema, input) {
  const result = schema.safeParse(input ?? {});
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message || 'Nieprawidłowe dane wejściowe.', 'VALIDATION');
  }
  return result.data;
}

export function paramId(req, name = 'id') {
  const id = Number(req.params[name]);
  if (!Number.isSafeInteger(id) || id < 1) throw notFound();
  return id;
}

/** Runs fn in a transaction; any error rolls everything back. */
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
