// Sessão do usuário logado (login, cadastro, logout, perfil) e provider/hook useAuth.
// Usado por: vários arquivos (25 no total)

import { createContext, Fragment, useContext, useEffect, useState, useCallback } from 'react';
import { getToken, setToken } from '../../api/client';
import { authApi } from '../../api/resources';
import { setDefaultCurrency } from '../utils/currency';
import { clearFetchCache } from '../hooks/useFetch';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  function applyUser(u) {
    setUser(u);
    setDefaultCurrency(u?.currency_default);
  }

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    authApi
      .me()
      .then((data) => {
        if (data.token) setToken(data.token);
        applyUser(data.user);
      })
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await authApi.login(email, password);
    clearFetchCache();
    setToken(data.token);
    applyUser(data.user);
    return data.user;
  }, []);

  // O cadastro nao entra direto: o servidor manda um link de confirmacao por e-mail.
  const register = useCallback(({ name, email, password, next }) => authApi.register({ name, email, password, next }), []);

  // Entrar com a resposta de confirmar e-mail ou redefinir senha ({ token, user }).
  const startSession = useCallback((data) => {
    clearFetchCache();
    setToken(data.token);
    applyUser(data.user);
    return data.user;
  }, []);

  const updateUser = useCallback(async (patch) => {
    const data = await authApi.updateMe(patch);
    applyUser(data.user);
    return data.user;
  }, []);

  // Troca (imagem) ou remove (null) a foto de perfil.
  const updateAvatar = useCallback(async (image) => {
    const data = image ? await authApi.uploadAvatar(image) : await authApi.removeAvatar();
    applyUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    // Avisa o servidor para encerrar esta sessao; se falhar, o logout local segue igual.
    authApi.logout().catch(() => {});
    clearFetchCache();
    setToken(null);
    setUser(null);
    setDefaultCurrency('BRL');
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, startSession, logout, updateUser, updateAvatar, isAuthenticated: !!user }}>
      {/* Trocar a moeda padrao remonta a arvore: assim todo valor ja na tela e' reformatado. */}
      <Fragment key={user?.currency_default || 'BRL'}>{children}</Fragment>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
