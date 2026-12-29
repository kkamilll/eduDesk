import express from 'express';
import { z } from 'zod';
import { insertUser, sortName } from '../db/database.js';
import { auditFromRequest } from '../security/audit.js';
import { buildSafeCsv } from '../security/csv.js';
import { generatePassword, hashPassword, hashPasswordAsync, validatePasswordStrength } from '../security/password.js';
import { HttpError, notFound, paramId, parse, transaction } from '../utils/http.js';
import { readStudentRows } from '../utils/studentImport.js';
import { zId } from '../utils/school.js';

const fullName = z.string().trim().min(3, 'Podaj imię i nazwisko.').max(100);
const childIds = z.array(zId).max(20);
const email = z.string().trim().toLowerCase().pipe(z.email('Nieprawidłowy adres e-mail.').max(150));
const importSchema = z.object({ csv: z.string().min(1, 'Plik jest pusty.'), confirm: z.boolean().default(false) });
const createUserSchema = z.object({
  email,
  fullName,
  password: z.string().max(128),
  role: z.enum(['admin', 'teacher', 'student', 'parent']),
  classId: zId.nullish(),
  childIds: childIds.default([]),
});
const updateUserSchema = z.object({
  fullName: fullName.optional(),
  isActive: z.boolean().optional(),
  classId: zId.optional(),
  childIds: childIds.optional(),
  password: z.string().max(128).optional(),
});
const classSchema = z.object({ name: z.string().trim().min(1, 'Podaj nazwę klasy.').max(20), homeroomTeacherId: zId.nullish() });
const subjectSchema = z.object({ name: z.string().trim().min(2, 'Podaj nazwę przedmiotu.').max(60) });
const assignmentSchema = z.object({ classId: zId, subjectId: zId, teacherId: zId });

function requireStrong(password) {
  const strength = validatePasswordStrength(password);
  if (!strength.valid) throw new HttpError(400, strength.message);
}

