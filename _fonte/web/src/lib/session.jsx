// Sessão do visitante no site: corretor aprovado (ou equipe) vê valores e materiais.
import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const SessionCtx = createContext({ user: undefined });
export const useSession = () => useContext(SessionCtx);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined);
  useEffect(() => { api('/auth/me').then(setUser).catch(() => setUser(null)); }, []);
  return <SessionCtx.Provider value={{ user }}>{children}</SessionCtx.Provider>;
}

export async function logout() {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  window.location.assign('/');
}

/** Destino seguro após login/cadastro: só caminhos internos. */
export function safeNext(v) {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : '/';
}
