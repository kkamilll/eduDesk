import React, { useEffect, useState } from 'react';
import { useAuth } from './context/AuthContext.jsx';
import { SchoolProvider } from './context/SchoolContext.jsx';
import { Layout, pagesFor } from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import { FirstPasswordPage } from './pages/FirstPasswordPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { GradesPage } from './pages/GradesPage.jsx';
import { AttendancePage } from './pages/AttendancePage.jsx';
import { TimetablePage } from './pages/TimetablePage.jsx';
import { EventsPage } from './pages/EventsPage.jsx';
import { AnnouncementsPage } from './pages/AnnouncementsPage.jsx';
import { StudentsPage } from './pages/StudentsPage.jsx';
import { AdminPage } from './pages/AdminPage.jsx';
import { AccountPage } from './pages/AccountPage.jsx';

const PAGES = {
  pulpit: DashboardPage,
  oceny: GradesPage,
  frekwencja: AttendancePage,
  plan: TimetablePage,
  terminarz: EventsPage,
  ogloszenia: AnnouncementsPage,
  uczniowie: StudentsPage,
  administracja: AdminPage,
  konto: AccountPage,
};

/** The page lives in the address (#/oceny), so refresh and the Back button work. */
function useHashPage() {
  const read = () => window.location.hash.replace(/^#\/?/, '');
  const [page, setPage] = useState(read);
  useEffect(() => {
    const update = () => setPage(read());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return page;
}

export default function App() {
  const { user, loading } = useAuth();
  const requested = useHashPage();
  if (loading) return <Loading />;
  if (!user) return <LoginPage />;
  if (user.mustChangePassword) return <FirstPasswordPage />;

  const page = pagesFor(user.role).some((p) => p.id === requested) ? requested : 'pulpit';
  const Page = PAGES[page];
  return (
    <SchoolProvider key={user.id}>
      <Layout page={page}><Page /></Layout>
    </SchoolProvider>
  );
}
