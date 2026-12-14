// Sessão do usuário (quem está logado, vínculos e áreas liberadas). As permissões reais são sempre conferidas pela API.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }) {
  const [me, setMe] = useState(undefined);
  const refresh = useCallback(() => api('/auth/me').then(setMe, () => setMe(null)), []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = useCallback(async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setMe(null); }, []);
  const stopSupport = useCallback(async () => { setMe(await api('/auth/support/stop', { method: 'POST' })); }, []);
  return <Ctx.Provider value={{ me, setMe, refresh, logout, stopSupport }}>{children}</Ctx.Provider>;
}

/** Para onde levar o usuário depois de entrar. */
export function homeFor(me) {
  if (!me) return '/';
  if (me.areas?.master) return '/master';
  if (me.areas?.manager) return '/gestor';
  return '/inicio';
}
