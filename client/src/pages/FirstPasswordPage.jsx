import React from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { PasswordForm } from '../components/PasswordForm.jsx';

/** Shown instead of the whole system until the starting password is changed. */
export function FirstPasswordPage() {
  const { user, logout } = useAuth();
  return (
    <main className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 sm:p-8">
        <h1 className="text-xl font-bold">Ustaw własne hasło</h1>
        <p className="text-sm text-slate-600 mt-1 mb-5">{user.fullName}, obecne hasło nadał administrator. Zmień je, aby korzystać z systemu.</p>
        <PasswordForm currentLabel="Hasło otrzymane od administratora" />
        <button type="button" onClick={() => logout().catch(() => window.location.reload())} className="mt-5 text-sm font-medium text-teal-700 hover:underline">Wyloguj się</button>
      </div>
    </main>
  );
}
