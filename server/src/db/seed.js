import { hashPassword, validatePasswordStrength, verifyPassword } from '../security/password.js';
import { transaction } from '../utils/http.js';
import { addDays, termOf, today, weekdayOf, weightedAverage } from '../utils/school.js';
import { insertUser } from './database.js';

const PASSWORDS = {
  admin: 'Admin!Szkola2026',
  teacher: 'Nauczyciel!2026',
  student: 'Uczen!Szkola2026',
  parent: 'Rodzic!Szkola2026',
};

const SUBJECTS = [
  ['Matematyka', 'Piotr Wiśniewski', '12'],
  ['Język polski', 'Ewa Kamińska', '21'],
  ['Język angielski', 'Marta Lewandowska', '14'],
  ['Informatyka', 'Tomasz Zieliński', '30'],
  ['Historia', 'Barbara Szymańska', '22'],
  ['Biologia', 'Krzysztof Woźniak', '17'],
  ['Fizyka', 'Agnieszka Dąbrowska', '18'],
  ['Wychowanie fizyczne', 'Marek Kozłowski', 'gim.'],
];

const CLASSES = {
  '1A': ['Jan Kowalski', 'Zofia Adamska', 'Antoni Baran', 'Hanna Czarnecka', 'Filip Duda', 'Maja Górska', 'Szymon Łukasik', 'Julia Żak'],
  '2A': ['Oliwia Kowalska', 'Jakub Mazur', 'Lena Nowicka', 'Michał Ostrowski', 'Alicja Pawlak', 'Adam Rutkowski', 'Emilia Sikora', 'Kacper Wilk'],
  '3A': ['Natalia Bąk', 'Igor Cieślak', 'Amelia Głowacka', 'Bartosz Jaworski', 'Wiktoria Krupa', 'Dawid Malinowski', 'Laura Sobczak', 'Oskar Zając'],
};

const ascii = (s) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const emailOf = (name) => `${ascii(name).replace(/\s+/g, '.')}@szkola.local`;

/** A database started with demo data must not go public: its passwords are in the README. */
function requireNoDemoAccounts(db) {
  const names = [...SUBJECTS.map(([, teacher]) => teacher), ...Object.values(CLASSES).flat()];
  const emails = [...['admin', 'nauczyciel', 'uczen', 'rodzic'].map((name) => `${name}@szkola.local`), ...names.map(emailOf)];
  const find = db.prepare('SELECT role, password_hash FROM users WHERE email = ? AND is_active = 1');
  const unsafe = emails.filter((email) => {
    const user = find.get(email);
    return user && verifyPassword(PASSWORDS[user.role], user.password_hash);
  });
  if (unsafe.length) {
    throw new Error(`Baza zawiera konta demo ze znanymi hasłami (${unsafe.length}, np. ${unsafe[0]}). Użyj nowej bazy (DB_PATH) albo zmień te hasła lub dezaktywuj konta.`);
  }
}

/** Development and tests get demo data; production gets only the administrator from .env. */
export function seedDatabase(db, config) {
  if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    if (config.isProd) requireNoDemoAccounts(db);
    return;
  }

  if (config.isProd) {
    const { email, name, password } = config.admin;
    if (!email || !password) {
      console.warn('[EduDesk] Baza jest pusta. Ustaw ADMIN_EMAIL i ADMIN_PASSWORD, aby utworzyć pierwsze konto.');
      return;
    }
    const strength = validatePasswordStrength(password);
    if (!strength.valid) throw new Error(`ADMIN_PASSWORD: ${strength.message}`);
    insertUser(db, { email: email.trim().toLowerCase(), fullName: name, passwordHash: hashPassword(password), role: 'admin' });
    return;
  }

  transaction(db, () => seedDemo(db));
}

