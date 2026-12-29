import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { initDatabase } from '../src/db/database.js';
import { seedDatabase } from '../src/db/seed.js';
import { createCsrfMiddleware } from '../src/security/csrf.js';
import { addDays, gradeLabel, gradingPeriods, periodRange, termOf, today, weekdayOf, weightedAverage } from '../src/utils/school.js';

let server;
let baseUrl;
let db;
const users = {};

const PASSWORDS = {
  admin: 'Admin!Szkola2026',
  nauczyciel: 'Nauczyciel!2026',
  uczen: 'Uczen!Szkola2026',
  rodzic: 'Rodzic!Szkola2026',
};

async function api(who, method, path, body, headers = {}) {
  const session = users[who];
  const res = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(session && { Cookie: session.cookie, 'X-CSRF-Token': session.csrf }),
      ...(body && { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body && JSON.stringify(body),
  });
  const json = res.headers.get('content-type')?.includes('json');
  return { status: res.status, headers: res.headers, data: json ? await res.json() : await res.text() };
}

async function login(email, password) {
  const res = await api(null, 'POST', '/auth/login', { email, password });
  return { ...res, session: { cookie: res.headers.get('set-cookie')?.split(';')[0], csrf: res.data.csrfToken, id: res.data.user?.id } };
}

const id = (sql, ...args) => db.prepare(sql).get(...args).id;
const userId = (name) => id('SELECT id FROM users WHERE full_name = ?', name);
const classId = (name) => id('SELECT id FROM classes WHERE name = ?', name);
const assignmentId = (className, subject) =>
  id('SELECT a.id FROM assignments a JOIN classes c ON c.id = a.class_id JOIN subjects s ON s.id = a.subject_id WHERE c.name = ? AND s.name = ?', className, subject);
const grade = { value: 4.5, weight: 2, category: 'Kartkówka', description: 'test' };

