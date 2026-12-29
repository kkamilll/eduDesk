import React from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { PasswordForm } from '../components/PasswordForm.jsx';
import { Card, PageHeader } from '../components/ui.jsx';
import { ROLES } from '../components/format.js';

export function AccountPage() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title="Moje konto" subtitle={`${user.fullName} · ${user.email} · ${ROLES[user.role]}`} />
      <Card title="Zmiana hasła" className="max-w-lg"><div className="p-5"><PasswordForm /></div></Card>
    </>
  );
}
