import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { formatDateTime, gradeLabel } from './format.js';

/** Loads a GET endpoint. A null path loads nothing; answers to outdated requests are ignored. */
export function useLoad(path) {
  const [state, setState] = useState({ path: null, data: null, error: '' });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    if (!path) return;
    try {
      const data = await apiRequest(path);
      if (request === latest.current) setState({ path, data, error: '' });
    } catch (err) {
      if (request === latest.current) setState({ path, data: null, error: err.message });
    }
  }, [path]);

  useEffect(() => {
    reload();
    return () => { latest.current++; };
  }, [reload]);

  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : '', reload };
}

/** Runs a change on the server and keeps its error and "in progress" state. */
export function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (err) {
      setError(err.message || 'Wystąpił błąd.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, run };
}

const TONES = {
  green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  red: 'bg-rose-50 text-rose-800 border-rose-200',
  amber: 'bg-amber-50 text-amber-900 border-amber-200',
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const Badge = ({ tone = 'slate', children }) => (
  <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>{children}</span>
);

export const Loading = () => <p className="p-8 text-center text-sm text-slate-500">Wczytywanie...</p>;
export const Empty = ({ children }) => <p className="px-5 py-8 text-center text-sm text-slate-500">{children}</p>;

export const ErrorBox = ({ children }) =>
  children ? (
    <div role="alert" className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{children}</span>
    </div>
  ) : null;

export const PageHeader = ({ title, subtitle, children }) => (
  <div className="print:hidden mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="text-sm text-slate-600 mt-1">{subtitle}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

export const Card = ({ title, action, children, className = '' }) => (
  <section className={`bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden ${className}`}>
    {title && (
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
    )}
    {children}
  </section>
);

export const Stat = ({ label, value, hint }) => (
  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
    <div className="text-sm text-slate-600">{label}</div>
    <div className="text-2xl font-bold mt-1">{value}</div>
    {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
  </div>
);

const BUTTONS = {
  primary: 'bg-teal-700 hover:bg-teal-800 text-white',
  secondary: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300',
  danger: 'bg-white hover:bg-rose-50 text-rose-700 border border-rose-200',
};
export const buttonClass = (variant = 'primary') =>
  `inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition disabled:opacity-60 ${BUTTONS[variant]}`;
export const Button = ({ variant, className = '', type = 'button', ...props }) => (
  <button type={type} className={`${buttonClass(variant)} ${className}`} {...props} />
);

export const inputClass = 'w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:ring-2 focus:ring-teal-600 outline-none';
export const Field = ({ label, hint, children }) => (
  <label className="block">
    <span className="block text-sm font-medium text-slate-700 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
  </label>
);

export const Select = ({ options, placeholder, className = '', ...props }) => (
  <select className={`${inputClass} ${className}`} {...props}>
    {placeholder && <option value="">{placeholder}</option>}
    {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

const gradeTone = (v) => (v >= 4.75 ? 'green' : v >= 2.75 ? 'blue' : v >= 1.75 ? 'amber' : 'red');

export function GradeChip({ grade, onClick }) {
  const details = `${grade.category}${grade.description ? `: ${grade.description}` : ''}, waga ${grade.weight}, ${formatDateTime(grade.createdAt)}`;
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      {...(onClick && { type: 'button', onClick })}
      title={details}
      aria-label={`Ocena ${gradeLabel(grade.value)}, ${details}`}
      className={`inline-flex items-center justify-center min-w-8 h-8 px-1.5 rounded-lg border text-sm font-semibold ${TONES[gradeTone(grade.value)]} ${onClick ? 'hover:ring-2 hover:ring-teal-600' : ''}`}
    >
      {gradeLabel(grade.value)}
    </Tag>
  );
}
