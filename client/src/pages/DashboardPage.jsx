import React from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { Badge, Card, Empty, ErrorBox, GradeChip, Loading, PageHeader, Stat, useLoad } from '../components/ui.jsx';
import { EVENT_TYPES, formatAverage, formatDay, plural } from '../components/format.js';

const More = ({ to }) => <a href={`#/${to}`} className="text-sm font-medium text-teal-700 hover:underline">Zobacz wszystkie</a>;

function Lessons({ lessons, forTeacher }) {
  const { periods } = useSchool();
  return (
    <Card title="Lekcje dzisiaj" action={<More to="plan" />}>
      {lessons.length === 0 && <Empty>Dziś nie ma lekcji.</Empty>}
      <ul className="divide-y divide-slate-100">
        {lessons.map((l) => (
          <li key={l.id} className="px-5 py-3 flex items-center gap-4">
            <span className="text-sm text-slate-500 tabular-nums w-12">{periods[l.period - 1].start}</span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">{l.subjectName}{forTeacher && ` · ${l.className}`}</div>
              <div className="text-xs text-slate-500">{[l.room && `Sala: ${l.room}`, !forTeacher && l.teacherName].filter(Boolean).join(' · ')}</div>
            </div>
            {forTeacher && (l.attendanceTaken ? <Badge tone="green">Obecność sprawdzona</Badge> : <a href="#/frekwencja" className="text-sm font-medium text-teal-700 hover:underline">Sprawdź obecność</a>)}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Events({ classId }) {
  const { data } = useLoad('/api/events');
  const events = data?.events.filter((e) => !classId || e.classId === classId).slice(0, 5);
  return (
    <Card title="Nadchodzące terminy" action={<More to="terminarz" />}>
      {events?.length === 0 && <Empty>Brak terminów.</Empty>}
      <ul className="divide-y divide-slate-100">
        {events?.map((e) => (
          <li key={e.id} className="px-5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">{e.title}</div>
              <div className="text-xs text-slate-500">{formatDay(e.date)} · {e.subjectName}{!classId && ` · ${e.className}`}</div>
            </div>
            <Badge tone={EVENT_TYPES[e.type].tone}>{EVENT_TYPES[e.type].label}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Announcements() {
  const { data } = useLoad('/api/announcements');
  return (
    <Card title="Ogłoszenia" action={<More to="ogloszenia" />}>
      {data?.announcements.length === 0 && <Empty>Brak ogłoszeń.</Empty>}
      <ul className="divide-y divide-slate-100">
        {data?.announcements.slice(0, 3).map((a) => (
          <li key={a.id} className="px-5 py-3">
            <div className="text-sm font-medium">{a.title}</div>
            <p className="text-sm text-slate-600 line-clamp-2">{a.body}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AdminView({ data }) {
  const { stats, attendance } = data;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label="Uczniowie" value={stats.students} />
        <Stat label="Nauczyciele" value={stats.teachers} />
        <Stat label="Klasy" value={stats.classes} />
        <Stat label="Nieobecni dzisiaj" value={stats.absentToday} hint="uczniowie z min. 1 nieobecnością" />
      </div>
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <Card title="Frekwencja klas, ostatnie 30 dni">
          {attendance.length === 0 && <Empty>Brak danych o frekwencji.</Empty>}
          <div className="p-5 space-y-4 empty:hidden">
            {attendance.map((c) => (
              <div key={c.name}>
                <div className="flex justify-between text-sm mb-1"><span className="font-medium">{c.name}</span><span>{c.percent}%</span></div>
                <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-teal-600" style={{ width: `${c.percent}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>
        <Announcements />
        <Events />
      </div>
    </>
  );
}

function TeacherView({ data }) {
  return (
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      <Lessons lessons={data.lessons} forTeacher />
      <Card title="Nieusprawiedliwione w mojej klasie">
        {data.unexcused.length === 0 && <Empty>Brak nieusprawiedliwionych godzin.</Empty>}
        <ul className="divide-y divide-slate-100">
          {data.unexcused.map((s) => (
            <li key={s.id} className="px-5 py-3 flex justify-between text-sm">
              <span className="font-medium">{s.fullName}</span><Badge tone="red">{plural(s.hours, 'godzina', 'godziny', 'godzin')}</Badge>
            </li>
          ))}
        </ul>
      </Card>
      <Events />
      <Announcements />
    </div>
  );
}

function StudentView({ data }) {
  return (
    <>
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        <Stat label="Średnia w semestrze" value={formatAverage(data.average)} hint="średnia ze wszystkich przedmiotów" />
        <Stat label="Frekwencja" value={data.attendancePercent == null ? '–' : `${data.attendancePercent}%`} hint="od początku roku szkolnego" />
        <Stat label="Nieusprawiedliwione" value={plural(data.unexcused, 'godzina', 'godziny', 'godzin')} hint={data.student.homeroomTeacher && `Wychowawca: ${data.student.homeroomTeacher}`} />
      </div>
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <Lessons lessons={data.lessons} />
        <Card title="Ostatnie oceny" action={<More to="oceny" />}>
          {data.recentGrades.length === 0 && <Empty>Brak ocen w tym semestrze.</Empty>}
          <ul className="divide-y divide-slate-100">
            {data.recentGrades.map((g) => (
              <li key={g.id} className="px-5 py-3 flex items-center gap-4">
                <GradeChip grade={g} />
                <div className="min-w-0">
                  <div className="text-sm font-medium">{g.subjectName}</div>
                  <div className="text-xs text-slate-500">{g.category}{g.description && ` · ${g.description}`}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Events classId={data.student.classId} />
        <Announcements />
      </div>
    </>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { student, today } = useSchool();
  const isStaff = user.role === 'admin' || user.role === 'teacher';
  const { data, error } = useLoad(isStaff ? '/api/dashboard' : student && `/api/dashboard?studentId=${student.id}`);
  const View = { admin: AdminView, teacher: TeacherView }[user.role] ?? StudentView;
  const day = formatDay(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <>
      <PageHeader title={`Witaj, ${user.fullName.split(' ')[0]}`} subtitle={user.role === 'parent' && student ? `${day} · ${student.fullName}, klasa ${student.className}` : day} />
      <ErrorBox>{error}</ErrorBox>
      {!isStaff && !student ? <Card><Empty>Do tego konta nie przypisano jeszcze ucznia. Skontaktuj się z administratorem.</Empty></Card> : data ? <View data={data} /> : !error && <Loading />}
    </>
  );
}
