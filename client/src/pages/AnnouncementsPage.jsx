import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, PageHeader, Select, inputClass, useAction, useLoad } from '../components/ui.jsx';
import { formatDateTime } from '../components/format.js';

function AnnouncementForm({ options, onClose, onSaved }) {
  const [target, setTarget] = useState(options[0].value);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const { error, busy, run } = useAction();
  const save = async (e) => {
    e.preventDefault();
    const audience = ['all', 'staff'].includes(target) ? { audience: target } : { audience: 'class', classId: Number(target) };
    if (await run(() => apiRequest('/api/announcements', { method: 'POST', body: { ...audience, title, body } }))) onSaved();
  };
  return (
    <Modal title="Nowe ogłoszenie" onClose={onClose}>
      <ErrorBox>{error}</ErrorBox>
      <form onSubmit={save} className="space-y-4">
        <Field label="Dla kogo"><Select value={target} onChange={(e) => setTarget(e.target.value)} options={options} /></Field>
        <Field label="Tytuł"><input required minLength={2} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} /></Field>
        <Field label="Treść"><textarea required rows={6} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} className={inputClass} /></Field>
        <div className="flex justify-end"><Button type="submit" disabled={busy}>Opublikuj</Button></div>
      </form>
    </Modal>
  );
}

export function AnnouncementsPage() {
  const { user } = useAuth();
  const { classes } = useSchool();
  const { data, error, reload } = useLoad('/api/announcements');
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const options = [
    ...(user.role === 'admin' ? [{ value: 'all', label: 'Cała szkoła' }, { value: 'staff', label: 'Pracownicy' }] : []),
    ...classes.filter((c) => c.isMine).map((c) => ({ value: String(c.id), label: `Klasa ${c.name}` })),
  ];
  const remove = async (a) => {
    if (window.confirm(`Usunąć ogłoszenie „${a.title}”?`) && (await action.run(() => apiRequest(`/api/announcements/${a.id}`, { method: 'DELETE' })))) reload();
  };

  return (
    <>
      <PageHeader title="Ogłoszenia">{options.length > 0 && <Button onClick={() => setAdding(true)}><Plus className="w-4 h-4" /> Nowe ogłoszenie</Button>}</PageHeader>
      <ErrorBox>{error || action.error}</ErrorBox>
      {!data && !error && <Loading />}
      {data?.announcements.length === 0 && <Card><Empty>Brak ogłoszeń.</Empty></Card>}
      <div className="space-y-4">
        {data?.announcements.map((a) => (
          <Card key={a.id}>
            <article className="p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold break-words min-w-0">{a.title}</h2>
                <div className="flex items-center gap-1">
                  <Badge tone={a.audience === 'staff' ? 'amber' : a.audience === 'class' ? 'blue' : 'slate'}>{{ all: 'Cała szkoła', staff: 'Pracownicy', class: `Klasa ${a.className}` }[a.audience]}</Badge>
                  {a.canDelete && <button type="button" disabled={action.busy} onClick={() => remove(a)} aria-label={`Usuń: ${a.title}`} className="p-2 rounded-lg text-slate-500 hover:text-rose-700"><Trash2 className="w-4 h-4" /></button>}
                </div>
              </div>
              <p className="text-sm text-slate-700 mt-2 whitespace-pre-line break-words">{a.body}</p>
              <p className="text-xs text-slate-500 mt-3">{a.authorName} · {formatDateTime(a.createdAt)}</p>
            </article>
          </Card>
        ))}
      </div>
      {adding && <AnnouncementForm options={options} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
    </>
  );
}