export function createAdminRouter(db) {
  const router = express.Router();

  function requireTeacher(id) {
    if (!db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'teacher' AND is_active = 1").get(id)) {
      throw new HttpError(400, 'Wybierz aktywnego nauczyciela.');
    }
  }

  function setChildren(parentId, ids) {
    db.prepare('DELETE FROM parent_students WHERE parent_id = ?').run(parentId);
    const link = db.prepare('INSERT INTO parent_students (parent_id, student_id) VALUES (?, ?)');
    for (const id of new Set(ids)) link.run(parentId, id);
  }

  router.get('/users', (_req, res) => {
    const links = db.prepare('SELECT parent_id AS parentId, student_id AS studentId FROM parent_students').all();
    const users = db
      .prepare(`
        SELECT u.id, u.email, u.full_name AS fullName, u.role, u.is_active AS isActive, u.last_login_at AS lastLoginAt,
               u.locked_until AS lockedUntil, s.class_id AS classId, c.name AS className
        FROM users u LEFT JOIN students s ON s.user_id = u.id LEFT JOIN classes c ON c.id = s.class_id
        ORDER BY u.sort_name`)
      .all()
      .map(({ lockedUntil, ...u }) => ({
        ...u,
        isActive: Boolean(u.isActive),
        isLocked: Boolean(lockedUntil && new Date(lockedUntil).getTime() > Date.now()),
        childIds: links.filter((l) => l.parentId === u.id).map((l) => l.studentId),
      }));
    res.json({ users });
  });

  router.post('/users', (req, res) => {
    const data = parse(createUserSchema, req.body);
    requireStrong(data.password);
    if (data.role === 'student' && !data.classId) throw new HttpError(400, 'Wybierz klasę ucznia.');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(data.email)) {
      throw new HttpError(409, 'Konto z tym adresem e-mail już istnieje.');
    }
    const passwordHash = hashPassword(data.password);
    const id = transaction(db, () => {
      const userId = insertUser(db, { ...data, passwordHash });
      if (data.role === 'student') db.prepare('INSERT INTO students (user_id, class_id) VALUES (?, ?)').run(userId, data.classId);
      if (data.role === 'parent') setChildren(userId, data.childIds);
      return userId;
    });
    auditFromRequest(db, req, 'user.create', 'user', id, { email: data.email, role: data.role });
    res.status(201).json({ id });
  });

  /** Marks each row of the file as new, exists (skipped) or error. */
  function checkStudentRows(csv) {
    const classes = new Map(db.prepare('SELECT id, name FROM classes').all().map((c) => [c.name.toLowerCase(), c]));
    const taken = db.prepare('SELECT 1 FROM users WHERE email = ?');
    const seen = new Set();
    return readStudentRows(csv).map((row) => {
      const parsedName = fullName.safeParse(row.fullName);
      const parsedEmail = email.safeParse(row.email);
      const schoolClass = classes.get(row.className.toLowerCase());
      const errors = [];
      if (!parsedName.success) errors.push('Brak imienia i nazwiska albo są za długie.');
      if (!parsedEmail.success) errors.push('Nieprawidłowy adres e-mail.');
      else if (seen.has(parsedEmail.data)) errors.push('Ten e-mail powtarza się w pliku.');
      else seen.add(parsedEmail.data);
      if (!schoolClass) errors.push(row.className ? `Klasa ${row.className} nie istnieje.` : 'Brak klasy.');
      const result = { ...row, email: parsedEmail.data ?? row.email, fullName: parsedName.data ?? row.fullName, classId: schoolClass?.id };
      if (errors.length) return { ...result, status: 'error', message: errors.join(' ') };
      if (taken.get(result.email)) return { ...result, status: 'exists', message: 'Konto już istnieje, zostanie pominięte.' };
      return { ...result, status: 'new', message: '' };
    });
  }

  /** Without confirm it only checks the file. With confirm it creates every new account or none. */
  router.post('/import/students', async (req, res) => {
    const { csv, confirm } = parse(importSchema, req.body);
    const rows = checkStudentRows(csv);
    if (!confirm) return res.json({ rows });
    if (rows.some((r) => r.status === 'error')) throw new HttpError(400, 'Popraw błędy w pliku i wczytaj go ponownie.');
    const added = rows.filter((r) => r.status === 'new').map((r) => ({ ...r, password: generatePassword() }));
    if (added.length === 0) throw new HttpError(400, 'W pliku nie ma nowych uczniów.');

    const hashes = await Promise.all(added.map((r) => hashPasswordAsync(r.password)));
    // Someone may have taken an e-mail meanwhile; the UNIQUE constraint then rolls everything back
    const ids = transaction(db, () =>
      added.map((r, i) => {
        const id = insertUser(db, { email: r.email, fullName: r.fullName, passwordHash: hashes[i], role: 'student' });
        db.prepare('INSERT INTO students (user_id, class_id) VALUES (?, ?)').run(id, r.classId);
        return id;
      })
    );
    auditFromRequest(db, req, 'user.import', 'user', null, { count: ids.length, firstId: ids[0], lastId: ids.at(-1) });
    return res.status(201).json({
      created: ids.length,
      // The only time the passwords are readable. Semicolons: Excel with Polish settings expects them
      credentials: buildSafeCsv(['Uczeń', 'Klasa', 'E-mail', 'Hasło początkowe'], added.map((r) => [r.fullName, r.className, r.email, r.password]), ';'),
    });
  });

  router.patch('/users/:id', (req, res) => {
    const id = paramId(req);
    const data = parse(updateUserSchema, req.body);
    const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(id);
    if (!user) throw notFound('Nie znaleziono użytkownika.');
    if (data.isActive === false && id === req.user.id) throw new HttpError(400, 'Nie możesz dezaktywować własnego konta.');
    if (data.password !== undefined && id === req.user.id) throw new HttpError(400, 'Własne hasło zmień na stronie „Moje konto”.');
    if (data.password !== undefined) requireStrong(data.password);

    transaction(db, () => {
      if (data.fullName) db.prepare('UPDATE users SET full_name = ?, sort_name = ? WHERE id = ?').run(data.fullName, sortName(data.fullName), id);
      if (data.isActive !== undefined) db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(Number(data.isActive), id);
      if (data.password !== undefined) {
        db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(hashPassword(data.password), id);
      }
      if (data.classId && user.role === 'student') db.prepare('UPDATE students SET class_id = ? WHERE user_id = ?').run(data.classId, id);
      if (data.childIds && user.role === 'parent') setChildren(id, data.childIds);
      db.prepare("UPDATE users SET updated_at = datetime('now') WHERE id = ?").run(id);
      if (data.isActive === false || data.password !== undefined) {
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(id, req.session.id);
      }
    });
    const { password, ...details } = data;
    auditFromRequest(db, req, 'user.update', 'user', id, { ...details, passwordReset: password !== undefined });
    res.json({ ok: true });
  });

  router.get('/structure', (_req, res) => {
    res.json({
      classes: db
        .prepare(`
          SELECT c.id, c.name, c.homeroom_teacher_id AS homeroomTeacherId, u.full_name AS homeroomTeacher,
                 (SELECT COUNT(*) FROM students s JOIN users x ON x.id = s.user_id WHERE s.class_id = c.id AND x.is_active = 1) AS studentCount
          FROM classes c LEFT JOIN users u ON u.id = c.homeroom_teacher_id ORDER BY c.name`)
        .all(),
      subjects: db.prepare('SELECT id, name FROM subjects ORDER BY name').all(),
      teachers: db.prepare("SELECT id, full_name AS fullName FROM users WHERE role = 'teacher' AND is_active = 1 ORDER BY sort_name").all(),
    });
  });

  router.post('/classes', (req, res) => {
    const data = parse(classSchema, req.body);
    if (data.homeroomTeacherId) requireTeacher(data.homeroomTeacherId);
    const { lastInsertRowid } = db.prepare('INSERT INTO classes (name, homeroom_teacher_id) VALUES (?, ?)').run(data.name, data.homeroomTeacherId ?? null);
    auditFromRequest(db, req, 'class.create', 'class', lastInsertRowid, data);
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  router.patch('/classes/:id', (req, res) => {
    const id = paramId(req);
    const data = parse(classSchema, req.body);
    if (data.homeroomTeacherId) requireTeacher(data.homeroomTeacherId);
    const { changes } = db.prepare('UPDATE classes SET name = ?, homeroom_teacher_id = ? WHERE id = ?').run(data.name, data.homeroomTeacherId ?? null, id);
    if (!changes) throw notFound('Nie znaleziono klasy.');
    auditFromRequest(db, req, 'class.update', 'class', id, data);
    res.json({ ok: true });
  });

  router.post('/subjects', (req, res) => {
    const { name } = parse(subjectSchema, req.body);
    const { lastInsertRowid } = db.prepare('INSERT INTO subjects (name) VALUES (?)').run(name);
    auditFromRequest(db, req, 'subject.create', 'subject', lastInsertRowid, { name });
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  /** Assigns a teacher; if the class already has this subject, the teacher is replaced. */
  router.post('/assignments', (req, res) => {
    const data = parse(assignmentSchema, req.body);
    requireTeacher(data.teacherId);
    const existing = db.prepare('SELECT id FROM assignments WHERE class_id = ? AND subject_id = ?').get(data.classId, data.subjectId);
    if (existing) {
      const clash = db
        .prepare(`
          SELECT c.name FROM lessons l
          JOIN lessons o ON o.weekday = l.weekday AND o.period = l.period AND o.id != l.id
          JOIN assignments a ON a.id = o.assignment_id JOIN classes c ON c.id = a.class_id
          WHERE l.assignment_id = ? AND a.teacher_id = ? AND a.id != l.assignment_id LIMIT 1`)
        .get(existing.id, data.teacherId);
      if (clash) throw new HttpError(409, `Ten nauczyciel ma w tych godzinach lekcje w klasie ${clash.name}. Najpierw zmień plan.`);
    }
    db.prepare(`
      INSERT INTO assignments (class_id, subject_id, teacher_id) VALUES (?, ?, ?)
      ON CONFLICT (class_id, subject_id) DO UPDATE SET teacher_id = excluded.teacher_id`).run(data.classId, data.subjectId, data.teacherId);
    auditFromRequest(db, req, 'assignment.save', 'class', data.classId, data);
    res.status(201).json({ ok: true });
  });

  // Grades and attendance stay; only the assignment and its timetable slots go
  router.delete('/assignments/:id', (req, res) => {
    const id = paramId(req);
    if (!db.prepare('DELETE FROM assignments WHERE id = ?').run(id).changes) throw notFound('Nie znaleziono przydziału.');
    auditFromRequest(db, req, 'assignment.delete', 'assignment', id);
    res.json({ ok: true });
  });

  for (const [path, table, type] of [['/classes/:id', 'classes', 'class'], ['/subjects/:id', 'subjects', 'subject']]) {
    router.delete(path, (req, res) => {
      const id = paramId(req);
      if (!db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes) throw notFound();
      auditFromRequest(db, req, `${type}.delete`, type, id);
      res.json({ ok: true });
    });
  }

  router.get('/audit', (_req, res) => {
    res.json({
      entries: db
        .prepare(`
          SELECT l.id, l.action, l.target_type AS targetType, l.target_id AS targetId, l.ip_address AS ip, l.details,
                 l.created_at AS createdAt, u.full_name AS userName
          FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 200`)
        .all(),
    });
  });

  return router;
}
