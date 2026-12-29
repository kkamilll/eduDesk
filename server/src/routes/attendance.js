import express from 'express';
import { z } from 'zod';
import { requireRole } from '../middleware/auth.js';
import { auditFromRequest } from '../security/audit.js';
import { HttpError, forbidden, notFound, paramId, parse, transaction } from '../utils/http.js';
import { classStudents, isHomeroomTeacher, requireOwnAssignment, requireStudentAccess } from '../utils/access.js';
import { today, weekdayOf, yearStartDate, zDate, zId } from '../utils/school.js';

const dateQuery = z.object({ date: zDate });
const saveSchema = z.object({
  date: zDate,
  entries: z.array(z.object({ studentId: zId, status: z.enum(['present', 'absent', 'late', 'excused']) })).min(1).max(100),
});

function requireCurrentYear(date) {
  if (date < yearStartDate()) throw new HttpError(400, 'Frekwencja z poprzedniego roku szkolnego jest zamknięta.');
}

export function createAttendanceRouter(db) {
  const router = express.Router();
  const staff = requireRole('admin', 'teacher');

  router.get('/attendance/lessons', staff, (req, res) => {
    const { date } = parse(dateQuery, req.query);
    const lessons = db
      .prepare(`
        SELECT l.id, l.period, l.room, c.name AS className, s.name AS subjectName
        FROM lessons l JOIN assignments a ON a.id = l.assignment_id
        JOIN classes c ON c.id = a.class_id JOIN subjects s ON s.id = a.subject_id
        WHERE l.weekday = ? AND (? = 'admin' OR a.teacher_id = ?) ORDER BY l.period, c.name`)
      .all(weekdayOf(date), req.user.role, req.user.id);
    res.json({ lessons });
  });

  function requireLesson(req, date) {
    const lesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get(paramId(req));
    if (!lesson) throw notFound('Nie znaleziono lekcji.');
    const assignment = requireOwnAssignment(db, req.user, lesson.assignment_id);
    if (weekdayOf(date) !== lesson.weekday) throw new HttpError(400, 'Ta lekcja nie odbywa się w wybranym dniu.');
    return { lesson, assignment, students: classStudents(db, assignment.classId) };
  }

  const savedStatuses = (students, date, period) => {
    const stmt = db.prepare('SELECT status FROM attendance WHERE student_id = ? AND date = ? AND period = ?');
    return new Map(students.map((s) => [s.id, stmt.get(s.id, date, period)?.status ?? null]));
  };

  router.get('/attendance/lessons/:id', staff, (req, res) => {
    const { date } = parse(dateQuery, req.query);
    const { lesson, assignment, students } = requireLesson(req, date);
    const saved = savedStatuses(students, date, lesson.period);
    res.json({
      canExcuse: req.user.role === 'admin' || isHomeroomTeacher(db, req.user, assignment.classId),
      students: students.map((s) => ({ ...s, status: saved.get(s.id) })),
    });
  });

  router.put('/attendance/lessons/:id', staff, (req, res) => {
    const { date, entries } = parse(saveSchema, req.body);
    if (date > today()) throw new HttpError(400, 'Nie można sprawdzić obecności z wyprzedzeniem.');
    requireCurrentYear(date);
    const { lesson, assignment, students } = requireLesson(req, date);
    const saved = savedStatuses(students, date, lesson.period);
    const canExcuse = req.user.role === 'admin' || isHomeroomTeacher(db, req.user, assignment.classId);

    for (const { studentId, status } of entries) {
      if (!saved.has(studentId)) throw new HttpError(400, 'Uczeń nie należy do tej klasy.');
      if (status === 'excused' && saved.get(studentId) !== 'excused' && !canExcuse) {
        throw forbidden('Nieobecności usprawiedliwia wychowawca.');
      }
      if (status === 'absent' && saved.get(studentId) === 'excused' && !canExcuse) {
        throw forbidden('Usprawiedliwienie może cofnąć tylko wychowawca.');
      }
    }

    const upsert = db.prepare(`
      INSERT INTO attendance (student_id, subject_id, date, period, status, marked_by) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (student_id, date, period)
      DO UPDATE SET status = excluded.status, subject_id = excluded.subject_id, marked_by = excluded.marked_by`);
    transaction(db, () => {
      for (const { studentId, status } of entries) {
        upsert.run(studentId, assignment.subjectId, date, lesson.period, status, req.user.id);
      }
    });
    auditFromRequest(db, req, 'attendance.save', 'lesson', lesson.id, { date, count: entries.length });
    res.json({ ok: true });
  });

  router.get('/students/:id/attendance', (req, res) => {
    const { student, subjectIds, canExcuse } = requireStudentAccess(db, req.user, paramId(req));
    const rows = db
      .prepare(`
        SELECT t.id, t.date, t.period, t.status, t.subject_id AS subjectId, s.name AS subjectName
        FROM attendance t JOIN subjects s ON s.id = t.subject_id
        WHERE t.student_id = ? AND t.date >= ? ORDER BY t.date DESC, t.period`)
      .all(student.id, yearStartDate())
      .filter((r) => !subjectIds || subjectIds.includes(r.subjectId));
    const summary = { present: 0, late: 0, absent: 0, excused: 0 };
    for (const r of rows) summary[r.status] += 1;
    res.json({
      student,
      canExcuse,
      summary,
      percent: rows.length ? Math.round(((summary.present + summary.late) / rows.length) * 100) : null,
      entries: rows.filter((r) => r.status !== 'present'),
    });
  });

  /** Excuses every unexcused hour of a student on one day. */
  router.post('/students/:id/excuse', staff, (req, res) => {
    const { date } = parse(dateQuery, req.body);
    requireCurrentYear(date);
    const { student, canExcuse } = requireStudentAccess(db, req.user, paramId(req));
    if (!canExcuse) throw forbidden('Nieobecności usprawiedliwia wychowawca.');
    const { changes } = db
      .prepare("UPDATE attendance SET status = 'excused' WHERE student_id = ? AND date = ? AND status = 'absent'")
      .run(student.id, date);
    auditFromRequest(db, req, 'attendance.excuse', 'user', student.id, { date, hours: Number(changes) });
    res.json({ excused: Number(changes) });
  });

  return router;
}
