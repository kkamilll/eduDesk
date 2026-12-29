import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useSchool } from '../context/SchoolContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, PageHeader, Select, inputClass, useAction, useLoad } from '../components/ui.jsx';
import { EVENT_TYPES, formatDay } from '../components/format.js';

function EventForm({ onClose, onSaved }) {
  const { assignments, today } = useSchool();
  const [form, setForm] = useState({ assignmentId: assignments[0].id, type: 'test', title: '', description: '', date: today });
  const { error, busy, run } = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    if (await run(() => apiRequest('/api/events', { method: 'POST', body: { ...form, assignmentId: Number(form.assignmentId) } }))) onSaved();
  };
  return (
    <Modal title="Nowy termin" onClose={onClose}>
      <ErrorBox>{error}</ErrorBox>
      <form onSubmit={save} className="space-y-4">
        <Field label="Klasa i przedmiot"><Select value={form.assignmentId} onChange={set('assignmentId')} options={assignments.map((a) => ({ value: a.id, label: `${a.className} · ${a.subjectName}` }))} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Rodzaj"><Select value={form.type} onChange={set('type')} options={Object.entries(EVENT_TYPES).map(([value, t]) => ({ value, label: t.label }))} /></Field>
          <Field label="Data"><input type="date" required min={today} value={form.date} onChange={set('date')} className={inputClass} /></Field>
        </div>
        <Field label="Tytuł"><input required minLength={2} maxLength={120} value={form.title} onChange={set('title')} className={inputClass} /></Field>
        <Field label="Opis (opcjonalnie)"><textarea rows={3} maxLength={1000} value={form.description} onChange={set('description')} className={inputClass} /></Field>
        <div className="flex justify-end"><Button type="submit" disabled={busy}>Dodaj</Button></div>
      </form>
    </Modal>
  );
}

export function EventsPage() {
  const { assignments, student } = useSchool();
  const { data, error, reload } = useLoad('/api/events');
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const events = data?.events.filter((e) => !student || e.classId === student.classId) ?? [];
  const remove = async (event) => {
    if (window.confirm(`Usunąć termin „${event.title}”?`) && (await action.run(() => apiRequest(`/api/events/${event.id}`, { method: 'DELETE' })))) reload();
  };

  return (
    <>
      <PageHeader title="Terminarz" subtitle="Nadchodzące sprawdziany, kartkówki i zadania domowe">
        {assignments.length > 0 && <Button onClick={() => setAdding(true)}><Plus className="w-4 h-4" /> Nowy termin</Button>}
      </PageHeader>
      <ErrorBox>{error || action.error}</ErrorBox>
      {!data && !error && <Loading />}
      {data && events.length === 0 && <Card><Empty>Brak nadchodzących terminów.</Empty></Card>}
      <div className="space-y-4">
        {Object.entries(Object.groupBy(events, (e) => e.date)).map(([date, items]) => (
          <Card key={date} title={formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}>
            <ul className="divide-y divide-slate-100">
              {items.map((e) => (
                <li key={e.id} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><Badge tone={EVENT_TYPES[e.type].tone}>{EVENT_TYPES[e.type].label}</Badge><span className="text-sm font-medium">{e.title}</span></div>
                    <div className="text-xs text-slate-500 mt-1">{e.className} · {e.subjectName} · {e.authorName}</div>
                    {e.description && <p className="text-sm text-slate-600 mt-1 whitespace-pre-line break-words">{e.description}</p>}
                  </div>
                  {e.canDelete && <button type="button" disabled={action.busy} onClick={() => remove(e)} aria-label={`Usuń: ${e.title}`} className="p-2 rounded-lg text-slate-500 hover:text-rose-700"><Trash2 className="w-4 h-4" /></button>}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
      {adding && <EventForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
    </>
  );
}
