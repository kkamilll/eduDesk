import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, setCsrfToken, setSessionExpiredHandler } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const apply = (data) => {
    setCsrfToken(data?.csrfToken);
    setUser(data?.user ?? null);
  };

  useEffect(() => {
    setSessionExpiredHandler(() => apply(null));
    apiRequest('/api/auth/me')
      .then(apply)
      .catch(() => apply(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => apply(await apiRequest('/api/auth/login', { method: 'POST', body: { email, password } }));

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    apply(null);
  };

  const changePassword = async (body) => {
    await apiRequest('/api/auth/change-password', { method: 'POST', body });
    setUser((current) => current && { ...current, mustChangePassword: false });
  };

  return <AuthContext.Provider value={{ user, loading, login, logout, changePassword }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
