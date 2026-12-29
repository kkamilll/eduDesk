import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, Select, Stat, inputClass, useAction, useLoad } from '../components/ui.jsx';
import { STATUSES, formatDay, plural } from '../components/format.js';

/** Attendance summary of one student; the homeroom teacher can excuse whole days here. */
export function StudentAttendance({ studentId }) {
  const { data, error, reload } = useLoad(`/api/students/${studentId}/attendance`);
  const action = useAction();
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <Loading />;
  const days = Object.entries(Object.groupBy(data.entries, (e) => e.date));
  const excuse = async (date) => {
    if (await action.run(() => apiRequest(`/api/students/${studentId}/excuse`, { method: 'POST', body: { date } }))) reload();
  };

  return (
    <>
      <ErrorBox>{action.error}</ErrorBox>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label="Frekwencja" value={data.percent == null ? '–' : `${data.percent}%`} />
        <Stat label="Nieusprawiedliwione" value={data.summary.absent} hint="godziny lekcyjne" />
        <Stat label="Usprawiedliwione" value={data.summary.excused} hint="godziny lekcyjne" />
        <Stat label="Spóźnienia" value={data.summary.late} />
      </div>
      <Card title="Nieobecności i spóźnienia">
        {days.length === 0 && <Empty>Brak nieobecności i spóźnień w tym roku szkolnym.</Empty>}
        <ul className="divide-y divide-slate-100">
          {days.map(([date, entries]) => (
            <li key={date} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-sm font-medium w-40">{formatDay(date)}</span>
              <span className="flex-1 flex flex-wrap gap-1.5">
                {entries.map((e) => <Badge key={e.id} tone={STATUSES[e.status].tone}>{e.period}. {e.subjectName}: {STATUSES[e.status].label.toLowerCase()}</Badge>)}
              </span>
              {data.canExcuse && entries.some((e) => e.status === 'absent') && <Button variant="secondary" disabled={action.busy} onClick={() => excuse(date)}>Usprawiedliw dzień</Button>}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Register({ lessonId, date }) {
  const { data, error, reload } = useLoad(`/api/attendance/lessons/${lessonId}?date=${date}`);
  const [statuses, setStatuses] = useState({});
  const [saved, setSaved] = useState(false);
  const action = useAction();
  useEffect(() => {
    if (data) setStatuses(Object.fromEntries(data.students.map((s) => [s.id, s.status ?? 'present'])));
  }, [data]);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <Loading />;
  if (data.students.length === 0) return <Card><Empty>W tej klasie nie ma uczniów.</Empty></Card>;

  const isNew = data.students.every((s) => s.status === null);
  const absent = Object.values(statuses).filter((s) => s === 'absent' || s === 'excused').length;
  const save = async () => {
    const entries = Object.entries(statuses).map(([id, status]) => ({ studentId: Number(id), status }));
    if (await action.run(() => apiRequest(`/api/attendance/lessons/${lessonId}`, { method: 'PUT', body: { date, entries } }))) {
      setSaved(true);
      reload();
    }
  };

  return (
    <Card title={isNew ? 'Obecność niesprawdzona' : 'Obecność sprawdzona'} action={<span className="text-sm text-slate-600">{plural(absent, 'nieobecny', 'nieobecnych', 'nieobecnych')}</span>}>
      <ul className="divide-y divide-slate-100">
        {data.students.map((s, i) => (
          <li key={s.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm"><span className="text-slate-500 inline-block w-7">{i + 1}.</span><span className="font-medium">{s.fullName}</span></span>
            <div role="radiogroup" aria-label={s.fullName} className="flex gap-1">
              {Object.entries(STATUSES).map(([status, { label, short }]) => {
                const active = statuses[s.id] === status;
                // Only the homeroom teacher may excuse an absence or withdraw an excuse
                const disabled = !data.canExcuse && ((status === 'excused' && s.status !== 'excused') || (status === 'absent' && s.status === 'excused'));
                return (
                  <button
                    key={status}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={label}
                    disabled={disabled}
                    title={disabled ? 'Usprawiedliwia wychowawca' : label}
                    onClick={() => { setSaved(false); setStatuses({ ...statuses, [s.id]: status }); }}
                    className={`w-11 h-9 rounded-lg border text-sm font-medium disabled:opacity-40 ${active ? { green: 'bg-emerald-700', red: 'bg-rose-700', amber: 'bg-amber-700', blue: 'bg-sky-700' }[STATUSES[status].tone] + ' text-white border-transparent' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                  >
                    {short}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      <div className="p-5 border-t border-slate-100">
        <ErrorBox>{action.error}</ErrorBox>
        <div className="flex items-center justify-end gap-3">
          {saved && <span role="status" className="text-sm text-emerald-800">Zapisano.</span>}
          <Button onClick={save} disabled={action.busy}>Zapisz obecność</Button>
        </div>
      </div>
    </Card>
  );
}

function TakeAttendance() {
  const { today, periods } = useSchool();
  const [date, setDate] = useState(today);
  const [chosen, setChosen] = useState(null);
  const { data, error } = useLoad(date ? `/api/attendance/lessons?date=${date}` : null);
  const lesson = data?.lessons.find((l) => l.id === chosen) ?? data?.lessons[0];

  return (
    <>
      <PageHeader title="Frekwencja" subtitle="Ob: obecny, Nb: nieobecny, Sp: spóźniony, Us: usprawiedliwiony">
        <input type="date" aria-label="Data" max={today} value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} !w-auto`} />
        {lesson && (
          <Select aria-label="Lekcja" className="!w-auto" value={lesson.id} onChange={(e) => setChosen(Number(e.target.value))} options={data.lessons.map((l) => ({ value: l.id, label: `${l.period}. (${periods[l.period - 1].start}) ${l.className} · ${l.subjectName}` }))} />
        )}
      </PageHeader>
      <ErrorBox>{error}</ErrorBox>
      {data && !lesson && <Card><Empty>Brak lekcji w tym dniu. Wybierz inną datę.</Empty></Card>}
      {lesson && <Register key={`${lesson.id}-${date}`} lessonId={lesson.id} date={date} />}
    </>
  );
}

export function AttendancePage() {
  const { user } = useAuth();
  const { student } = useSchool();
  if (user.role === 'admin' || user.role === 'teacher') return <TakeAttendance />;
  return (
    <>
      <PageHeader title="Frekwencja" subtitle={student && `${student.fullName}, klasa ${student.className}`} />
      {student ? <StudentAttendance studentId={student.id} /> : <Card><Empty>Brak przypisanego ucznia.</Empty></Card>}
    </>
  );
}
