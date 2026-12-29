import React, { useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useSchool } from '../context/SchoolContext.jsx';
import { Button, Card, Empty, ErrorBox, Loading, PageHeader, Select, useLoad } from '../components/ui.jsx';
import { StudentGrades, TermSelect } from './GradesPage.jsx';
import { StudentAttendance } from './AttendancePage.jsx';

function StudentCard({ student, className, onBack }) {
  const { term: currentTerm } = useSchool();
  const [term, setTerm] = useState(currentTerm);
  return (
    <>
      <PageHeader title={student.fullName} subtitle={`Klasa ${className}`}>
        <Button variant="secondary" onClick={onBack}><ArrowLeft className="w-4 h-4" /> Lista uczniów</Button>
      </PageHeader>
      <div className="flex items-center justify-between mb-3"><h2 className="text-lg font-semibold">Oceny</h2><TermSelect value={term} onChange={setTerm} /></div>
      <StudentGrades studentId={student.id} term={term} />
      <h2 className="text-lg font-semibold mt-8 mb-3">Frekwencja</h2>
      <StudentAttendance studentId={student.id} />
    </>
  );
}

export function StudentsPage() {
  const { classes } = useSchool();
  const mine = classes.filter((c) => c.isMine);
  const [classId, setClassId] = useState(mine[0]?.id);
  const [student, setStudent] = useState(null);
  const { data, error } = useLoad(classId ? `/api/classes/${classId}/students` : null);

  if (student) return <StudentCard student={student} className={mine.find((c) => c.id === classId)?.name} onBack={() => setStudent(null)} />;
  return (
    <>
      <PageHeader title="Uczniowie" subtitle="Wybierz ucznia, aby zobaczyć oceny i frekwencję">
        {mine.length > 0 && <Select aria-label="Klasa" className="!w-auto" value={classId} onChange={(e) => setClassId(Number(e.target.value))} options={mine.map((c) => ({ value: c.id, label: `Klasa ${c.name}` }))} />}
      </PageHeader>
      <ErrorBox>{error}</ErrorBox>
      {classId && !data && !error && <Loading />}
      {(!classId || data) && (
        <Card>
          {!data?.students.length && <Empty>Brak uczniów.</Empty>}
          <ul className="divide-y divide-slate-100">
            {data?.students.map((s, i) => (
              <li key={s.id}>
                <button type="button" onClick={() => setStudent(s)} className="w-full px-5 py-3 flex items-center justify-between text-left text-sm hover:bg-slate-50">
                  <span><span className="text-slate-500 inline-block w-7">{i + 1}.</span><span className="font-medium">{s.fullName}</span></span>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
