// Testy demo: prawdziwe API z server/src na zamiennikach modułów Node.js.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadDemo } from './load.js';

const PASSWORDS = { admin: 'Admin!Szkola2026', nauczyciel: 'Nauczyciel!2026', uczen: 'Uczen!Szkola2026', rodzic: 'Rodzic!Szkola2026' };
let demo;
let csrf = '';

async function call(method, path, body) {
  const headers = csrf ? { 'X-CSRF-Token': csrf } : {};
  const res = await demo.handle(method, `/api/${path}`, { headers, body: body && JSON.stringify(body) });
  return { ...res, data: res.headers['content-type']?.includes('json') ? JSON.parse(res.body) : res.body };
}
async function login(name, password = PASSWORDS[name]) {
  const res = await call('POST', 'auth/login', { email: name.includes('@') ? name : `${name}@szkola.local`, password });
  if (res.status === 200) csrf = res.data.csrfToken;
  return res.status;
}

before(async () => { demo = await loadDemo(); });

test('demo: logowanie, złe hasło i ochrona CSRF', async () => {
  assert.equal((await call('GET', 'meta')).status, 401);
  assert.equal(await login('admin', 'zle-haslo'), 401);
  assert.equal(await login('admin'), 200);
  assert.equal((await call('GET', 'auth/config')).data.demoMode, true);
  const good = csrf;
  csrf = '';
  assert.equal((await call('POST', 'admin/subjects', { name: 'Chemia' })).status, 403);
  csrf = good;
  assert.equal((await call('POST', 'admin/subjects', { name: 'Chemia' })).status, 201);
  assert.equal((await call('POST', 'admin/subjects', { name: 'chemia' })).status, 409, 'powtórzona nazwa');
  assert.equal((await call('DELETE', 'admin/classes/1')).status, 409, 'klasa z uczniami');
});

test('demo: każda rola widzi swoje dane', async () => {
  for (const name of Object.keys(PASSWORDS)) {
    assert.equal(await login(name), 200, name);
    const { data: meta } = await call('GET', 'meta');
    const student = meta.students[0]?.id;
    const paths = ['dashboard', 'events', 'announcements', `timetable?classId=${meta.classes[0].id}`];
    if (student) paths.splice(0, 1, `dashboard?studentId=${student}`, `students/${student}/grades`, `students/${student}/attendance`);
    if (meta.assignments.length) paths.push(`gradebook/${meta.assignments[0].id}`, `gradebook/${meta.assignments[0].id}/finals`, `classes/1/report`, `classes/1/conduct`);
    if (name === 'admin') paths.push('admin/users', 'admin/structure', 'admin/audit');
    else assert.equal((await call('GET', 'admin/users')).status, 403, name);
    for (const path of paths) assert.equal((await call('GET', path)).status, 200, `${name} ${path}`);
  }
  assert.equal((await call('GET', 'nie-ma')).status, 404);
});

test('demo: nauczyciel wystawia ocenę, uczeń ją widzi, a eksport CSV działa', async () => {
  await login('nauczyciel');
  const [assignment] = (await call('GET', 'meta')).data.assignments;
  const jan = (await call('GET', `gradebook/${assignment.id}`)).data.students.find((s) => s.fullName === 'Jan Kowalski').id;
  const grade = { value: 4.5, weight: 2, category: 'Projekt', description: 'z demo' };
  assert.equal((await call('POST', 'grades', { ...grade, assignmentId: assignment.id, studentId: jan })).status, 201);
  assert.equal((await call('POST', 'grades', { ...grade, value: 9, assignmentId: assignment.id, studentId: jan })).status, 400);
  assert.match((await call('GET', `gradebook/${assignment.id}/export`)).data, /Jan Kowalski/);
  await login('uczen');
  assert.match(JSON.stringify((await call('GET', `students/${jan}/grades`)).data), /z demo/);
});

test('demo: import uczniów z CSV i logowanie hasłem początkowym', async () => {
  await login('admin');
  const csv = 'Imię;Nazwisko;E-mail;Klasa\nŁucja;Żółć;lucja@x.pl;1A';
  assert.equal((await call('POST', 'admin/import/students', { csv })).data.rows[0].status, 'new');
  const { status, data } = await call('POST', 'admin/import/students', { csv, confirm: true });
  assert.equal(status, 201);
  assert.equal(await login('lucja@x.pl', data.credentials.split('\r\n')[1].split(';')[3]), 200);
  assert.equal((await call('GET', 'meta')).data.code, 'PASSWORD_CHANGE_REQUIRED');
});
