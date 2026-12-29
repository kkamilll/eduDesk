import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { Modal } from './Modal.jsx';
import { Badge, Button, ErrorBox, inputClass, useAction } from './ui.jsx';
import { plural } from './format.js';

const TEMPLATE = '\uFEFFImię;Nazwisko;E-mail;Klasa\r\nJan;Przykładowy;jan.przykladowy@example.com;1A\r\n';
const STATUS = { new: ['green', 'Nowy'], exists: ['slate', 'Pominięty'], error: ['red', 'Błąd'] };
const accounts = (n) => plural(n, 'konto', 'konta', 'kont');

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Polish Excel often saves CSV as Windows-1250, so that is the fallback when the file is not UTF-8. */
async function readText(file) {
  if (file.size > 200 * 1024) throw new Error('Plik jest za duży (limit 200 KB).');
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1250').decode(bytes);
  }
}

const send = (csv, confirm) => apiRequest('/api/admin/import/students', { method: 'POST', body: { csv, confirm } });

export function StudentImport({ onClose, onImported }) {
  const [csv, setCsv] = useState('');
  const [rows, setRows] = useState(null);
  const [result, setResult] = useState(null);
  const [saved, setSaved] = useState(false);
  const { error, busy, run } = useAction();

  const choose = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // the same file can be chosen again after a correction
    setRows(null);
    if (!file) return;
    await run(async () => {
      const text = await readText(file);
      const data = await send(text, false);
      setCsv(text);
      setRows(data.rows);
    });
  };
  const confirm = () => run(async () => {
    setResult(await send(csv, true));
    onImported();
  });
  const close = () => {
    if (busy) return;
    if (result && !saved && !window.confirm('Hasła nie zostały pobrane i nie będzie można ich odzyskać. Zamknąć mimo to?')) return;
    onClose();
  };

  if (result) {
    return (
      <Modal title="Import zakończony" onClose={close}>
        <p className="text-sm">Utworzono {accounts(result.created)}. Pobierz listę haseł początkowych i przekaż je uczniom. Każdy ustawi własne hasło przy pierwszym logowaniu.</p>
        <p className="text-sm text-slate-600 mt-2">Hasła są widoczne tylko teraz. Po rozdaniu usuń plik.</p>
        <div className="flex justify-end gap-2 mt-6">
          <Button onClick={() => { download('hasla-uczniow.csv', result.credentials); setSaved(true); }}><Download className="w-4 h-4" /> Pobierz hasła</Button>
          <Button variant="secondary" onClick={close}>Zamknij</Button>
        </div>
      </Modal>
    );
  }

  const count = (status) => rows.filter((r) => r.status === status).length;
  const order = { error: 0, new: 1, exists: 2 };
  return (
    <Modal title="Import uczniów z CSV" onClose={close}>
      <ErrorBox>{error}</ErrorBox>
      <p className="text-sm text-slate-600 mb-3">
        Kolumny: Imię, Nazwisko, E-mail, Klasa. Klasy muszą już istnieć.{' '}
        <button type="button" className="font-medium text-teal-700 hover:underline" onClick={() => download('wzor-uczniowie.csv', TEMPLATE)}>Pobierz wzór</button>
      </p>
      <input type="file" accept=".csv,text/csv" aria-label="Plik CSV" disabled={busy} onChange={choose} className={inputClass} />
      {busy && <p role="status" className="mt-3 text-sm text-slate-600">Przetwarzanie...</p>}
      {rows && (
        <>
          <p className="mt-4 mb-2 text-sm font-medium">Nowi: {count('new')} · Pominięci: {count('exists')} · Błędy: {count('error')}</p>
          <ul className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
            {rows.toSorted((a, b) => order[a.status] - order[b.status]).map((r) => (
              <li key={r.line} className="px-3 py-2 flex items-start gap-3 text-sm">
                <span className="text-xs text-slate-500 w-16 shrink-0 pt-0.5">wiersz {r.line}</span>
                <span className="flex-1 min-w-0 break-words">
                  <b className="font-medium">{r.fullName || '(brak nazwiska)'}</b> {r.className}
                  <span className="block text-xs text-slate-500">{r.email}</span>
                  {r.message && <span className={`block text-xs ${r.status === 'error' ? 'text-rose-700' : 'text-slate-600'}`}>{r.message}</span>}
                </span>
                <Badge tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-end gap-3">
            {count('error') > 0 && <span className="text-sm text-rose-700">Popraw plik i wybierz go ponownie.</span>}
            <Button onClick={confirm} disabled={busy || count('error') > 0 || count('new') === 0}>Utwórz {accounts(count('new'))}</Button>
          </div>
        </>
      )}
    </Modal>
  );
}
