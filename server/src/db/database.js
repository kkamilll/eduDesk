import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function initDatabase(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      sort_name TEXT NOT NULL, -- "surname first" key with Polish letters folded, see sortName()
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student', 'parent')),
      is_active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 0, -- 1 = the password was set by someone else
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      ip_address TEXT,
      user_agent TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      homeroom_teacher_id INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE
    );

    CREATE TABLE IF NOT EXISTS students (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id)
    );
    CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);

    CREATE TABLE IF NOT EXISTS parent_students (
      parent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(user_id) ON DELETE CASCADE,
      PRIMARY KEY (parent_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id),
      subject_id INTEGER NOT NULL REFERENCES subjects(id),
      teacher_id INTEGER NOT NULL REFERENCES users(id),
      UNIQUE (class_id, subject_id)
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 5),
      period INTEGER NOT NULL CHECK (period BETWEEN 1 AND 8),
      room TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_lessons_slot ON lessons(weekday, period);

    -- Grades and attendance point at the subject, not at the assignment or lesson,
    -- so changing the timetable or the teacher never touches the history.
    CREATE TABLE IF NOT EXISTS grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(user_id),
      subject_id INTEGER NOT NULL REFERENCES subjects(id),
      teacher_id INTEGER NOT NULL REFERENCES users(id),
      term TEXT NOT NULL,
      value REAL NOT NULL,
      weight INTEGER NOT NULL CHECK (weight BETWEEN 1 AND 5),
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(student_id, term);

    -- period is a term ("2026/2027-1") or a whole school year ("2026/2027")
    CREATE TABLE IF NOT EXISTS final_grades (
      student_id INTEGER NOT NULL REFERENCES students(user_id),
      subject_id INTEGER NOT NULL REFERENCES subjects(id),
      period TEXT NOT NULL,
      value INTEGER NOT NULL CHECK (value BETWEEN 1 AND 6),
      teacher_id INTEGER NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (student_id, subject_id, period)
    );

    -- 6 = wzorowe ... 1 = naganne; period as in final_grades
    CREATE TABLE IF NOT EXISTS conduct_grades (
      student_id INTEGER NOT NULL REFERENCES students(user_id),
      period TEXT NOT NULL,
      value INTEGER NOT NULL CHECK (value BETWEEN 1 AND 6),
      teacher_id INTEGER NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (student_id, period)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(user_id),
      subject_id INTEGER NOT NULL REFERENCES subjects(id),
      date TEXT NOT NULL,
      period INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
      marked_by INTEGER NOT NULL REFERENCES users(id),
      UNIQUE (student_id, date, period)
    );
    CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id),
      author_id INTEGER NOT NULL REFERENCES users(id),
      type TEXT NOT NULL CHECK (type IN ('test', 'quiz', 'homework', 'other')),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_class ON events(class_id, date);

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id INTEGER NOT NULL REFERENCES users(id),
      audience TEXT NOT NULL CHECK (audience IN ('all', 'staff', 'class')),
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK ((audience = 'class') = (class_id IS NOT NULL))
    );
  `);
  // Databases created before this column existed
  if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'must_change_password')) {
    db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0');
  }
  return db;
}

const FOLD = { ą: 'a~', ć: 'c~', ę: 'e~', ł: 'l~', ń: 'n~', ó: 'o~', ś: 's~', ź: 'z~', ż: 'z~~' };

/** Sort key: surname first, Polish letters right after their base letter (SQLite sorts by code point). */
export function sortName(fullName) {
  const parts = fullName.trim().toLowerCase().split(/\s+/);
  return [parts.pop(), ...parts].join(' ').replace(/[ąćęłńóśźż]/g, (c) => FOLD[c]);
}

/** A new account must change its starting password at first sign-in, unless told otherwise. */
export function insertUser(db, { email, fullName, passwordHash, role, mustChangePassword = true }) {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO users (email, full_name, sort_name, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?, ?)')
    .run(email, fullName, sortName(fullName), passwordHash, role, Number(mustChangePassword));
  return Number(lastInsertRowid);
}
