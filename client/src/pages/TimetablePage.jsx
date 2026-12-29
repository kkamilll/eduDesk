import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { Button, Card, Empty, ErrorBox, Field, Loading, PageHeader, Select, inputClass, useAction, useLoad } from '../components/ui.jsx';
import { WEEKDAYS, weekdayOf } from '../components/format.js';

function LessonForm({ slot, classId, onClose, onSaved }) {
  const { assignments, periods } = useSchool();
  const options = assignments.filter((a) => a.classId === classId);
  const [assignmentId, setAssignmentId] = useState(options[0]?.id ?? '');
  const [room, setRoom] = useState('');
  const { error, busy, run } = useAction();
  const save = async (e) => {
    e.preventDefault();
    if (await run(() => apiRequest('/api/timetable', { method: 'POST', body: { ...slot, assignmentId: Number(assignmentId), room } }))) onSaved();
  };
  return (
    <Modal title={`${WEEKDAYS[slot.weekday - 1]}, ${periods[slot.period - 1].start}`} onClose={onClose}>
      <ErrorBox>{error}</ErrorBox>
      {options.length === 0 ? (
        <p className="text-sm text-slate-600">Ta klasa nie ma przydzielonych przedmiotów. Dodaj je w Administracji, w zakładce „Przydziały”.</p>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Field label="Przedmiot"><Select value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)} options={options.map((a) => ({ value: a.id, label: `${a.subjectName} (${a.teacherName})` }))} /></Field>
          <Field label="Sala"><input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={30} className={inputClass} /></Field>
          <div className="flex justify-end"><Button type="submit" disabled={busy}>Dodaj lekcję</Button></div>
        </form>
      )}
    </Modal>
  );
}

export function TimetablePage() {
  const { user } = useAuth();
  const { classes, periods, student, today } = useSchool();
  const isAdmin = user.role === 'admin';
  const isStaff = isAdmin || user.role === 'teacher';
  const [choice, setChoice] = useState(isAdmin ? classes[0]?.id : 'own');
  const [day, setDay] = useState(Math.min(weekdayOf(today), 5)); // narrow screens show one day
  const [slot, setSlot] = useState(null);
  const classId = isStaff ? (choice === 'own' ? null : choice) : student?.classId;
  const own = isStaff && choice === 'own';
  const { data, error, reload } = useLoad(own ? '/api/timetable' : classId ? `/api/timetable?classId=${classId}` : null);
  const action = useAction();
  const remove = async (lesson) => {
    if (!window.confirm(`Usunąć z planu: ${lesson.subjectName}?`)) return;
    if (await action.run(() => apiRequest(`/api/timetable/${lesson.id}`, { method: 'DELETE' }))) reload();
  };
  const className = classes.find((c) => c.id === classId)?.name;

  return (
    <>
      <PageHeader title="Plan lekcji" subtitle={className ? `Klasa ${className}` : own ? 'Mój plan' : ''}>
        {isStaff && (
          <Select aria-label="Czyj plan" className="!w-auto" value={choice ?? ''} onChange={(e) => setChoice(e.target.value === 'own' ? 'own' : Number(e.target.value))}
            options={[...(isAdmin ? [] : [{ value: 'own', label: 'Mój plan' }]), ...classes.map((c) => ({ value: c.id, label: `Klasa ${c.name}` }))]} />
        )}
        <Select aria-label="Dzień" className="!w-auto md:hidden" value={day} onChange={(e) => setDay(Number(e.target.value))} options={WEEKDAYS.map((label, i) => ({ value: i + 1, label }))} />
      </PageHeader>
      <ErrorBox>{error || action.error}</ErrorBox>
      {!own && !classId && <Card><Empty>Brak klasy do pokazania.</Empty></Card>}
      {(own || classId) && !data && !error && <Loading />}
      {data && (
        <Card>
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600">
                <th className="w-20 px-3 py-3 font-medium">Godzina</th>
                {WEEKDAYS.map((label, i) => <th key={label} className={`px-2 py-3 font-medium ${i + 1 === day ? '' : 'max-md:hidden'} ${i + 1 === weekdayOf(today) ? 'text-teal-700' : ''}`}>{label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {periods.map((p) => (
                <tr key={p.period}>
                  <th scope="row" className="px-3 py-2 text-left align-top font-normal"><div className="font-semibold">{p.period}</div><div className="text-xs text-slate-500 tabular-nums">{p.start}<br />{p.end}</div></th>
                  {WEEKDAYS.map((label, i) => {
                    const lesson = data.lessons.find((l) => l.weekday === i + 1 && l.period === p.period);
                    return (
                      <td key={label} className={`p-1 align-top h-20 ${i + 1 === day ? '' : 'max-md:hidden'}`}>
                        {lesson ? (
                          <div className="relative h-full rounded-lg bg-teal-50 border border-teal-100 p-2">
                            <div className={`font-medium text-teal-950 break-words ${isAdmin ? 'pr-5' : ''}`}>{lesson.subjectName}</div>
                            <div className="text-xs text-slate-600">{own ? `Klasa ${lesson.className}` : lesson.teacherName}{lesson.room && ` · ${lesson.room}`}</div>
                            {isAdmin && <button type="button" disabled={action.busy} onClick={() => remove(lesson)} aria-label={`Usuń: ${lesson.subjectName}, ${label}, lekcja ${p.period}`} className="absolute top-1 right-1 p-1 rounded text-slate-500 hover:text-rose-700"><X className="w-3.5 h-3.5" /></button>}
                          </div>
                        ) : isAdmin && (
                          <button type="button" onClick={() => setSlot({ weekday: i + 1, period: p.period })} aria-label={`Dodaj lekcję: ${label}, lekcja ${p.period}`} className="w-full h-full rounded-lg border border-dashed border-slate-300 text-slate-500 hover:border-teal-600 hover:text-teal-700 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {slot && <LessonForm slot={slot} classId={classId} onClose={() => setSlot(null)} onSaved={() => { setSlot(null); reload(); }} />}
    </>
  );
}
