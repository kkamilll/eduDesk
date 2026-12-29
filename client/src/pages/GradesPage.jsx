import React, { useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSchool } from '../context/SchoolContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { Button, Card, Empty, ErrorBox, Field, GradeChip, Loading, PageHeader, Select, buttonClass, inputClass, useAction, useLoad } from '../components/ui.jsx';
import { ClassReport } from '../components/ClassReport.jsx';
import { FinalGrades } from '../components/FinalGrades.jsx';
import { CONDUCT_GRADES, FINAL_GRADES, GRADE_CATEGORIES, GRADE_VALUES, conductLabel, formatAverage, formatDateTime, gradeLabel, termsOfYear } from '../components/format.js';

export function TermSelect({ value, onChange }) {
  const { term } = useSchool();
  return <Select aria-label="Semestr" className="!w-auto" value={value} onChange={(e) => onChange(e.target.value)} options={termsOfYear(term).map((t) => ({ value: t.id, label: t.label }))} />;
}

/** Grades of one student, subject by subject. */
export function StudentGrades({ studentId, term }) {
  const { data, error } = useLoad(`/api/students/${studentId}/grades?term=${encodeURIComponent(term)}`);
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <Loading />;
  return (
    <>
    {data.conduct && (
      <Card className="mb-4">
        <div className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
          <h2 className="font-medium text-slate-900 w-44">Zachowanie</h2>
          {data.periods.map((p) => <span key={p.id}>{p.label}: <b className="text-slate-900">{conductLabel(data.conduct[p.id])}</b></span>)}
        </div>
      </Card>
    )}
    <Card>
      {data.subjects.length === 0 && <Empty>Brak przedmiotów.</Empty>}
      <ul className="divide-y divide-slate-100">
        {data.subjects.map((s) => (
          <li key={s.id} className="px-5 py-3">
            <details>
              <summary className="flex flex-wrap items-center gap-x-4 gap-y-2 cursor-pointer">
                <span className="text-sm font-medium w-44">{s.name}</span>
                <span className="flex-1 flex flex-wrap gap-1.5">
                  {s.grades.length ? s.grades.map((g) => <GradeChip key={g.id} grade={g} />) : <span className="text-sm text-slate-500">brak ocen</span>}
                </span>
                <span className="text-sm text-slate-600">Średnia <b className="text-slate-900 tabular-nums">{formatAverage(s.average)}</b></span>
                <span className="w-full flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                  {data.periods.map((p) => <span key={p.id}>{p.label}: <b className="text-slate-900">{s.finals[p.id] ?? '–'}</b></span>)}
                </span>
              </summary>
              <ul className="mt-3 space-y-1 text-sm text-slate-600">
                {s.grades.map((g) => (
                  <li key={g.id}><b className="text-slate-900">{gradeLabel(g.value)}</b> · {g.category}{g.description && `: ${g.description}`} · waga {g.weight} · {g.teacherName} · {formatDateTime(g.createdAt)}</li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </Card>
    </>
  );
}

const FINAL_OPTIONS = FINAL_GRADES.map(([value, name]) => ({ value, label: `${value} (${name})` }));
const CONDUCT_OPTIONS = CONDUCT_GRADES.map(([value, label]) => ({ value, label }));

function GradeForm({ assignmentId, student, grade, onClose, onSaved }) {
  const [form, setForm] = useState({
    value: grade?.value ?? 5,
    weight: grade?.weight ?? 1,
    category: grade?.category ?? 'Aktywność',
    description: grade?.description ?? '',
  });
  const { error, busy, run } = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const send = async (method, body) => {
    const done = await run(() => apiRequest(grade ? `/api/grades/${grade.id}` : '/api/grades', { method, body }));
    if (done) onSaved();
  };
  const save = (e) => {
    e.preventDefault();
    const body = { ...form, value: Number(form.value), weight: Number(form.weight) };
    send(grade ? 'PATCH' : 'POST', grade ? body : { ...body, assignmentId, studentId: student.id });
  };

  return (
    <Modal title={`${grade ? 'Edycja oceny' : 'Nowa ocena'}: ${student.fullName}`} onClose={onClose}>
      <ErrorBox>{error}</ErrorBox>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Ocena"><Select value={form.value} onChange={set('value')} options={GRADE_VALUES.map((v) => ({ value: v, label: gradeLabel(v) }))} /></Field>
          <Field label="Waga"><Select value={form.weight} onChange={set('weight')} options={[1, 2, 3, 4, 5].map((v) => ({ value: v, label: v }))} /></Field>
        </div>
        <Field label="Za co"><Select value={form.category} onChange={set('category')} options={GRADE_CATEGORIES.map((c) => ({ value: c, label: c }))} /></Field>
        <Field label="Opis (opcjonalnie)"><input value={form.description} onChange={set('description')} maxLength={200} className={inputClass} /></Field>
        <div className="flex justify-between pt-2">
          {grade ? <Button variant="danger" disabled={busy} onClick={() => window.confirm('Usunąć tę ocenę?') && send('DELETE')}>Usuń</Button> : <span />}
          <Button type="submit" disabled={busy}>Zapisz</Button>
        </div>
      </form>
    </Modal>
  );
}

function Gradebook() {
  const { assignments, classes, term: currentTerm } = useSchool();
  const { user } = useAuth();
  const [assignmentId, setAssignmentId] = useState(assignments[0]?.id);
  const [term, setTerm] = useState(currentTerm);
  const [editing, setEditing] = useState(null);
  const conductClasses = classes.filter((c) => user.role === 'admin' || c.homeroomTeacherId === user.id);
  const [conductClassId, setConductClassId] = useState(conductClasses[0]?.id);
  // A homeroom teacher without any subject only grades conduct
  const [view, setView] = useState(assignmentId ? 'grades' : 'conduct');
  const tabs = [
    ...(assignmentId ? [['grades', 'Oceny cząstkowe'], ['finals', 'Semestralne i końcowe']] : []),
    ...(conductClasses.length ? [['conduct', 'Zachowanie'], ['report', 'Zestawienie']] : []),
  ];
  const query = `?term=${encodeURIComponent(term)}`;
  const { data, error, reload } = useLoad(assignmentId && view === 'grades' ? `/api/gradebook/${assignmentId}${query}` : null);
  const withAverage = data?.students.filter((s) => s.average != null) ?? [];
  const classAverage = withAverage.length ? withAverage.reduce((sum, s) => sum + s.average, 0) / withAverage.length : null;

  if (tabs.length === 0) return <><PageHeader title="Oceny" /><Card><Empty>{user.role === 'admin' ? 'Najpierw przydziel nauczycieli do klas w Administracji.' : 'Nie masz jeszcze przydzielonych klas.'}</Empty></Card></>;
  return (
    <>
      <PageHeader title="Oceny" subtitle={data && `${data.assignment.teacherName} · średnia klasy ${formatAverage(classAverage)}`}>
        {view === 'conduct' || view === 'report' ? (
          <Select aria-label="Klasa" className="!w-auto" value={conductClassId} onChange={(e) => setConductClassId(Number(e.target.value))} options={conductClasses.map((c) => ({ value: c.id, label: `Klasa ${c.name}` }))} />
        ) : (<>
        <Select aria-label="Klasa i przedmiot" className="!w-auto" value={assignmentId} onChange={(e) => setAssignmentId(Number(e.target.value))} options={assignments.map((a) => ({ value: a.id, label: `${a.className} · ${a.subjectName}` }))} />
        {view === 'grades' && <TermSelect value={term} onChange={setTerm} />}
        <a href={`/api/gradebook/${assignmentId}/export${query}`} download className={buttonClass('secondary')}><Download className="w-4 h-4" /> CSV</a>
        </>)}
      </PageHeader>
      <div role="tablist" className="print:hidden flex flex-wrap gap-1 mb-6 border-b border-slate-200">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`px-4 py-2 -mb-px text-sm font-medium border-b-2 ${view === id ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>{label}</button>
        ))}
      </div>
      {view === 'finals' && <FinalGrades key={assignmentId} path={`/api/gradebook/${assignmentId}/finals`} options={FINAL_OPTIONS} />}
      {view === 'report' && <ClassReport key={`r${conductClassId}`} classId={conductClassId} />}
      {view === 'conduct' && <FinalGrades key={`c${conductClassId}`} path={`/api/classes/${conductClassId}/conduct`} options={CONDUCT_OPTIONS} describe={(s) => `Nieuspr.: ${s.unexcused} godz., spóźnienia: ${s.late}`} />}
      <ErrorBox>{error}</ErrorBox>
      {view === 'grades' && !data && !error && <Loading />}
      {data && (
        <Card>
          {data.students.length === 0 && <Empty>W tej klasie nie ma uczniów.</Empty>}
          <ul className="divide-y divide-slate-100">
            {data.students.map((s, i) => (
              <li key={s.id} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="text-sm w-48"><span className="text-slate-500 inline-block w-7">{i + 1}.</span><span className="font-medium">{s.fullName}</span></span>
                <span className="flex-1 flex flex-wrap items-center gap-1.5">
                  {s.grades.map((g) => <GradeChip key={g.id} grade={g} onClick={() => setEditing({ student: s, grade: g })} />)}
                  {term === currentTerm && (
                    <button type="button" onClick={() => setEditing({ student: s })} aria-label={`Dodaj ocenę: ${s.fullName}`} className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-dashed border-slate-400 text-slate-600 hover:border-teal-600 hover:text-teal-700"><Plus className="w-4 h-4" /></button>
                  )}
                </span>
                <span className="text-sm font-semibold tabular-nums">{formatAverage(s.average)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {editing && <GradeForm {...editing} assignmentId={assignmentId} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function MyGrades() {
  const { student, term: currentTerm } = useSchool();
  const [term, setTerm] = useState(currentTerm);
  return (
    <>
      <PageHeader title="Oceny" subtitle={student ? `${student.fullName}, klasa ${student.className}. Kliknij przedmiot, aby zobaczyć szczegóły.` : ''}><TermSelect value={term} onChange={setTerm} /></PageHeader>
      {student ? <StudentGrades studentId={student.id} term={term} /> : <Card><Empty>Brak przypisanego ucznia.</Empty></Card>}
    </>
  );
}

export function GradesPage() {
  const { user } = useAuth();
  return user.role === 'admin' || user.role === 'teacher' ? <Gradebook /> : <MyGrades />;
}
