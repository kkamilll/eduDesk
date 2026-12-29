import React, { useEffect, useState } from 'react';
import { BookOpenCheck, CalendarDays, ClipboardCheck, GraduationCap, LayoutDashboard, LogOut, Megaphone, Menu, NotebookPen, Settings, UserCircle, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { ROLES } from './format.js';

const NAV = [
  { id: 'pulpit', label: 'Pulpit', icon: LayoutDashboard },
  { id: 'oceny', label: 'Oceny', icon: BookOpenCheck },
  { id: 'frekwencja', label: 'Frekwencja', icon: ClipboardCheck },
  { id: 'plan', label: 'Plan lekcji', icon: CalendarDays },
  { id: 'terminarz', label: 'Terminarz', icon: NotebookPen },
  { id: 'ogloszenia', label: 'Ogłoszenia', icon: Megaphone },
  { id: 'uczniowie', label: 'Uczniowie', icon: Users, roles: ['admin', 'teacher'] },
  { id: 'administracja', label: 'Administracja', icon: Settings, roles: ['admin'] },
  { id: 'konto', label: 'Moje konto', icon: UserCircle },
];

export const pagesFor = (role) => NAV.filter((item) => !item.roles || item.roles.includes(role));

export function Layout({ page, children }) {
  const { user, logout } = useAuth();
  const { students, student, setStudentId } = useSchool();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [page]);

  return (
    <div className="min-h-screen print:min-h-0 print:block lg:flex">
      <header className="print:hidden lg:hidden sticky top-0 z-30 flex items-center justify-between bg-slate-900 text-white px-4 py-3">
        <span className="font-bold">EduDesk</span>
        <button type="button" onClick={() => setOpen(true)} aria-label="Otwórz menu" className="p-2 -m-2"><Menu className="w-6 h-6" /></button>
      </header>
      {open && <div className="lg:hidden fixed inset-0 z-30 bg-slate-900/50" onClick={() => setOpen(false)} />}

      <aside className={`${open ? 'flex' : 'hidden'} print:hidden lg:flex fixed lg:sticky inset-y-0 left-0 top-0 z-40 h-dvh w-64 shrink-0 flex-col bg-slate-900 text-slate-100`}>
        <div className="px-5 py-5 flex items-center gap-3 border-b border-slate-800">
          <div className="w-9 h-9 rounded-xl bg-teal-600 flex items-center justify-center"><GraduationCap className="w-5 h-5" /></div>
          <div className="flex-1">
            <div className="font-bold tracking-tight">EduDesk</div>
            <div className="text-xs text-slate-400">System szkolny</div>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Zamknij menu" className="lg:hidden p-1"><X className="w-5 h-5" /></button>
        </div>

        {students.length > 1 && (
          <label className="block px-4 pt-4 text-xs text-slate-400">
            Dziecko
            <select
              value={student.id}
              onChange={(e) => setStudentId(Number(e.target.value))}
              className="mt-1 w-full rounded-lg bg-slate-800 border border-slate-700 px-2 py-2 text-sm text-white"
            >
              {students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.className})</option>)}
            </select>
          </label>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {pagesFor(user.role).map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              href={`#/${id}`}
              aria-current={page === id ? 'page' : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${page === id ? 'bg-teal-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
            >
              <Icon className="w-4 h-4 shrink-0" /> {label}
            </a>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="text-sm font-medium truncate">{user.fullName}</div>
          <div className="text-xs text-slate-400 mb-3">{ROLES[user.role]}</div>
          <button type="button" onClick={() => logout().catch(() => window.location.reload())} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700">
            <LogOut className="w-3.5 h-3.5" /> Wyloguj się
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 print:p-0">
        <div className="max-w-6xl mx-auto print:max-w-none">{children}</div>
      </main>
    </div>
  );
}