before(async () => {
  const created = createApp({ dbPath: ':memory:', nodeEnv: 'test', disableRateLimit: true });
  db = created.db;
  await new Promise((resolve) => { server = created.app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  for (const [name, password] of Object.entries(PASSWORDS)) {
    const res = await login(`${name}@szkola.local`, password);
    assert.equal(res.status, 200, name);
    users[name] = res.session;
  }
  users.polonistka = (await login('ewa.kaminska@szkola.local', PASSWORDS.nauczyciel)).session;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

describe('zasady szkolne', () => {
  it('wyznacza semestr z daty', () => {
    assert.equal(termOf('2026-09-01'), '2026/2027-1');
    assert.equal(termOf('2027-01-31'), '2026/2027-1');
    assert.equal(termOf('2027-02-01'), '2026/2027-2');
    assert.equal(termOf('2027-08-31'), '2026/2027-2');
  });
  it('liczy średnią ważoną i opisuje oceny', () => {
    assert.equal(weightedAverage([{ value: 5, weight: 3 }, { value: 2, weight: 1 }]), 4.25);
    assert.equal(weightedAverage([]), null);
    assert.deepEqual([4.5, 4.75, 3].map(gradeLabel), ['4+', '5-', '3']);
  });
  it('plan demo nie ma konfliktów nauczycieli ani sal', () => {
    const clash = db.prepare(`SELECT 1 FROM lessons l JOIN assignments a ON a.id = l.assignment_id
      GROUP BY l.weekday, l.period, a.teacher_id HAVING COUNT(*) > 1
      UNION SELECT 1 FROM lessons GROUP BY weekday, period, room HAVING COUNT(*) > 1`).get();
    assert.equal(clash, undefined);
  });
});

describe('bezpieczeństwo', () => {
  it('wymaga logowania i tokenu CSRF', async () => {
    assert.equal((await api(null, 'GET', '/meta')).status, 401);
    assert.equal((await api('admin', 'POST', '/admin/subjects', { name: 'Chemia' }, { 'X-CSRF-Token': 'zly' })).status, 403);
    assert.equal((await api('admin', 'POST', '/admin/subjects', { name: 'Chemia' }, { Origin: 'https://evil.example' })).status, 403);
  });
  it('blokuje konto po 5 błędnych hasłach', async () => {
    const email = 'oskar.zajac@szkola.local';
    for (let i = 0; i < 5; i++) assert.equal((await login(email, 'zle')).status, 401);
    assert.equal((await login(email, PASSWORDS.uczen)).status, 423);
  });
  it('nieznany e-mail blokuje się tak samo jak prawdziwe konto', async () => {
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push((await login('nie.istnieje@szkola.local', 'zle')).status);
    assert.deepEqual(answers, [401, 401, 401, 401, 401, 423]);
  });
  it('limit prób obejmuje całą sieć IPv6, a nie pojedynczy adres', async () => {
    const { app, db: other } = createApp({ dbPath: ':memory:', nodeEnv: 'production', clientOrigin: 'https://x.pl', trustProxy: true, admin: {} });
    const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const statuses = [];
    for (let i = 1; i <= 21; i++) {
      const res = await fetch(`http://127.0.0.1:${srv.address().port}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `2001:db8::${i}` },
        body: JSON.stringify({ email: `a${i}@x.pl`, password: 'zle' }),
      });
      statuses.push(res.status);
    }
    srv.closeAllConnections();
    await new Promise((resolve) => srv.close(resolve));
    other.close();
    assert.equal(statuses[19], 401);
    assert.equal(statuses[20], 429);
  });
  it('nie uruchamia się z niebezpieczną konfiguracją', () => {
    const start = (options) => () => createApp({ dbPath: ':memory:', ...options });
    assert.throws(start({ nodeEnv: 'development', host: '0.0.0.0' }), /Konta demo/);
    assert.throws(start({ nodeEnv: 'development', trustProxy: true }), /Konta demo/);
    assert.throws(start({ nodeEnv: 'production', clientOrigin: '' }), /CLIENT_ORIGIN/);
    assert.throws(start({ nodeEnv: 'test', sessionTtlHours: 'abc' }), /SESSION_TTL_HOURS/);
  });
  it('w produkcji odrzuca bazę z kontami demo i żądania z localhost', () => {
    assert.throws(() => seedDatabase(db, { isProd: true }), /konta demo/);
    const config = loadConfig({ nodeEnv: 'production', clientOrigin: 'https://dziennik.example.com/' });
    assert.equal(config.cookieName, '__Host-edu_session');
    const check = (origin) => {
      let status = 200;
      const res = { status(code) { status = code; return this; }, json() {} };
      createCsrfMiddleware(config)({ method: 'POST', headers: { origin } }, res, () => {});
      return status;
    };
    assert.equal(check('https://dziennik.example.com'), 200);
    assert.equal(check(`http://localhost:${config.port}`), 403);
  });
  it('administrator nie zmieni własnego hasła bez podania obecnego', async () => {
    assert.equal((await api('admin', 'PATCH', `/admin/users/${users.admin.id}`, { password: 'Inne!Haslo2026' })).status, 400);
  });
  it('poprzedni rok szkolny jest zamknięty', async () => {
    const jan = userId('Jan Kowalski');
    const old = id("INSERT INTO grades (student_id, subject_id, teacher_id, term, value, weight, category) VALUES (?, 1, ?, '2020/2021-1', 3, 1, 'Projekt') RETURNING id", jan, users.nauczyciel.id);
    assert.equal((await api('nauczyciel', 'PATCH', `/grades/${old}`, grade)).status, 400);
    assert.equal((await api('nauczyciel', 'DELETE', `/grades/${old}`)).status, 400);
    assert.equal((await api('nauczyciel', 'POST', `/students/${jan}/excuse`, { date: '2021-01-11' })).status, 400);
    const lesson = db.prepare('SELECT id, weekday FROM lessons WHERE assignment_id = ? LIMIT 1').get(assignmentId('1A', 'Matematyka'));
    const res = await api('nauczyciel', 'PUT', `/attendance/lessons/${lesson.id}`, { date: addDays('2021-01-10', lesson.weekday), entries: [{ studentId: jan, status: 'present' }] });
    assert.match(res.data.error, /zamknięta/);
    db.prepare('DELETE FROM grades WHERE id = ?').run(old);
  });
  it('administracja jest tylko dla administratora', async () => {
    for (const who of ['nauczyciel', 'uczen', 'rodzic']) {
      for (const path of ['/admin/users', '/admin/structure', '/admin/audit']) {
        assert.equal((await api(who, 'GET', path)).status, 403, `${who} ${path}`);
      }
    }
  });
  it('uczeń i rodzic nie wywołają operacji nauczyciela', async () => {
    const a = assignmentId('1A', 'Matematyka');
    const jan = userId('Jan Kowalski');
    for (const who of ['uczen', 'rodzic']) {
      assert.equal((await api(who, 'POST', '/grades', { ...grade, assignmentId: a, studentId: jan })).status, 403);
      assert.equal((await api(who, 'GET', `/gradebook/${a}`)).status, 403);
      assert.equal((await api(who, 'POST', '/announcements', { audience: 'all', title: 'abc', body: 'abc' })).status, 403);
      assert.equal((await api(who, 'POST', `/students/${jan}/excuse`, { date: today() })).status, 403);
    }
  });
  it('uczeń widzi tylko siebie, a rodzic tylko swoje dzieci', async () => {
    const [jan, oliwia, zofia] = ['Jan Kowalski', 'Oliwia Kowalska', 'Zofia Adamska'].map(userId);
    const check = async (who, student, expected) => {
      for (const path of [`/students/${student}/grades`, `/students/${student}/attendance`, `/dashboard?studentId=${student}`]) {
        assert.equal((await api(who, 'GET', path)).status, expected, `${who} ${path}`);
      }
    };
    await check('uczen', jan, 200);
    await check('uczen', zofia, 404);
    await check('rodzic', jan, 200);
    await check('rodzic', oliwia, 200);
    await check('rodzic', zofia, 404);
    assert.equal((await api('uczen', 'GET', `/timetable?classId=${classId('2A')}`)).status, 403);
  });
  it('ogłoszenia dla pracowników i innych klas są ukryte przed uczniem', async () => {
    const { data } = await api('uczen', 'GET', '/announcements');
    assert.deepEqual(data.announcements.map((a) => a.title).sort(), ['Wycieczka klasowa', 'Zebranie z rodzicami']);
  });
});

describe('oceny', () => {
  it('nauczyciel dodaje, zmienia i usuwa ocenę, a uczeń ją widzi', async () => {
    const jan = userId('Jan Kowalski');
    const created = await api('nauczyciel', 'POST', '/grades', { ...grade, assignmentId: assignmentId('1A', 'Matematyka'), studentId: jan });
    assert.equal(created.status, 201);
    const path = `/grades/${created.data.id}`;
    const find = async () =>
      (await api('uczen', 'GET', `/students/${jan}/grades`)).data.subjects.flatMap((s) => s.grades).find((g) => g.id === created.data.id);
    assert.equal((await find()).value, 4.5);
    assert.equal((await api('polonistka', 'PATCH', path, { ...grade, value: 1 })).status, 403);
    assert.equal((await api('nauczyciel', 'PATCH', path, { ...grade, value: 5 })).status, 200);
    assert.equal((await find()).value, 5);
    assert.equal((await api('nauczyciel', 'DELETE', path)).status, 200);
    assert.equal(await find(), undefined);
  });
  it('odrzuca cudzy przedmiot, obcego ucznia i złą wartość', async () => {
    const base = { ...grade, assignmentId: assignmentId('1A', 'Matematyka'), studentId: userId('Jan Kowalski') };
    assert.equal((await api('polonistka', 'POST', '/grades', base)).status, 403);
    assert.equal((await api('nauczyciel', 'POST', '/grades', { ...base, studentId: userId('Jakub Mazur') })).status, 400);
    assert.equal((await api('nauczyciel', 'POST', '/grades', { ...base, value: 7 })).status, 400);
  });
  it('nauczyciel przedmiotu widzi tylko swój przedmiot, a wychowawca wszystkie', async () => {
    const jan = userId('Jan Kowalski');
    assert.deepEqual((await api('polonistka', 'GET', `/students/${jan}/grades`)).data.subjects.map((s) => s.name), ['Język polski']);
    assert.equal((await api('nauczyciel', 'GET', `/students/${jan}/grades`)).data.subjects.length, 8);
  });
  it('eksportuje CSV', async () => {
    const res = await api('nauczyciel', 'GET', `/gradebook/${assignmentId('1A', 'Matematyka')}/export`);
    assert.match(res.data, /Jan Kowalski/);
    assert.match(res.headers.get('content-type'), /text\/csv/);
  });
});

describe('oceny semestralne i końcowe', () => {
  const term = termOf();
  const year = term.slice(0, 9);
  const math = () => `/gradebook/${assignmentId('1A', 'Matematyka')}/finals`;
  const put = (who, entry) => api(who, 'PUT', math(), { entries: [{ studentId: userId('Jan Kowalski'), period: term, value: 5, ...entry }] });
  const seenByStudent = async () =>
    (await api('uczen', 'GET', `/students/${userId('Jan Kowalski')}/grades`)).data.subjects.find((s) => s.name === 'Matematyka').finals;

  it('nauczyciel wystawia, zmienia i cofa ocenę, a uczeń ją widzi', async () => {
    assert.equal((await put('nauczyciel', {})).data.saved, 1);
    assert.equal((await put('nauczyciel', { period: year, value: 4 })).data.saved, 1);
    assert.equal((await put('nauczyciel', { period: year, value: 4 })).data.saved, 0, 'bez zmiany nic nie zapisuje');
    let finals = await seenByStudent();
    assert.deepEqual([finals[term], finals[year]], [5, 4]);
    const audit = db.prepare("SELECT details FROM audit_logs WHERE action = 'final_grade.save' ORDER BY id DESC LIMIT 1").get();
    assert.equal(JSON.parse(audit.details).to, 4);
    await put('nauczyciel', { value: null });
    finals = await seenByStudent();
    assert.deepEqual([finals[term], finals[year]], [null, 4]);
  });
  it('odrzuca cudzy przedmiot, obcego ucznia, zły okres i złą wartość', async () => {
    assert.equal((await put('polonistka', {})).status, 403);
    assert.equal((await put('uczen', {})).status, 403);
    assert.equal((await put('rodzic', {})).status, 403);
    assert.equal((await api('uczen', 'GET', math())).status, 403);
    assert.equal((await put('nauczyciel', { studentId: userId('Jakub Mazur') })).status, 400);
    for (const period of ['2020/2021-1', '2020/2021', 'abc']) assert.equal((await put('nauczyciel', { period })).status, 400);
    for (const value of [0, 7, 4.5]) assert.equal((await put('nauczyciel', { value })).status, 400);
  });
  it('jedna błędna pozycja nie zapisuje żadnej', async () => {
    const entries = [{ studentId: userId('Zofia Adamska'), period: term, value: 3 }, { studentId: userId('Jakub Mazur'), period: term, value: 3 }];
    assert.equal((await api('nauczyciel', 'PUT', math(), { entries })).status, 400);
    const zofia = (await api('nauczyciel', 'GET', math())).data.students.find((s) => s.fullName === 'Zofia Adamska');
    assert.equal(zofia.finals[term], null);
    assert.equal(typeof zofia.averages[year], 'number');
  });
  it('otwiera semestr 2 dopiero, gdy się zacznie', () => {
    const open = gradingPeriods().map((p) => p.open);
    assert.deepEqual(open, [true, term.endsWith('-2'), true]);
    assert.ok(gradingPeriods('2020/2021-1').every((p) => !p.open));
  });
});

describe('zachowanie', () => {
  const term = termOf();
  const path = (name = '1A') => `/classes/${classId(name)}/conduct`;
  const put = (who, entry, name) => api(who, 'PUT', path(name), { entries: [{ studentId: userId('Jan Kowalski'), period: term, value: 6, ...entry }] });
  const seenBy = async (who) => (await api(who, 'GET', `/students/${userId('Jan Kowalski')}/grades`)).data.conduct;

  it('wystawia wychowawca, a widzą uczeń i rodzic', async () => {
    assert.equal((await put('nauczyciel', {})).data.saved, 1);
    assert.equal((await put('nauczyciel', {})).data.saved, 0);
    for (const who of ['uczen', 'rodzic', 'nauczyciel', 'admin']) assert.equal((await seenBy(who))[term], 6, who);
    assert.equal(await seenBy('polonistka'), null, 'nauczyciel przedmiotu nie widzi zachowania');
    assert.ok(db.prepare("SELECT 1 FROM audit_logs WHERE action = 'conduct_grade.save'").get());
    assert.equal((await put('admin', { value: null })).data.saved, 1);
    assert.equal((await seenBy('uczen'))[term], null);
  });
  it('odrzuca osoby bez uprawnień i błędne dane', async () => {
    for (const who of ['polonistka', 'uczen', 'rodzic']) {
      assert.equal((await put(who, {})).status, 403, who);
      assert.equal((await api(who, 'GET', path())).status, 403, who);
    }
    assert.equal((await put('nauczyciel', {}, '2A')).status, 403, 'cudza klasa');
    assert.equal((await put('admin', {}, '2A')).status, 400, 'uczeń z innej klasy');
    assert.equal((await put('nauczyciel', { value: 7 })).status, 400);
    assert.equal((await put('nauczyciel', { period: '2020/2021' })).status, 400);
    assert.equal((await api('admin', 'GET', '/classes/9999/conduct')).status, 404);
  });
});

describe('import uczniów', () => {
  const send = (csv, confirm = false, who = 'admin') => api(who, 'POST', '/admin/import/students', { csv, confirm });
  const count = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

  it('czyta średniki, przecinki, cudzysłowy i różne nagłówki', async () => {
    const semicolon = await send('\uFEFFImię;Nazwisko;E-mail;Klasa\r\nŁucja;Żółć;LUCJA@x.pl;1a\r\n\r\n');
    assert.deepEqual(semicolon.data.rows.map((r) => [r.line, r.fullName, r.email, r.status]), [[2, 'Łucja Żółć', 'lucja@x.pl', 'new']]);
    const comma = await send('klasa,email,"Imię i nazwisko"\n1A,a@x.pl,"Anna ""Ania"", Nowa"');
    assert.equal(comma.data.rows[0].fullName, 'Anna "Ania", Nowa');
    assert.equal(comma.data.rows[0].status, 'new');
  });
  it('podgląd wskazuje błędy i niczego nie zapisuje', async () => {
    const before = count();
    const csv = 'Imię;Nazwisko;E-mail;Klasa\nA;Bcd;zly;1A\nA;Bcd;a@x.pl;9Z\nA;Bcd;b@x.pl;1A\nE;Fgh;b@x.pl;1A\nJan;Kowalski;uczen@szkola.local;1A';
    const { data } = await send(csv);
    assert.deepEqual(data.rows.map((r) => r.status), ['error', 'error', 'new', 'error', 'exists']);
    assert.match(data.rows[1].message, /9Z/);
    assert.equal((await send(csv, true)).status, 400);
    assert.equal(count(), before);
    assert.equal((await send('Imię;Nazwisko\nA;B')).status, 400, 'brak kolumn');
    assert.equal((await send('Imię;Nazwisko;E-mail;Klasa\n"A;B;c@x.pl;1A')).status, 400, 'niezamknięty cudzysłów');
    assert.equal((await send('Imię;Nazwisko;E-mail;Klasa')).status, 400, 'same nagłówki');
  });
  it('zakłada konta, pomija istniejące, a hasła działają', async () => {
    const csv = 'Imię;Nazwisko;E-mail;Klasa\nImport;Pierwszy;i1@x.pl;3A\nImport;Drugi;i2@x.pl;3A\nJan;Kowalski;uczen@szkola.local;1A';
    const before = count();
    const res = await send(csv, true);
    assert.equal(res.status, 201);
    assert.equal(res.data.created, 2);
    assert.equal(count(), before + 2);
    const [, className, mail, password] = res.data.credentials.split('\r\n')[1].split(';');
    assert.deepEqual([className, mail], ['3A', 'i1@x.pl']);
    const signedIn = await login(mail, password);
    assert.equal(signedIn.data.user.role, 'student');
    assert.ok(!db.prepare("SELECT details FROM audit_logs WHERE action = 'user.import'").get().details.includes(password));
    assert.equal((await send(csv, true)).status, 400, 'ponowny import nie ma nic nowego');
  });
  it('jest tylko dla administratora', async () => {
    for (const who of ['nauczyciel', 'uczen', 'rodzic']) assert.equal((await send('x', false, who)).status, 403);
  });
});

describe('zestawienie klasy', () => {
  const report = (who, name, query = '') => api(who, 'GET', `/classes/${classId(name)}/report${query}`);

  it('zbiera oceny, zachowanie, średnie i braki', async () => {
    const { status, data } = await report('admin', '2A');
    assert.equal(status, 200);
    assert.equal(data.period.id, termOf());
    assert.equal(data.subjects.length, 8);
    assert.equal(data.missing, 8, 'dane demo: brak tylko matematyki u 8 uczniów');
    const [first] = data.students;
    const values = Object.values(first.grades);
    assert.equal(values.length, 7);
    assert.equal(first.average, Math.round((values.reduce((a, b) => a + b) / 7) * 100) / 100);
    assert.equal(typeof first.conduct, 'number');
    const history = data.subjects.find((s) => s.name === 'Historia');
    assert.equal(history.average, weightedAverage(data.students.map((s) => ({ value: s.grades[history.id], weight: 1 }))));
  });
  it('jest tylko dla wychowawcy i administratora', async () => {
    assert.equal((await report('nauczyciel', '1A')).status, 200);
    assert.equal((await report('nauczyciel', '2A')).status, 403);
    for (const who of ['polonistka', 'uczen', 'rodzic']) assert.equal((await report(who, '1A')).status, 403, who);
    assert.equal((await report('admin', '1A', '?period=2020/2021')).status, 400);
  });
  it('wyznacza daty okresów', () => {
    assert.deepEqual(periodRange('2026/2027-1'), { from: '2026-09-01', to: '2027-01-31' });
    assert.deepEqual(periodRange('2026/2027-2'), { from: '2027-02-01', to: '2027-08-31' });
    assert.deepEqual(periodRange('2026/2027'), { from: '2026-09-01', to: '2027-08-31' });
  });
});

describe('frekwencja', () => {
  const lastDay = (weekday) => {
    let date = today();
    while (weekdayOf(date) !== weekday) date = addDays(date, -1);
    return date;
  };
  const polishLesson = () =>
    db.prepare('SELECT id, weekday, period FROM lessons WHERE assignment_id = ? ORDER BY id LIMIT 1').get(assignmentId('1A', 'Język polski'));

  it('zapisuje obecność i pozwala usprawiedliwić tylko wychowawcy', async () => {
    const jan = userId('Jan Kowalski');
    const lesson = polishLesson();
    const date = lastDay(lesson.weekday);
    const save = (status) => api('polonistka', 'PUT', `/attendance/lessons/${lesson.id}`, { date, entries: [{ studentId: jan, status }] });
    const stored = () => db.prepare('SELECT status FROM attendance WHERE student_id = ? AND date = ? AND period = ?').get(jan, date, lesson.period).status;

    assert.equal((await save('absent')).status, 200);
    assert.equal(stored(), 'absent');
    assert.equal((await save('excused')).status, 403);
    assert.equal((await api('polonistka', 'POST', `/students/${jan}/excuse`, { date })).status, 403);
    assert.equal((await api('nauczyciel', 'POST', `/students/${jan}/excuse`, { date })).status, 200);
    assert.equal(stored(), 'excused');
    assert.equal((await save('excused')).status, 200, 'ponowny zapis zachowuje usprawiedliwienie');
    assert.equal((await save('absent')).status, 403, 'usprawiedliwienie cofa tylko wychowawca');
  });
  it('odrzuca przyszłość, zły dzień tygodnia i cudzą lekcję', async () => {
    const lesson = polishLesson();
    const date = lastDay(lesson.weekday);
    const put = async (who, d) =>
      (await api(who, 'PUT', `/attendance/lessons/${lesson.id}`, { date: d, entries: [{ studentId: userId('Jan Kowalski'), status: 'present' }] })).status;
    assert.equal(await put('polonistka', addDays(date, 7)), 400);
    assert.equal(await put('polonistka', addDays(date, -1)), 400);
    assert.equal(await put('nauczyciel', date), 403);
    assert.equal(await put('polonistka', '2026-02-31'), 400);
  });
});

describe('administracja i plan', () => {
  it('wykrywa konflikty w planie', async () => {
    const free = { assignmentId: assignmentId('1A', 'Matematyka'), weekday: 1, period: 8, room: '99' };
    const post = (body) => api('admin', 'POST', '/timetable', { ...free, ...body });
    const created = await post({});
    assert.equal(created.status, 201);
    assert.match((await post({ assignmentId: assignmentId('1A', 'Historia') })).data.error, /Klasa 1A/);
    assert.match((await post({ assignmentId: assignmentId('2A', 'Matematyka'), room: '98' })).data.error, /Piotr/);
    assert.match((await post({ assignmentId: assignmentId('2A', 'Historia') })).data.error, /Sala 99/);
    assert.equal((await api('admin', 'DELETE', `/timetable/${created.data.id}`)).status, 200);
  });
  it('tworzy ucznia i rodzica, a dezaktywacja kończy sesję', async () => {
    const password = 'Nowe!Haslo2026';
    const create = (body) => api('admin', 'POST', '/admin/users', { password, ...body });
    const pupil = { email: 'nowy@szkola.local', fullName: 'Nowy Uczeń', role: 'student', classId: classId('1A') };
    const student = await create(pupil);
    assert.equal(student.status, 201);
    assert.equal((await create(pupil)).status, 409);
    assert.equal((await create({ email: 'r@szkola.local', fullName: 'Nowy Rodzic', role: 'parent', childIds: [student.data.id] })).status, 201);
    users.nowyRodzic = (await login('r@szkola.local', password)).session;
    assert.equal((await api('nowyRodzic', 'POST', '/auth/change-password', { currentPassword: password, newPassword: 'Wlasne!Haslo2026' })).status, 200);
    assert.equal((await api('nowyRodzic', 'GET', `/students/${student.data.id}/grades`)).status, 200);
    assert.equal((await api('admin', 'PATCH', `/admin/users/${users.nowyRodzic.id}`, { isActive: false })).status, 200);
    assert.equal((await api('nowyRodzic', 'GET', '/meta')).status, 401);
    // A failed creation must not leave a half-made account behind
    assert.equal((await create({ email: 'x@szkola.local', fullName: 'Bez Klasy', role: 'student', classId: 9999 })).status, 409);
    assert.equal(db.prepare("SELECT 1 FROM users WHERE email = 'x@szkola.local'").get(), undefined);
  });
  it('hasło nadane przez administratora trzeba zmienić przed użyciem systemu', async () => {
    const first = 'Startowe!Haslo2026';
    const own = 'Moje!Wlasne2026';
    const email = 'pierwszy.raz@szkola.local';
    const created = await api('admin', 'POST', '/admin/users', { email, fullName: 'Pierwszy Raz', role: 'admin', password: first });
    const enter = async (password) => {
      const res = await login(email, password);
      users.nowy = res.session;
      return res.data.user.mustChangePassword;
    };
    const change = (currentPassword, newPassword) => api('nowy', 'POST', '/auth/change-password', { currentPassword, newPassword });

    assert.equal(await enter(first), true);
    for (const path of ['/meta', '/dashboard', '/admin/users']) {
      const res = await api('nowy', 'GET', path);
      assert.deepEqual([res.status, res.data.code], [403, 'PASSWORD_CHANGE_REQUIRED'], path);
    }
    assert.equal((await api('nowy', 'POST', '/admin/subjects', { name: 'Etyka' })).status, 403);
    assert.equal((await api('nowy', 'GET', '/auth/me')).data.user.mustChangePassword, true);
    assert.equal((await change(first, first)).status, 400, 'to samo hasło');
    assert.equal((await change(first, 'slabe')).status, 400);
    assert.equal((await api('nowy', 'GET', '/meta')).status, 403, 'nieudana zmiana nie odblokowuje');
    assert.equal((await change(first, own)).status, 200);
    assert.equal((await api('nowy', 'GET', '/meta')).status, 200);
    assert.equal(await enter(own), false);

    assert.equal((await api('admin', 'PATCH', `/admin/users/${created.data.id}`, { password: first })).status, 200);
    assert.equal(await enter(first), true, 'reset hasła znowu wymaga zmiany');
  });
  it('starsza baza dostaje brakującą kolumnę, a konta zostają', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edudesk-'));
    const file = path.join(dir, 'stara.db');
    const old = initDatabase(file);
    old.exec('ALTER TABLE users DROP COLUMN must_change_password');
    old.exec("INSERT INTO users (email, full_name, sort_name, password_hash, role) VALUES ('a@x.pl', 'A B', 'b a', 'x', 'admin')");
    old.close();
    const upgraded = initDatabase(file);
    assert.equal(upgraded.prepare('SELECT must_change_password AS n FROM users').get().n, 0);
    upgraded.close();
    fs.rmSync(dir, { recursive: true });
  });
  it('nie usuwa klasy z uczniami, a usunięcie przydziału zachowuje oceny', async () => {
    assert.equal((await api('admin', 'DELETE', `/admin/classes/${classId('3A')}`)).status, 409);
    const count = () => db.prepare('SELECT COUNT(*) AS n FROM grades').get().n;
    const previous = count();
    assert.equal((await api('admin', 'DELETE', `/admin/assignments/${assignmentId('3A', 'Fizyka')}`)).status, 200);
    assert.equal(count(), previous);
  });
  it('w produkcji nie tworzy kont demo', () => {
    const prod = createApp({ dbPath: ':memory:', nodeEnv: 'production', clientOrigin: 'https://dziennik.example.com', admin: { email: 'Szef@szkola.pl', name: 'Szef', password: 'Bardzo!Silne2026' } });
    assert.deepEqual(prod.db.prepare('SELECT email, role, must_change_password AS mustChange FROM users').all().map((u) => ({ ...u })), [{ email: 'szef@szkola.pl', role: 'admin', mustChange: 1 }]);
    prod.db.close();
  });
});
