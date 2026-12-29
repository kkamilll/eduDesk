import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { Button, ErrorBox, Field, inputClass, useAction } from './ui.jsx';

const EMPTY = { currentPassword: '', newPassword: '', repeat: '' };

/** Changes the signed-in user's own password. */
export function PasswordForm({ currentLabel = 'Obecne hasło' }) {
  const { changePassword } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [done, setDone] = useState(false);
  const { error, busy, run } = useAction();
  const set = (key) => (e) => { setDone(false); setForm({ ...form, [key]: e.target.value }); };
  const save = async (e) => {
    e.preventDefault();
    const ok = await run(async () => {
      if (form.newPassword !== form.repeat) throw new Error('Nowe hasła nie są takie same.');
      const { repeat, ...body } = form;
      await changePassword(body);
    });
    if (ok) { setForm(EMPTY); setDone(true); }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <ErrorBox>{error}</ErrorBox>
      {done && <p role="status" className="text-sm text-emerald-800">Hasło zmienione. Inne urządzenia zostały wylogowane.</p>}
      <Field label={currentLabel}><input type="password" required autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} className={inputClass} /></Field>
      <Field label="Nowe hasło" hint="Min. 10 znaków, wielka i mała litera, cyfra oraz znak specjalny."><input type="password" required autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} className={inputClass} /></Field>
      <Field label="Powtórz nowe hasło"><input type="password" required autoComplete="new-password" value={form.repeat} onChange={set('repeat')} className={inputClass} /></Field>
      <Button type="submit" disabled={busy}>Zmień hasło</Button>
    </form>
  );
}
