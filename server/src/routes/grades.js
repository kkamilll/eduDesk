import express from 'express';
import { z } from 'zod';
import { requireRole } from '../middleware/auth.js';
import { auditFromRequest } from '../security/audit.js';
import { buildSafeCsv } from '../security/csv.js';
import { HttpError, forbidden, notFound, paramId, parse, transaction } from '../utils/http.js';
import { classStudents, isHomeroomTeacher, requireOwnAssignment, requireStudentAccess } from '../utils/access.js';
import { GRADE_VALUES, gradeLabel, gradingPeriods, periodRange, termOf, weightedAverage, yearStartDate, zId, zTerm } from '../utils/school.js';

const gradeFields = z.object({
  value: z.number().refine((v) => GRADE_VALUES.includes(v), 'Nieprawidłowa ocena.'),
  weight: z.number().int().min(1).max(5),
  category: z.enum(['Sprawdzian', 'Kartkówka', 'Odpowiedź ustna', 'Praca domowa', 'Aktywność', 'Projekt']),
  description: z.string().trim().max(200).default(''),
});
const newGrade = gradeFields.extend({ assignmentId: zId, studentId: zId });
const termQuery = z.object({ term: zTerm.optional() });

const finalsSchema = z.object({
  entries: z
    .array(z.object({ studentId: zId, period: z.string().max(11), value: z.number().int().min(1).max(6).nullable() }))
    .min(1)
    .max(300),
});

const GRADE_COLUMNS = `g.id, g.student_id AS studentId, g.subject_id AS subjectId, g.value, g.weight, g.category, g.description,
  g.created_at AS createdAt, u.full_name AS teacherName`;

