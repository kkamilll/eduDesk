import React, { useState } from 'react';
import { apiRequest } from '../api/client.js';
import { Button, Card, Empty, ErrorBox, Loading, Select, useAction, useLoad } from './ui.jsx';
import { formatAverage } from './format.js';

/**
 * Term and end-of-year grades of one class: a subject or conduct, depending on path.
 * Changes are sent only after "Zapisz".
 */
export function FinalGrades({ path, options, describe }) {
  const { data, error, reload } = useLoad(path);
  const [changes, setChanges] = useState({}); // "studentId|period" -> value or null
  const [saved, setSaved] = useState(false);
  const action = useAction();

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <Loading />;
  if (data.students.length === 0) return <Card><Empty>W tej klasie nie ma uczniów.</Empty></Card>;

  const valueOf = (student, period) => {
    const key = `${student.id}|${period}`;
    return key in changes ? changes[key] : student.finals[period];
  };
  const change = (student, period, text) => {
    const value = text ? Number(text) : null;
    const { [`${student.id}|${period}`]: _previous, ...rest } = changes;
    setSaved(false);
    setChanges(value === student.finals[period] ? rest : { ...rest, [`${student.id}|${period}`]: value });
  };
  const count = Object.keys(changes).length;
  const save = async () => {
    const entries = Object.entries(changes).map(([key, value]) => {
      const [studentId, period] = key.split('|');
      return { studentId: Number(studentId), period, value };
    });
    if (await action.run(() => apiRequest(path, { method: 'PUT', body: { entries } }))) {
      await reload();
      setChanges({});
      setSaved(true);
    }
  };

  return (
    <Card className="!overflow-visible">
      <div className="px-5 py-4 border-b border-slate-100 text-sm text-slate-600 flex flex-wrap gap-x-6 gap-y-1">
        {data.periods.map((p) => (
          <span key={p.id}>{p.label}: {p.open ? <>wystawiono <b className="text-slate-900">{data.students.filter((s) => valueOf(s, p.id) !== null).length} z {data.students.length}</b></> : 'jeszcze zamknięty'}</span>
        ))}
      </div>
      <ul className="divide-y divide-slate-100">
        {data.students.map((s, i) => (
          <li key={s.id} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm w-48"><span className="text-slate-500 inline-block w-7">{i + 1}.</span><span className="font-medium">{s.fullName}</span>{describe && <span className="block pl-7 text-xs text-slate-500">{describe(s)}</span>}</span>
            <div className="flex-1 min-w-full sm:min-w-0 grid sm:grid-cols-3 gap-3">
              {data.periods.map((p) => (
                <label key={p.id} className="block">
                  <span className="flex justify-between text-xs text-slate-600 mb-1"><span>{p.label}</span>{s.averages && <span>średnia {formatAverage(s.averages[p.id])}</span>}</span>
                  <Select
                    aria-label={`${p.label}: ${s.fullName}`}
                    disabled={!p.open || action.busy}
                    value={valueOf(s, p.id) ?? ''}
                    onChange={(e) => change(s, p.id, e.target.value)}
                    placeholder="Brak"
                    options={options}
                    className={`disabled:bg-slate-100 ${`${s.id}|${p.id}` in changes ? '!border-teal-600 !bg-teal-50' : ''}`}
                  />
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-0 rounded-b-2xl bg-white p-5 border-t border-slate-200">
        <ErrorBox>{action.error}</ErrorBox>
        <div className="flex items-center justify-end gap-3">
          <span role="status" className="text-sm text-slate-600">{count > 0 ? `Niezapisane zmiany: ${count}` : saved && 'Zapisano.'}</span>
          <Button onClick={save} disabled={action.busy || count === 0}>Zapisz oceny</Button>
        </div>
      </div>
    </Card>
  );
}
