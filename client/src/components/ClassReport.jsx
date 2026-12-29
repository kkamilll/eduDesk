import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import { useSchool } from '../context/SchoolContext.jsx';
import { Button, Empty, ErrorBox, Loading, Select, useLoad } from './ui.jsx';
import { conductLabel, formatAverage, formatDay } from './format.js';

const cell = 'border border-slate-400 px-1.5 py-1 print:py-0.5 text-center tabular-nums';

// Chrome mismeasures vertical text when printing, so its height is set explicitly; longer names wrap
const headerHeight = (names) => `${Math.min(22, Math.max(...names.map((n) => n.length))) * 0.62}em`;

const Vertical = ({ height, children }) => (
  <th scope="col" className={`${cell} align-bottom font-medium`}>
    <span style={{ height }} className="inline-block [writing-mode:vertical-rl] rotate-180 text-left leading-tight">{children}</span>
  </th>
);

/** Final grades of the whole class in one period, laid out for printing. */
export function ClassReport({ classId }) {
  const { term, today } = useSchool();
  const [period, setPeriod] = useState(term);
  const { data, error } = useLoad(`/api/classes/${classId}/report?period=${encodeURIComponent(period)}`);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <Loading />;
  const height = headerHeight(['Godz. nieuspr.', ...data.subjects.map((s) => s.name)]);
  const title = data.period.label === 'Końcowa' ? 'oceny końcowe' : data.period.label.toLowerCase();

  return (
    <>
      <div className="print:hidden mb-4 flex flex-wrap items-center gap-3">
        <Select aria-label="Okres" className="!w-auto" value={period} onChange={(e) => setPeriod(e.target.value)} options={data.periods.map((p) => ({ value: p.id, label: p.label }))} />
        <Button onClick={() => window.print()} disabled={data.students.length === 0}><Printer className="w-4 h-4" /> Drukuj lub zapisz PDF</Button>
        {data.missing > 0 && <span className="text-sm text-amber-800">Brakujące oceny: {data.missing}</span>}
      </div>
      {data.students.length === 0 ? <Empty>W tej klasie nie ma uczniów.</Empty> : (
        <article className="report bg-white border border-slate-200 rounded-2xl p-5 overflow-x-auto print:overflow-visible print:border-0 print:rounded-none print:p-0 text-black">
          <h2 className="text-lg font-bold">Zestawienie ocen klasy {data.class.name}: {title}</h2>
          <p className="text-sm mb-3">
            Rok szkolny {period.slice(0, 9)} · Wychowawca: {data.class.homeroomTeacher ?? 'brak'} · Stan na {formatDay(today, { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th scope="col" className={`${cell} align-bottom font-medium`}>Lp.</th>
                <th scope="col" className={`${cell} align-bottom font-medium !text-left`}>Uczeń</th>
                {data.subjects.map((s) => <Vertical key={s.id} height={height}>{s.name}</Vertical>)}
                <th scope="col" className={`${cell} align-bottom font-medium`}>Zachowanie</th>
                <Vertical height={height}>Średnia ocen</Vertical>
                <Vertical height={height}>Frekwencja</Vertical>
                <Vertical height={height}>Godz. nieuspr.</Vertical>
              </tr>
            </thead>
            <tbody>
              {data.students.map((s, i) => (
                <tr key={s.id} className="break-inside-avoid">
                  <td className={cell}>{i + 1}</td>
                  <th scope="row" className={`${cell} !text-left font-medium whitespace-nowrap`}>{s.fullName}</th>
                  {data.subjects.map((x) => <td key={x.id} className={cell}>{s.grades[x.id] ?? '–'}</td>)}
                  <td className={cell}>{conductLabel(s.conduct)}</td>
                  <td className={`${cell} font-semibold`}>{formatAverage(s.average)}</td>
                  <td className={cell}>{s.attendancePercent == null ? '–' : `${s.attendancePercent}%`}</td>
                  <td className={cell}>{s.unexcused}</td>
                </tr>
              ))}
              <tr className="break-inside-avoid font-semibold">
                <td colSpan={2} className={`${cell} !text-left`}>Średnia klasy</td>
                {data.subjects.map((x) => <td key={x.id} className={cell}>{formatAverage(x.average)}</td>)}
                <td colSpan={4} className={cell} />
              </tr>
            </tbody>
          </table>
          <p className="hidden print:block mt-10 ml-auto w-64 border-t border-black pt-1 text-center text-xs">podpis wychowawcy</p>
        </article>
      )}
    </>
  );
}
