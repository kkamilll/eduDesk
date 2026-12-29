import React, { createContext, useContext, useState } from 'react';
import { ErrorBox, Loading, useLoad } from '../components/ui.jsx';

const SchoolContext = createContext(null);

/** Shared data for pickers, plus the student currently viewed (a parent can switch between children). */
export function SchoolProvider({ children }) {
  const { data: meta, error, reload } = useLoad('/api/meta');
  const [studentId, setStudentId] = useState(null);

  if (error) return <div className="p-6"><ErrorBox>{error}</ErrorBox></div>;
  if (!meta) return <Loading />;

  const student = meta.students.find((s) => s.id === studentId) ?? meta.students[0] ?? null;
  return <SchoolContext.Provider value={{ ...meta, reloadMeta: reload, student, setStudentId }}>{children}</SchoolContext.Provider>;
}

export const useSchool = () => useContext(SchoolContext);
