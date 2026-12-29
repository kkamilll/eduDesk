import { forbidden, notFound } from './http.js';

/** Assignment = one subject taught to one class by one teacher. */
export function getAssignment(db, id) {
  const row = db
    .prepare(`
      SELECT a.id, a.class_id AS classId, a.subject_id AS subjectId, a.teacher_id AS teacherId,
             c.name AS className, s.name AS subjectName, u.full_name AS teacherName
      FROM assignments a
      JOIN classes c ON c.id = a.class_id
      JOIN subjects s ON s.id = a.subject_id
      JOIN users u ON u.id = a.teacher_id
      WHERE a.id = ?`)
    .get(id);
  if (!row) throw notFound('Nie znaleziono przydziału.');
  return row;
}

export function requireOwnAssignment(db, user, id) {
  const assignment = getAssignment(db, id);
  if (user.role !== 'admin' && assignment.teacherId !== user.id) {
    throw forbidden('To nie jest Twój przedmiot w tej klasie.');
  }
  return assignment;
}

export function isHomeroomTeacher(db, user, classId) {
  return Boolean(db.prepare('SELECT 1 FROM classes WHERE id = ? AND homeroom_teacher_id = ?').get(classId, user.id));
}

/** Classes the user may see. null means every class. */
export function visibleClassIds(db, user) {
  const queries = {
    student: 'SELECT class_id AS id FROM students WHERE user_id = ?',
    parent: 'SELECT s.class_id AS id FROM parent_students p JOIN students s ON s.user_id = p.student_id WHERE p.parent_id = ?',
  };
  if (!queries[user.role]) return null;
  return db.prepare(queries[user.role]).all(user.id).map((r) => r.id);
}

/** Classes a member of staff works with: teaches, or is the homeroom teacher of. null means every class. */
export function staffClassIds(db, user) {
  if (user.role === 'admin') return null;
  return db
    .prepare('SELECT class_id AS id FROM assignments WHERE teacher_id = ? UNION SELECT id FROM classes WHERE homeroom_teacher_id = ?')
    .all(user.id, user.id)
    .map((r) => r.id);
}

/**
 * Checks access to a student's records. subjectIds is null when every subject is visible;
 * a subject teacher sees only the subjects they teach in that class.
 */
export function requireStudentAccess(db, user, studentId) {
  const student = db
    .prepare(`
      SELECT s.user_id AS id, u.full_name AS fullName, s.class_id AS classId, c.name AS className,
             c.homeroom_teacher_id AS homeroomTeacherId, h.full_name AS homeroomTeacher
      FROM students s
      JOIN users u ON u.id = s.user_id
      JOIN classes c ON c.id = s.class_id
      LEFT JOIN users h ON h.id = c.homeroom_teacher_id
      WHERE s.user_id = ?`)
    .get(studentId);

  let subjectIds = null;
  let allowed = false;
  if (student) {
    if (user.role === 'admin') allowed = true;
    else if (user.role === 'student') allowed = user.id === studentId;
    else if (user.role === 'parent') {
      allowed = Boolean(db.prepare('SELECT 1 FROM parent_students WHERE parent_id = ? AND student_id = ?').get(user.id, studentId));
    } else if (user.role === 'teacher') {
      allowed = student.homeroomTeacherId === user.id;
      if (!allowed) {
        subjectIds = db
          .prepare('SELECT subject_id AS id FROM assignments WHERE class_id = ? AND teacher_id = ?')
          .all(student.classId, user.id)
          .map((r) => r.id);
        allowed = subjectIds.length > 0;
      }
    }
  }
  // Same answer for "does not exist" and "not yours", so ids cannot be probed
  if (!allowed) throw notFound('Nie znaleziono ucznia.');
  return { student, subjectIds, canExcuse: user.role === 'admin' || student.homeroomTeacherId === user.id };
}

export function classStudents(db, classId) {
  return db
    .prepare(`
      SELECT u.id, u.full_name AS fullName FROM students s JOIN users u ON u.id = s.user_id
      WHERE s.class_id = ? AND u.is_active = 1 ORDER BY u.sort_name`)
    .all(classId);
}