function seedDemo(db) {
  // Fixed-seed generator: demo data looks the same on every machine
  let state = 42;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const pick = (list) => list[Math.floor(random() * list.length)];

  const hashes = Object.fromEntries(Object.entries(PASSWORDS).map(([role, p]) => [role, hashPassword(p)]));
  const addUser = (fullName, role, email = emailOf(fullName)) =>
    insertUser(db, { email, fullName, role, passwordHash: hashes[role], mustChangePassword: false });
  const insert = (sql) => {
    const stmt = db.prepare(sql);
    return (...args) => Number(stmt.run(...args).lastInsertRowid);
  };

  const adminId = addUser('Anna Nowak', 'admin', 'admin@szkola.local');

  const addSubject = insert('INSERT INTO subjects (name) VALUES (?)');
  const subjects = SUBJECTS.map(([name, teacher, room], i) => ({
    id: addSubject(name),
    teacherId: addUser(teacher, 'teacher', i === 0 ? 'nauczyciel@szkola.local' : undefined),
    room,
  }));

  const addClass = insert('INSERT INTO classes (name, homeroom_teacher_id) VALUES (?, ?)');
  const addStudent = insert('INSERT INTO students (user_id, class_id) VALUES (?, ?)');
  const addAssignment = insert('INSERT INTO assignments (class_id, subject_id, teacher_id) VALUES (?, ?, ?)');
  const addLesson = insert('INSERT INTO lessons (assignment_id, weekday, period, room) VALUES (?, ?, ?, ?)');
  const addGrade = insert(`INSERT INTO grades (student_id, subject_id, teacher_id, term, value, weight, category, description, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const addAttendance = insert('INSERT INTO attendance (student_id, subject_id, date, period, status, marked_by) VALUES (?, ?, ?, ?, ?, ?)');
  const addEvent = insert('INSERT INTO events (class_id, subject_id, author_id, type, title, description, date) VALUES (?, ?, ?, ?, ?, ?, ?)');

  const addFinalGrade = insert('INSERT INTO final_grades (student_id, subject_id, teacher_id, period, value) VALUES (?, ?, ?, ?, ?)');
  const addConduct = insert('INSERT INTO conduct_grades (student_id, period, value, teacher_id) VALUES (?, ?, ?, ?)');

  const now = today();
  const pastSchoolDays = Array.from({ length: 21 }, (_, i) => addDays(now, -i - 1)).filter((d) => weekdayOf(d) <= 5);
  const gradeKinds = [
    ['Sprawdzian', 'Sprawdzian z działu 1', 3],
    ['Kartkówka', 'Kartkówka z ostatnich lekcji', 2],
    ['Odpowiedź ustna', 'Odpowiedź przy tablicy', 2],
    ['Aktywność', 'Praca na lekcji', 1],
  ];

  Object.entries(CLASSES).forEach(([className, names], classIndex) => {
    const classId = addClass(className, subjects[classIndex].teacherId);
    const studentIds = names.map((name, i) => {
      const id = addUser(name, 'student', classIndex === 0 && i === 0 ? 'uczen@szkola.local' : undefined);
      addStudent(id, classId);
      return id;
    });

    const plan = []; // [weekday][period] -> subject
    const assignmentIds = subjects.map((s) => addAssignment(classId, s.id, s.teacherId));
    for (let weekday = 1; weekday <= 5; weekday++) {
      plan[weekday] = [];
      for (let period = 1; period <= 6; period++) {
        // The class offset keeps every teacher and room in one place at a time
        const index = (period + weekday * 3 + classIndex * 2) % subjects.length;
        plan[weekday][period] = subjects[index];
        addLesson(assignmentIds[index], weekday, period, subjects[index].room);
      }
    }

    for (const studentId of studentIds) {
      const level = 2.5 + random() * 2.5;
      for (const subject of subjects) {
        const own = [];
        gradeKinds.forEach(([category, description, weight], i) => {
          const raw = Math.min(6, Math.max(1, Math.round((level + random() * 2 - 1) * 2) / 2));
          const value = raw > 5.5 ? 6 : raw;
          own.push({ value, weight });
          addGrade(studentId, subject.id, subject.teacherId, termOf(now), value, weight, category, description,
            `${addDays(now, -18 + i * 5)} 09:00:00`);
        });
        // Mathematics is left for the demo teacher to fill in
        if (subject !== subjects[0]) addFinalGrade(studentId, subject.id, subject.teacherId, termOf(now), Math.round(weightedAverage(own)));
      }
      for (const date of pastSchoolDays) {
        const away = random() < 0.06;
        for (let period = 1; period <= 6; period++) {
          const subject = plan[weekdayOf(date)][period];
          const status = away ? pick(['absent', 'excused']) : random() < 0.03 ? 'late' : 'present';
          addAttendance(studentId, subject.id, date, period, status, subject.teacherId);
        }
      }
    }

    // Class 1A is left for the demo teacher to fill in
    if (classIndex > 0) studentIds.forEach((id, i) => addConduct(id, termOf(now), 6 - (i % 4), subjects[classIndex].teacherId));

    const nextSchoolDay = (offset) => {
      let date = addDays(now, offset);
      while (weekdayOf(date) > 5) date = addDays(date, 1);
      return date;
    };
    addEvent(classId, subjects[0].id, subjects[0].teacherId, 'test', 'Sprawdzian: funkcja liniowa', 'Zadania z działu 2, przynieś linijkę.', nextSchoolDay(6));
    addEvent(classId, subjects[1].id, subjects[1].teacherId, 'homework', 'Rozprawka', 'Minimum 200 słów.', nextSchoolDay(3));
    addEvent(classId, subjects[2].id, subjects[2].teacherId, 'quiz', 'Kartkówka: Present Perfect', '', nextSchoolDay(8));
  });

  const parentId = addUser('Maria Kowalska', 'parent', 'rodzic@szkola.local');
  const link = db.prepare('INSERT INTO parent_students (parent_id, student_id) SELECT ?, id FROM users WHERE full_name = ?');
  link.run(parentId, 'Jan Kowalski');
  link.run(parentId, 'Oliwia Kowalska');

  const addAnnouncement = insert('INSERT INTO announcements (author_id, audience, class_id, title, body) VALUES (?, ?, ?, ?, ?)');
  addAnnouncement(adminId, 'staff', null, 'Rada pedagogiczna', 'Spotkanie w środę o 15:30 w pokoju nauczycielskim.');
  addAnnouncement(subjects[0].teacherId, 'class', 1, 'Wycieczka klasowa', 'Proszę o zgody rodziców do końca przyszłego tygodnia.');
  addAnnouncement(adminId, 'all', null, 'Zebranie z rodzicami', 'Zapraszamy na zebranie w czwartek o 17:00. Listy sal będą przy wejściu.');
}