export function createGradesRouter(db) {
  const router = express.Router();
  const staff = requireRole('admin', 'teacher');

  function gradebook(req) {
    const assignment = requireOwnAssignment(db, req.user, paramId(req));
    const term = parse(termQuery, req.query).term ?? termOf();
    const grades = db
      .prepare(`
        SELECT ${GRADE_COLUMNS} FROM grades g
        JOIN users u ON u.id = g.teacher_id JOIN students s ON s.user_id = g.student_id
        WHERE s.class_id = ? AND g.subject_id = ? AND g.term = ? ORDER BY g.created_at, g.id`)
      .all(assignment.classId, assignment.subjectId, term);
    const students = classStudents(db, assignment.classId).map((student) => {
      const own = grades.filter((g) => g.studentId === student.id);
      return { ...student, grades: own, average: weightedAverage(own) };
    });
    return { assignment, term, students };
  }

  /** Final grades of one student in one subject, keyed by period. */
  function finalsOf(studentId, subjectId, term) {
    const stmt = db.prepare('SELECT value FROM final_grades WHERE student_id = ? AND subject_id = ? AND period = ?');
    return Object.fromEntries(gradingPeriods(term).map((p) => [p.id, stmt.get(studentId, subjectId, p.id)?.value ?? null]));
  }

  router.get('/gradebook/:id/finals', staff, (req, res) => {
    const assignment = requireOwnAssignment(db, req.user, paramId(req));
    const periods = gradingPeriods();
    const stmt = db.prepare('SELECT value, weight, term FROM grades WHERE student_id = ? AND subject_id = ?');
    const students = classStudents(db, assignment.classId).map((student) => {
      const grades = stmt.all(student.id, assignment.subjectId);
      return {
        ...student,
        finals: finalsOf(student.id, assignment.subjectId),
        // A term id starts with its year, so the year period matches grades of both terms
        averages: Object.fromEntries(periods.map((p) => [p.id, weightedAverage(grades.filter((g) => g.term.startsWith(p.id)))])),
      };
    });
    res.json({ assignment, periods, students });
  });

  function requireGradable(entries, classId) {
    const students = new Set(classStudents(db, classId).map((s) => s.id));
    const open = new Set(gradingPeriods().filter((p) => p.open).map((p) => p.id));
    for (const { studentId, period } of entries) {
      if (!students.has(studentId)) throw new HttpError(400, 'Ten uczeń nie należy do wybranej klasy.');
      if (!open.has(period)) throw new HttpError(400, 'W tym okresie nie można teraz wystawiać ocen.');
    }
  }

  /** Saves only the listed grades; null withdraws a grade. */
  router.put('/gradebook/:id/finals', staff, (req, res) => {
    const { entries } = parse(finalsSchema, req.body);
    const assignment = requireOwnAssignment(db, req.user, paramId(req));
    requireGradable(entries, assignment.classId);

    const changes = [];
    transaction(db, () => {
      const remove = db.prepare('DELETE FROM final_grades WHERE student_id = ? AND subject_id = ? AND period = ?');
      const save = db.prepare(`
        INSERT INTO final_grades (student_id, subject_id, period, value, teacher_id) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (student_id, subject_id, period)
        DO UPDATE SET value = excluded.value, teacher_id = excluded.teacher_id, updated_at = datetime('now')`);
      for (const { studentId, period, value } of entries) {
        const from = finalsOf(studentId, assignment.subjectId)[period];
        if (from === value) continue;
        if (value === null) remove.run(studentId, assignment.subjectId, period);
        else save.run(studentId, assignment.subjectId, period, value, req.user.id);
        changes.push({ studentId, subject: assignment.subjectName, period, from, to: value });
      }
    });
    for (const change of changes) auditFromRequest(db, req, 'final_grade.save', 'user', change.studentId, change);
    res.json({ saved: changes.length });
  });

  function conductOf(studentId, term) {
    const stmt = db.prepare('SELECT value FROM conduct_grades WHERE student_id = ? AND period = ?');
    return Object.fromEntries(gradingPeriods(term).map((p) => [p.id, stmt.get(studentId, p.id)?.value ?? null]));
  }

  /** Whole-class matters belong to the homeroom teacher, whether or not they teach the class a subject. */
  function requireHomeroomClass(req) {
    const classId = paramId(req);
    if (req.user.role !== 'admin' && !isHomeroomTeacher(db, req.user, classId)) {
      throw forbidden('To może zrobić tylko wychowawca klasy.');
    }
    if (!db.prepare('SELECT 1 FROM classes WHERE id = ?').get(classId)) throw notFound('Nie znaleziono klasy.');
    return classId;
  }

  router.get('/classes/:id/conduct', staff, (req, res) => {
    const classId = requireHomeroomClass(req);
    const attendance = db.prepare(`
      SELECT COALESCE(SUM(status = 'absent'), 0) AS unexcused, COALESCE(SUM(status = 'late'), 0) AS late
      FROM attendance WHERE student_id = ? AND date >= ?`);
    const students = classStudents(db, classId).map((s) => ({ ...s, finals: conductOf(s.id), ...attendance.get(s.id, yearStartDate()) }));
    res.json({ periods: gradingPeriods(), students });
  });

  router.put('/classes/:id/conduct', staff, (req, res) => {
    const { entries } = parse(finalsSchema, req.body);
    requireGradable(entries, requireHomeroomClass(req));
    const changes = [];
    transaction(db, () => {
      const remove = db.prepare('DELETE FROM conduct_grades WHERE student_id = ? AND period = ?');
      const save = db.prepare(`
        INSERT INTO conduct_grades (student_id, period, value, teacher_id) VALUES (?, ?, ?, ?)
        ON CONFLICT (student_id, period)
        DO UPDATE SET value = excluded.value, teacher_id = excluded.teacher_id, updated_at = datetime('now')`);
      for (const { studentId, period, value } of entries) {
        const from = conductOf(studentId)[period];
        if (from === value) continue;
        if (value === null) remove.run(studentId, period);
        else save.run(studentId, period, value, req.user.id);
        changes.push({ studentId, period, from, to: value });
      }
    });
    for (const change of changes) auditFromRequest(db, req, 'conduct_grade.save', 'user', change.studentId, change);
    res.json({ saved: changes.length });
  });

  /** Printable summary: every final grade of the class in one period. */
  router.get('/classes/:id/report', staff, (req, res) => {
    const classId = requireHomeroomClass(req);
    const periods = gradingPeriods();
    const requested = parse(z.object({ period: z.string().optional() }), req.query).period ?? termOf();
    const period = periods.find((p) => p.id === requested);
    if (!period) throw new HttpError(400, 'Nieprawidłowy okres.');

    const info = db
      .prepare('SELECT c.name, u.full_name AS homeroomTeacher FROM classes c LEFT JOIN users u ON u.id = c.homeroom_teacher_id WHERE c.id = ?')
      .get(classId);
    // Subjects taught now, plus dropped ones that still have a grade in this period
    const subjects = db
      .prepare(`
        SELECT id, name FROM subjects
        WHERE id IN (SELECT subject_id FROM assignments WHERE class_id = ?)
           OR id IN (SELECT f.subject_id FROM final_grades f JOIN students s ON s.user_id = f.student_id
                     JOIN users u ON u.id = s.user_id WHERE s.class_id = ? AND f.period = ? AND u.is_active = 1)
        ORDER BY name`)
      .all(classId, classId, period.id);
    const gradesOf = db.prepare('SELECT subject_id AS subjectId, value FROM final_grades WHERE student_id = ? AND period = ?');
    const attendanceOf = db.prepare(`
      SELECT COUNT(*) AS total, SUM(status IN ('present', 'late')) AS present, COALESCE(SUM(status = 'absent'), 0) AS unexcused
      FROM attendance WHERE student_id = ? AND date BETWEEN ? AND ?`);
    const { from, to } = periodRange(period.id);
    const average = (values) => weightedAverage(values.map((value) => ({ value, weight: 1 })));

    const students = classStudents(db, classId).map((s) => {
      const grades = Object.fromEntries(gradesOf.all(s.id, period.id).map((g) => [g.subjectId, g.value]));
      const attendance = attendanceOf.get(s.id, from, to);
      return {
        ...s,
        grades,
        conduct: conductOf(s.id)[period.id],
        average: average(Object.values(grades)),
        attendancePercent: attendance.total ? Math.round((attendance.present / attendance.total) * 100) : null,
        unexcused: attendance.unexcused,
      };
    });
    res.json({
      class: info,
      period,
      periods,
      subjects: subjects.map((s) => ({ ...s, average: average(students.map((x) => x.grades[s.id]).filter(Boolean)) })),
      students,
      missing: students.reduce((n, s) => n + subjects.filter((x) => !s.grades[x.id]).length + (s.conduct ? 0 : 1), 0),
    });
  });

  router.get('/gradebook/:id', staff, (req, res) => res.json(gradebook(req)));

  router.get('/gradebook/:id/export', staff, (req, res) => {
    const { assignment, term, students } = gradebook(req);
    const csv = buildSafeCsv(
      ['Uczeń', 'Oceny', 'Średnia', 'Ocena semestralna', 'Ocena końcowa'],
      students.map((s) => {
        const finals = finalsOf(s.id, assignment.subjectId, term);
        return [s.fullName, s.grades.map((g) => gradeLabel(g.value)).join(' '), s.average?.toFixed(2) ?? '', finals[term], finals[term.slice(0, 9)]];
      })
    );
    auditFromRequest(db, req, 'grades.export', 'assignment', assignment.id, { term });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="oceny.csv"');
    res.send(csv);
  });

  router.post('/grades', staff, (req, res) => {
    const data = parse(newGrade, req.body);
    const assignment = requireOwnAssignment(db, req.user, data.assignmentId);
    if (!classStudents(db, assignment.classId).some((s) => s.id === data.studentId)) {
      throw new HttpError(400, 'Ten uczeń nie należy do wybranej klasy.');
    }
    const { lastInsertRowid } = db
      .prepare('INSERT INTO grades (student_id, subject_id, teacher_id, term, value, weight, category, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(data.studentId, assignment.subjectId, req.user.id, termOf(), data.value, data.weight, data.category, data.description);
    auditFromRequest(db, req, 'grade.create', 'grade', lastInsertRowid, { studentId: data.studentId, value: data.value });
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  /** A grade may be changed by whoever currently teaches that subject to the student's class. */
  function requireEditableGrade(req) {
    const grade = db
      .prepare(`
        SELECT g.*, a.teacher_id AS current_teacher FROM grades g
        JOIN students s ON s.user_id = g.student_id
        LEFT JOIN assignments a ON a.class_id = s.class_id AND a.subject_id = g.subject_id
        WHERE g.id = ?`)
      .get(paramId(req));
    if (!grade) throw notFound('Nie znaleziono oceny.');
    if (req.user.role !== 'admin' && grade.current_teacher !== req.user.id) throw forbidden();
    if (grade.term.slice(0, 9) !== termOf().slice(0, 9)) throw new HttpError(400, 'Oceny z poprzedniego roku szkolnego są zamknięte.');
    return grade;
  }

  router.patch('/grades/:id', staff, (req, res) => {
    const grade = requireEditableGrade(req);
    const data = parse(gradeFields, req.body);
    db.prepare('UPDATE grades SET value = ?, weight = ?, category = ?, description = ? WHERE id = ?').run(
      data.value, data.weight, data.category, data.description, grade.id
    );
    auditFromRequest(db, req, 'grade.update', 'grade', grade.id, { studentId: grade.student_id, from: grade.value, to: data.value });
    res.json({ ok: true });
  });

  router.delete('/grades/:id', staff, (req, res) => {
    const grade = requireEditableGrade(req);
    db.prepare('DELETE FROM grades WHERE id = ?').run(grade.id);
    auditFromRequest(db, req, 'grade.delete', 'grade', grade.id, { studentId: grade.student_id, value: grade.value });
    res.json({ ok: true });
  });

  router.get('/students/:id/grades', (req, res) => {
    const { student, subjectIds } = requireStudentAccess(db, req.user, paramId(req));
    const term = parse(termQuery, req.query).term ?? termOf();
    const grades = db
      .prepare(`SELECT ${GRADE_COLUMNS} FROM grades g JOIN users u ON u.id = g.teacher_id
                WHERE g.student_id = ? AND g.term = ? ORDER BY g.created_at, g.id`)
      .all(student.id, term);
    // Subjects of the current class, plus any the student already has grades in
    const subjects = db
      .prepare(`
        SELECT id, name FROM subjects
        WHERE id IN (SELECT subject_id FROM assignments WHERE class_id = ?)
           OR id IN (SELECT subject_id FROM grades WHERE student_id = ? AND term = ?)
           OR id IN (SELECT subject_id FROM final_grades WHERE student_id = ? AND period LIKE ?)
        ORDER BY name`)
      .all(student.classId, student.id, term, student.id, `${term.slice(0, 9)}%`)
      .filter((s) => !subjectIds || subjectIds.includes(s.id))
      .map((s) => {
        const own = grades.filter((g) => g.subjectId === s.id);
        return { ...s, grades: own, average: weightedAverage(own), finals: finalsOf(student.id, s.id, term) };
      });
    // A subject teacher (limited subjectIds) does not see conduct
    res.json({ student, term, periods: gradingPeriods(term), subjects, conduct: subjectIds ? null : conductOf(student.id, term) });
  });

  return router;
}
