import express from 'express';
import { z } from 'zod';
import { requireRole } from '../middleware/auth.js';
import { auditFromRequest } from '../security/audit.js';
import { HttpError, forbidden, notFound, paramId, parse } from '../utils/http.js';
import { getAssignment, visibleClassIds } from '../utils/access.js';
import { zId } from '../utils/school.js';

const LESSONS = `
  SELECT l.id, l.weekday, l.period, l.room, a.class_id AS classId, c.name AS className,
         s.name AS subjectName, a.teacher_id AS teacherId, u.full_name AS teacherName
  FROM lessons l
  JOIN assignments a ON a.id = l.assignment_id
  JOIN classes c ON c.id = a.class_id
  JOIN subjects s ON s.id = a.subject_id
  JOIN users u ON u.id = a.teacher_id`;

const lessonSchema = z.object({
  assignmentId: zId,
  weekday: z.number().int().min(1).max(5),
  period: z.number().int().min(1).max(8),
  room: z.string().trim().max(30).default(''),
});

export function createTimetableRouter(db) {
  const router = express.Router();

  /** ?classId=... for a class; without it, the signed-in teacher's own plan. */
  router.get('/timetable', (req, res) => {
    const { classId } = parse(z.object({ classId: zId.optional() }), req.query);
    if (!classId) {
      return res.json({ lessons: db.prepare(`${LESSONS} WHERE a.teacher_id = ? ORDER BY l.period`).all(req.user.id) });
    }
    const visible = visibleClassIds(db, req.user);
    if (visible && !visible.includes(classId)) throw forbidden();
    return res.json({ lessons: db.prepare(`${LESSONS} WHERE a.class_id = ? ORDER BY l.period`).all(classId) });
  });

  router.post('/timetable', requireRole('admin'), (req, res) => {
    const data = parse(lessonSchema, req.body);
    const assignment = getAssignment(db, data.assignmentId);
    for (const other of db.prepare(`${LESSONS} WHERE l.weekday = ? AND l.period = ?`).all(data.weekday, data.period)) {
      if (other.classId === assignment.classId) throw new HttpError(409, `Klasa ${other.className} ma już wtedy lekcję: ${other.subjectName}.`);
      if (other.teacherId === assignment.teacherId) throw new HttpError(409, `${other.teacherName} prowadzi wtedy lekcję w klasie ${other.className}.`);
      if (data.room && other.room.toLowerCase() === data.room.toLowerCase()) {
        throw new HttpError(409, `Sala ${other.room} jest wtedy zajęta przez klasę ${other.className}.`);
      }
    }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO lessons (assignment_id, weekday, period, room) VALUES (?, ?, ?, ?)')
      .run(assignment.id, data.weekday, data.period, data.room);
    auditFromRequest(db, req, 'lesson.create', 'lesson', lastInsertRowid, data);
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  router.delete('/timetable/:id', requireRole('admin'), (req, res) => {
    const id = paramId(req);
    if (!db.prepare('DELETE FROM lessons WHERE id = ?').run(id).changes) throw notFound('Nie znaleziono lekcji.');
    auditFromRequest(db, req, 'lesson.delete', 'lesson', id);
    res.json({ ok: true });
  });

  return router;
}
