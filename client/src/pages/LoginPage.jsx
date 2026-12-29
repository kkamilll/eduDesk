import React, { useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Button, ErrorBox, Field, inputClass, useAction, useLoad } from '../components/ui.jsx';

const DEMO = [
  ['Administrator', 'admin@szkola.local', 'Admin!Szkola2026'],
  ['Nauczyciel', 'nauczyciel@szkola.local', 'Nauczyciel!2026'],
  ['Uczeń', 'uczen@szkola.local', 'Uczen!Szkola2026'],
  ['Rodzic', 'rodzic@szkola.local', 'Rodzic!Szkola2026'],
];

export function LoginPage() {
  const { login } = useAuth();
  const { data: config } = useLoad('/api/auth/config');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { error, busy, run } = useAction();

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6 text-white">
          <div className="inline-flex w-14 h-14 items-center justify-center rounded-2xl bg-teal-600 mb-3"><GraduationCap className="w-8 h-8" /></div>
          <h1 className="text-2xl font-bold">EduDesk</h1>
          <p className="text-sm text-slate-300 mt-1">Dziennik, plan lekcji i frekwencja</p>
        </div>
        <div className="bg-white rounded-2xl shadow-2xl p-6 sm:p-8">
          <ErrorBox>{error}</ErrorBox>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => login(email, password)); }}>
            <Field label="Adres e-mail">
              <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Hasło">
              <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
            </Field>
            <Button type="submit" disabled={busy} className="w-full">{busy ? 'Logowanie...' : 'Zaloguj się'}</Button>
          </form>
          {config?.demoMode ? (
            <div className="mt-6 pt-5 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-600 mb-2">Konta demo (kliknij, aby wypełnić):</p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO.map(([label, demoEmail, demoPassword]) => (
                  <Button key={label} variant="secondary" onClick={() => { setEmail(demoEmail); setPassword(demoPassword); }}>{label}</Button>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-5 text-xs text-slate-500 text-center">Konta zakłada administrator szkoły.</p>
          )}
        </div>
      </div>
    </div>
  );
}
