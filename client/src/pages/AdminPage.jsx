import React, { useState } from 'react';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { StudentImport } from '../components/StudentImport.jsx';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, PageHeader, Select, inputClass, useAction, useLoad } from '../components/ui.jsx';
import { ROLES, formatDateTime, plural } from '../components/format.js';

const PASSWORD_HINT = 'Min. 10 znaków, wielka i mała litera, cyfra oraz znak specjalny.';
const byName = (list) => list.map((x) => ({ value: x.id, label: x.fullName ?? x.name }));
const post = (path, body, method = 'POST') => apiRequest(`/api/admin${path}`, { method, body });

function UserForm({ user, users, classes, onClose, onSaved }) {
  const { user: me } = useAuth();
  const [form, setForm] = useState({
    fullName: user?.fullName ?? '',
    email: user?.email ?? '',
    role: user?.role ?? 'student',
    classId: user?.classId ?? classes[0]?.id ?? '',
    childIds: user?.childIds ?? [],
    password: '',
    isActive: user?.isActive ?? true,
  });
  const { error, busy, run } = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const { fullName, email, role, password, isActive } = form;
    const body = {
      fullName,
      ...(role === 'student' && form.classId && { classId: Number(form.classId) }),
      ...(role === 'parent' && { childIds: form.childIds }),
      ...(user ? { isActive, ...(password && { password }) } : { email, role, password }),
    };
    if (await run(() => (user ? post(`/users/${user.id}`, body, 'PATCH') : post('/users', body)))) onSaved();
  };

  return (
    <Modal title={user ? 'Edycja konta' : 'Nowe konto'} onClose={onClose}>
      <ErrorBox>{error}</ErrorBox>
      <form onSubmit={save} className="space-y-4" autoComplete="off">
        {!user && <Field label="Rola"><Select value={form.role} onChange={set('role')} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} /></Field>}
        <Field label="Imię i nazwisko"><input required minLength={3} maxLength={100} value={form.fullName} onChange={set('fullName')} className={inputClass} /></Field>
        <Field label="E-mail"><input type="email" required disabled={Boolean(user)} value={form.email} onChange={set('email')} className={`${inputClass} disabled:bg-slate-100`} /></Field>
        {form.role === 'student' && <Field label="Klasa"><Select required value={form.classId} onChange={set('classId')} placeholder={classes.length ? undefined : 'Najpierw dodaj klasę'} options={byName(classes)} /></Field>}
        {form.role === 'parent' && (
          <Field label="Dzieci" hint="Kilka osób zaznaczysz, przytrzymując Ctrl.">
            <select multiple size={6} className={inputClass} value={form.childIds.map(String)} onChange={(e) => setForm({ ...form, childIds: [...e.target.selectedOptions].map((o) => Number(o.value)) })}>
              {users.filter((u) => u.role === 'student').map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.className})</option>)}
            </select>
          </Field>
        )}
        {user?.id !== me.id && (
          <Field label={user ? 'Nowe hasło (puste = bez zmian)' : 'Hasło początkowe'} hint={`${PASSWORD_HINT} Użytkownik zmieni je przy logowaniu.`}>
            <input type="text" autoComplete="off" required={!user} value={form.password} onChange={set('password')} className={inputClass} />
          </Field>
        )}
        {user && user.id !== me.id && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Konto aktywne</label>
        )}
        <div className="flex justify-end"><Button type="submit" disabled={busy}>Zapisz</Button></div>
      </form>
    </Modal>
  );
}

