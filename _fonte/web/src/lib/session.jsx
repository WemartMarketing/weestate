// Sessão do usuário (quem está logado, vínculos e áreas liberadas). As permissões reais são sempre conferidas pela API.
// Quem entrou (corretor aprovado ou equipe) vê valores e materiais; visitante vê só dados gerais.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext({ me: undefined, user: undefined });
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }) {
  const [me, setMe] = useState(undefined);
  const refresh = useCallback(() => api('/auth/me').then(setMe, () => setMe(null)), []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = useCallback(async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setMe(null); }, []);
  const stopSupport = useCallback(async () => { setMe(await api('/auth/support/stop', { method: 'POST' })); }, []);
  // `user` é o mesmo objeto que `me` (nome usado pelas telas de cadastro e de conteúdo bloqueado).
  return <Ctx.Provider value={{ me, user: me, setMe, refresh, logout, stopSupport }}>{children}</Ctx.Provider>;
}

/** Sai e volta para o início, recarregando a página. */
export async function logout() {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  window.location.assign('/');
}

/** Destino seguro após login/cadastro: só caminhos internos. */
export function safeNext(v) {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : '/';
}

/** Para onde levar o usuário depois de entrar. */
export function homeFor(me) {
  if (!me) return '/';
  if (me.areas?.master) return '/master';
  if (me.areas?.manager) return '/gestor';
  return '/inicio';
}
