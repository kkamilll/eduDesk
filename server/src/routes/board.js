import express from 'express';
import { z } from 'zod';
import { requireRole } from '../middleware/auth.js';
import { auditFromRequest } from '../security/audit.js';
import { HttpError, forbidden, notFound, paramId, parse } from '../utils/http.js';
import { requireOwnAssignment, staffClassIds, visibleClassIds } from '../utils/access.js';
import { addDays, today, zDate, zId } from '../utils/school.js';

const eventSchema = z.object({
  assignmentId: zId,
  type: z.enum(['test', 'quiz', 'homework', 'other']),
  title: z.string().trim().min(2, 'Podaj tytuł (min. 2 znaki).').max(120),
  description: z.string().trim().max(1000).default(''),
  date: zDate,
});
const announcementSchema = z.object({
  audience: z.enum(['all', 'staff', 'class']),
  classId: zId.nullish(),
  title: z.string().trim().min(2, 'Podaj tytuł (min. 2 znaki).').max(120),
  body: z.string().trim().min(2, 'Wpisz treść ogłoszenia.').max(5000),
});

/** Upcoming tests and homework, and announcements. */
export function createBoardRouter(db) {
  const router = express.Router();
  const staff = requireRole('admin', 'teacher');
  const classesOf = (user) => visibleClassIds(db, user) ?? staffClassIds(db, user); // null = every class

  router.get('/events', (req, res) => {
    const { from } = parse(z.object({ from: zDate.optional() }), req.query);
    const allowed = classesOf(req.user);
    const events = db
      .prepare(`
        SELECT e.id, e.type, e.title, e.description, e.date, e.class_id AS classId, c.name AS className,
               s.name AS subjectName, e.author_id AS authorId, u.full_name AS authorName
        FROM events e JOIN classes c ON c.id = e.class_id JOIN subjects s ON s.id = e.subject_id JOIN users u ON u.id = e.author_id
        WHERE e.date >= ? ORDER BY e.date, c.name LIMIT 500`)
      .all(from ?? today())
      .filter((e) => !allowed || allowed.includes(e.classId))
      .map(({ authorId, ...e }) => ({ ...e, canDelete: req.user.role === 'admin' || authorId === req.user.id }));
    res.json({ events });
  });

  router.post('/events', staff, (req, res) => {
    const data = parse(eventSchema, req.body);
    const assignment = requireOwnAssignment(db, req.user, data.assignmentId);
    if (data.date < today()) throw new HttpError(400, 'Termin nie może być w przeszłości.');
    if (data.date > addDays(today(), 366)) throw new HttpError(400, 'Termin jest zbyt odległy.');
    const { lastInsertRowid } = db
      .prepare('INSERT INTO events (class_id, subject_id, author_id, type, title, description, date) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(assignment.classId, assignment.subjectId, req.user.id, data.type, data.title, data.description, data.date);
    auditFromRequest(db, req, 'event.create', 'event', lastInsertRowid);
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  router.get('/announcements', (req, res) => {
    const { user } = req;
    const allowed = classesOf(user);
    const isStaff = user.role === 'admin' || user.role === 'teacher';
    const announcements = db
      .prepare(`
        SELECT n.id, n.audience, n.title, n.body, n.created_at AS createdAt, n.class_id AS classId, c.name AS className,
               n.author_id AS authorId, u.full_name AS authorName
        FROM announcements n JOIN users u ON u.id = n.author_id LEFT JOIN classes c ON c.id = n.class_id
        ORDER BY n.id DESC`)
      .all()
      .filter((n) => {
        if (n.audience === 'all' || n.authorId === user.id) return true;
        if (n.audience === 'staff') return isStaff;
        return !allowed || allowed.includes(n.classId);
      })
      .slice(0, 100)
      .map(({ authorId, ...n }) => ({ ...n, canDelete: user.role === 'admin' || authorId === user.id }));
    res.json({ announcements });
  });

  router.post('/announcements', staff, (req, res) => {
    const data = parse(announcementSchema, req.body);
    const classId = data.audience === 'class' ? data.classId : null;
    if (data.audience === 'class' && !classId) throw new HttpError(400, 'Wybierz klasę.');
    if (req.user.role !== 'admin') {
      if (data.audience !== 'class') throw forbidden('Ogłoszenia dla całej szkoły dodaje administrator.');
      if (!staffClassIds(db, req.user).includes(classId)) throw forbidden('Nie uczysz w tej klasie.');
    }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO announcements (author_id, audience, class_id, title, body) VALUES (?, ?, ?, ?, ?)')
      .run(req.user.id, data.audience, classId, data.title, data.body);
    auditFromRequest(db, req, 'announcement.create', 'announcement', lastInsertRowid);
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  // Same rule for both: only the author or an administrator may delete
  for (const [path, table, type] of [['/events/:id', 'events', 'event'], ['/announcements/:id', 'announcements', 'announcement']]) {
    router.delete(path, staff, (req, res) => {
      const id = paramId(req);
      const row = db.prepare(`SELECT author_id FROM ${table} WHERE id = ?`).get(id);
      if (!row) throw notFound();
      if (req.user.role !== 'admin' && row.author_id !== req.user.id) throw forbidden();
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      auditFromRequest(db, req, `${type}.delete`, type, id);
      res.json({ ok: true });
    });
  }

  return router;
}