function UsersTab({ classes }) {
  const { data, error, reload } = useLoad('/api/admin/users');
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState(null);
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <Loading />;
  const query = search.trim().toLowerCase();
  const shown = data.users.filter((u) => (!role || u.role === role) && `${u.fullName} ${u.email} ${u.className ?? ''}`.toLowerCase().includes(query));

  return (
    <>
      <div className="flex flex-wrap gap-2 mb-4">
        <input type="search" aria-label="Szukaj" placeholder="Szukaj: nazwisko, e-mail, klasa" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClass} sm:!w-72`} />
        <Select aria-label="Rola" className="!w-auto" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Wszystkie role" options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />
        <Button variant="secondary" className="sm:ml-auto" onClick={() => setImporting(true)}><Upload className="w-4 h-4" /> Import uczniów</Button>
        <Button onClick={() => setEditing({})}><Plus className="w-4 h-4" /> Nowe konto</Button>
      </div>
      <Card>
        {shown.length === 0 && <Empty>Nikogo nie znaleziono.</Empty>}
        <ul className="divide-y divide-slate-100">
          {shown.map((u) => (
            <li key={u.id} className="px-5 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium">{u.fullName}</div>
                <div className="text-xs text-slate-500 truncate">{u.email}<span className="max-sm:hidden"> · ostatnie logowanie: {formatDateTime(u.lastLoginAt)}</span></div>
              </div>
              {!u.isActive && <Badge tone="red">Nieaktywne</Badge>}
              {u.isLocked && <Badge tone="amber">Zablokowane</Badge>}
              <Badge>{ROLES[u.role]}{u.className && ` ${u.className}`}</Badge>
              <button type="button" onClick={() => setEditing({ user: u })} aria-label={`Edytuj: ${u.fullName}`} className="p-2 rounded-lg text-slate-500 hover:text-teal-700"><Pencil className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      </Card>
      {importing && <StudentImport onClose={() => setImporting(false)} onImported={reload} />}
      {editing && <UserForm user={editing.user} users={data.users} classes={classes} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function ClassForm({ item, teachers, onClose, onSaved }) {
  const [name, setName] = useState(item?.name ?? '');
  const [teacherId, setTeacherId] = useState(item?.homeroomTeacherId ?? '');
  const { error, busy, run } = useAction();
  const save = async (e) => {
    e.preventDefault();
    const body = { name, homeroomTeacherId: teacherId ? Number(teacherId) : null };
    if (await run(() => (item ? post(`/classes/${item.id}`, body, 'PATCH') : post('/classes', body)))) onSaved();
  };
  return (
    <Modal title={item ? 'Edycja klasy' : 'Nowa klasa'} onClose={onClose}>
      <ErrorBox>{error}</ErrorBox>
      <form onSubmit={save} className="space-y-4">
        <Field label="Nazwa"><input required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} /></Field>
        <Field label="Wychowawca"><Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder="Brak" options={byName(teachers)} /></Field>
        <div className="flex justify-end"><Button type="submit" disabled={busy}>Zapisz</Button></div>
      </form>
    </Modal>
  );
}

function StructureTab({ structure, changed }) {
  const [editing, setEditing] = useState(null);
  const [subject, setSubject] = useState('');
  const { error, busy, run } = useAction();
  const remove = async (path, name) => {
    if (window.confirm(`Usunąć „${name}”?`) && (await run(() => post(path, undefined, 'DELETE')))) changed();
  };
  const addSubject = async (e) => {
    e.preventDefault();
    if (await run(() => post('/subjects', { name: subject }))) { setSubject(''); changed(); }
  };
  const DeleteButton = ({ path, name }) => <button type="button" disabled={busy} onClick={() => remove(path, name)} aria-label={`Usuń: ${name}`} className="p-2 rounded-lg text-slate-500 hover:text-rose-700"><Trash2 className="w-4 h-4" /></button>;

  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <Card title="Klasy" action={<Button onClick={() => setEditing({})}><Plus className="w-4 h-4" /> Dodaj</Button>}>
          {structure.classes.length === 0 && <Empty>Brak klas.</Empty>}
          <ul className="divide-y divide-slate-100">
            {structure.classes.map((c) => (
              <li key={c.id} className="px-5 py-2 flex items-center">
                <div className="flex-1"><div className="text-sm font-medium">{c.name}</div><div className="text-xs text-slate-500">{plural(c.studentCount, 'uczeń', 'uczniów', 'uczniów')} · {c.homeroomTeacher ?? 'bez wychowawcy'}</div></div>
                <button type="button" onClick={() => setEditing({ item: c })} aria-label={`Edytuj: ${c.name}`} className="p-2 rounded-lg text-slate-500 hover:text-teal-700"><Pencil className="w-4 h-4" /></button>
                <DeleteButton path={`/classes/${c.id}`} name={c.name} />
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Przedmioty">
          <form onSubmit={addSubject} className="p-4 flex gap-2 border-b border-slate-100">
            <input required minLength={2} maxLength={60} aria-label="Nazwa przedmiotu" placeholder="Nazwa przedmiotu" value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
            <Button type="submit" disabled={busy}>Dodaj</Button>
          </form>
          <ul className="divide-y divide-slate-100">
            {structure.subjects.map((s) => <li key={s.id} className="px-5 py-1.5 flex items-center justify-between text-sm font-medium">{s.name}<DeleteButton path={`/subjects/${s.id}`} name={s.name} /></li>)}
          </ul>
        </Card>
      </div>
      {editing && <ClassForm item={editing.item} teachers={structure.teachers} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); changed(); }} />}
    </>
  );
}

function AssignmentsTab({ structure, changed }) {
  const { assignments } = useSchool();
  const [form, setForm] = useState({ classId: '', subjectId: '', teacherId: '' });
  const { error, busy, run } = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)]));
    if (await run(() => post('/assignments', body))) { setForm({ ...form, subjectId: '' }); changed(); }
  };
  const remove = async (a) => {
    if (window.confirm(`Usunąć przydział ${a.className} · ${a.subjectName}? Znikną też te lekcje z planu. Oceny i frekwencja zostaną.`) && (await run(() => post(`/assignments/${a.id}`, undefined, 'DELETE')))) changed();
  };
  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      <Card className="mb-6">
        <form onSubmit={save} className="p-5 grid sm:grid-cols-4 gap-3 items-end">
          <Field label="Klasa"><Select required value={form.classId} onChange={set('classId')} placeholder="Wybierz" options={byName(structure.classes)} /></Field>
          <Field label="Przedmiot"><Select required value={form.subjectId} onChange={set('subjectId')} placeholder="Wybierz" options={byName(structure.subjects)} /></Field>
          <Field label="Nauczyciel"><Select required value={form.teacherId} onChange={set('teacherId')} placeholder="Wybierz" options={byName(structure.teachers)} /></Field>
          <Button type="submit" disabled={busy}>Przydziel</Button>
        </form>
        <p className="px-5 pb-4 text-xs text-slate-500">Jeśli klasa ma już ten przedmiot, zmieni się tylko nauczyciel.</p>
      </Card>
      <Card>
        {assignments.length === 0 && <Empty>Brak przydziałów.</Empty>}
        <ul className="divide-y divide-slate-100">
          {assignments.map((a) => (
            <li key={a.id} className="px-5 py-1.5 flex items-center gap-3 text-sm">
              <Badge>{a.className}</Badge><span className="flex-1 min-w-0"><b className="font-medium">{a.subjectName}</b> <span className="text-slate-600">· {a.teacherName}</span></span>
              <button type="button" disabled={busy} onClick={() => remove(a)} aria-label={`Usuń przydział: ${a.className} ${a.subjectName}`} className="p-2 rounded-lg text-slate-500 hover:text-rose-700"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function AuditTab() {
  const { data, error } = useLoad('/api/admin/audit');
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <Loading />;
  return (
    <Card title="Ostatnie 200 zdarzeń">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-600 border-b border-slate-100">{['Czas', 'Kto', 'Zdarzenie', 'Szczegóły', 'IP'].map((h) => <th key={h} className="px-5 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data.entries.map((e) => (
              <tr key={e.id}>
                <td className="px-5 py-2 whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                <td className="px-5 py-2 whitespace-nowrap">{e.userName ?? '–'}</td>
                <td className="px-5 py-2 font-mono text-xs">{e.action}</td>
                <td className="px-5 py-2 text-xs text-slate-600 break-all">{[e.targetType && `${e.targetType} ${e.targetId}`, e.details].filter(Boolean).join(' ')}</td>
                <td className="px-5 py-2 text-xs text-slate-600">{e.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const TABS = [['users', 'Konta'], ['structure', 'Klasy i przedmioty'], ['assignments', 'Przydziały'], ['audit', 'Dziennik audytu']];

export function AdminPage() {
  const [tab, setTab] = useState('users');
  const { reloadMeta } = useSchool();
  const { data: structure, error, reload } = useLoad('/api/admin/structure');
  const changed = () => { reload(); reloadMeta(); };
  return (
    <>
      <PageHeader title="Administracja" />
      <div role="tablist" className="flex flex-wrap gap-1 mb-6 border-b border-slate-200">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); reload(); }} className={`px-4 py-2 -mb-px text-sm font-medium border-b-2 ${tab === id ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>{label}</button>
        ))}
      </div>
      <ErrorBox>{error}</ErrorBox>
      {!structure && !error && <Loading />}
      {structure && tab === 'users' && <UsersTab classes={structure.classes} />}
      {structure && tab === 'structure' && <StructureTab structure={structure} changed={changed} />}
      {structure && tab === 'assignments' && <AssignmentsTab structure={structure} changed={changed} />}
      {tab === 'audit' && <AuditTab />}
    </>
  );
}
