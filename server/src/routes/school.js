import express from 'express';
import { z } from 'zod';
import { requireRole } from '../middleware/auth.js';
import { forbidden, parse } from '../utils/http.js';
import { classStudents, requireStudentAccess, staffClassIds, visibleClassIds } from '../utils/access.js';
import { PERIODS, addDays, termOf, today, weekdayOf, weightedAverage, yearStartDate, zId } from '../utils/school.js';

const LESSON_SQL = `
  SELECT l.id, l.weekday, l.period, l.room, a.id AS assignmentId, a.class_id AS classId, c.name AS className,
         s.name AS subjectName, u.full_name AS teacherName
  FROM lessons l
  JOIN assignments a ON a.id = l.assignment_id
  JOIN classes c ON c.id = a.class_id
  JOIN subjects s ON s.id = a.subject_id
  JOIN users u ON u.id = a.teacher_id`;

export function createSchoolRouter(db) {
  const router = express.Router();

  /** What the interface needs for its pickers, limited to what this user may see. */
  router.get('/meta', (req, res) => {
    const { user } = req;
    const visible = visibleClassIds(db, user);
    const working = staffClassIds(db, user);
    const classes = db
      .prepare('SELECT id, name, homeroom_teacher_id AS homeroomTeacherId FROM classes ORDER BY name')
      .all()
      .filter((c) => !visible || visible.includes(c.id))
      .map((c) => ({ ...c, isMine: visible === null && (working === null || working.includes(c.id)) }));

    const isStaff = user.role === 'admin' || user.role === 'teacher';
    const assignments = isStaff
      ? db
          .prepare(`
            SELECT a.id, a.class_id AS classId, c.name AS className, a.subject_id AS subjectId, s.name AS subjectName,
                   a.teacher_id AS teacherId, u.full_name AS teacherName
            FROM assignments a
            JOIN classes c ON c.id = a.class_id JOIN subjects s ON s.id = a.subject_id JOIN users u ON u.id = a.teacher_id
            WHERE ? = 'admin' OR a.teacher_id = ?
            ORDER BY c.name, s.name`)
          .all(user.role, user.id)
      : [];

    const students = isStaff
      ? []
      : db
          .prepare(`
            SELECT s.user_id AS id, u.full_name AS fullName, s.class_id AS classId, c.name AS className
            FROM students s JOIN users u ON u.id = s.user_id JOIN classes c ON c.id = s.class_id
            WHERE s.user_id = ? OR s.user_id IN (SELECT student_id FROM parent_students WHERE parent_id = ?)
            ORDER BY u.sort_name`)
          .all(user.id, user.id);

    res.json({ today: today(), term: termOf(), periods: PERIODS, classes, assignments, students });
  });

  router.get('/classes/:id/students', requireRole('admin', 'teacher'), (req, res) => {
    const classId = parse(zId, req.params.id);
    const working = staffClassIds(db, req.user);
    if (working && !working.includes(classId)) throw forbidden('Nie uczysz w tej klasie.');
    res.json({ students: classStudents(db, classId) });
  });

  router.get('/dashboard', (req, res) => {
    const { user } = req;
    const date = today();
    const weekday = weekdayOf(date);

    if (user.role === 'admin') {
      const count = (sql, ...args) => db.prepare(sql).get(...args).n;
      const attendance = db
        .prepare(`
          SELECT c.name, SUM(t.status IN ('present', 'late')) AS present, COUNT(*) AS total
          FROM attendance t JOIN students s ON s.user_id = t.student_id JOIN classes c ON c.id = s.class_id
          WHERE t.date > ? GROUP BY c.id ORDER BY c.name`)
        .all(addDays(date, -30))
        .map((r) => ({ name: r.name, percent: Math.round((r.present / r.total) * 100) }));
      return res.json({
        stats: {
          students: count("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND is_active = 1"),
          teachers: count("SELECT COUNT(*) AS n FROM users WHERE role = 'teacher' AND is_active = 1"),
          classes: count('SELECT COUNT(*) AS n FROM classes'),
          absentToday: count("SELECT COUNT(DISTINCT student_id) AS n FROM attendance WHERE date = ? AND status IN ('absent', 'excused')", date),
        },
        attendance,
      });
    }

    if (user.role === 'teacher') {
      const lessons = db
        .prepare(`${LESSON_SQL} WHERE a.teacher_id = ? AND l.weekday = ? ORDER BY l.period`)
        .all(user.id, weekday)
        .map((lesson) => ({
          ...lesson,
          attendanceTaken: Boolean(
            db
              .prepare(`SELECT 1 FROM attendance t JOIN students s ON s.user_id = t.student_id
                        WHERE t.date = ? AND t.period = ? AND s.class_id = ? LIMIT 1`)
              .get(date, lesson.period, lesson.classId)
          ),
        }));
      const unexcused = db
        .prepare(`
          SELECT u.id, u.full_name AS fullName, COUNT(*) AS hours
          FROM attendance t
          JOIN students s ON s.user_id = t.student_id JOIN classes c ON c.id = s.class_id JOIN users u ON u.id = s.user_id
          WHERE c.homeroom_teacher_id = ? AND t.status = 'absent' AND t.date >= ? AND u.is_active = 1
          GROUP BY u.id ORDER BY hours DESC, u.sort_name LIMIT 8`)
        .all(user.id, yearStartDate());
      return res.json({ lessons, unexcused });
    }

    const { studentId } = parse(z.object({ studentId: zId }), { studentId: req.query.studentId ?? user.id });
    const { student } = requireStudentAccess(db, user, studentId);
    const lessons = db.prepare(`${LESSON_SQL} WHERE a.class_id = ? AND l.weekday = ? ORDER BY l.period`).all(student.classId, weekday);
    const grades = db
      .prepare(`
        SELECT g.id, g.value, g.weight, g.category, g.description, g.created_at AS createdAt, g.subject_id AS subjectId, s.name AS subjectName
        FROM grades g JOIN subjects s ON s.id = g.subject_id
        WHERE g.student_id = ? AND g.term = ? ORDER BY g.created_at DESC, g.id DESC`)
      .all(studentId, termOf());
    const bySubject = Object.values(Object.groupBy(grades, (g) => g.subjectId)).map(weightedAverage);
    const totals = db
      .prepare(`
        SELECT COUNT(*) AS total, SUM(status IN ('present', 'late')) AS present, SUM(status = 'absent') AS unexcused
        FROM attendance WHERE student_id = ? AND date >= ?`)
      .get(studentId, yearStartDate());
    return res.json({
      student,
      lessons,
      recentGrades: grades.slice(0, 6),
      average: weightedAverage(bySubject.map((value) => ({ value, weight: 1 }))),
      attendancePercent: totals.total ? Math.round((totals.present / totals.total) * 100) : null,
      unexcused: totals.unexcused ?? 0,
    });
  });

  return router;
}
