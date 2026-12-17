// Modo administrador: diz se a tela atual é da área admin e alterna entre ela e o app (só para admin).
// Usado por:
//   - shared/components/layout/MobileNav.jsx
//   - shared/components/layout/Sidebar.jsx

import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { isAdminPath } from '../components/layout/navigation';

// Onde cada modo estava, para a troca voltar ao mesmo lugar (só nesta aba).
const LAST_APP = 'atmos.lastAppPath';
const LAST_ADMIN = 'atmos.lastAdminPath';

function remember(key, path) {
  try {
    sessionStorage.setItem(key, path);
  } catch {
    // sem sessionStorage (modo privado antigo): a troca vai para a tela inicial
  }
}

function recall(key, fallback) {
  try {
    return sessionStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

export function useAdminMode() {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const canAdmin = !!user?.is_admin;
  const inAdmin = isAdminPath(pathname);

  const toggle = useCallback(() => {
    if (!canAdmin) return;
    if (inAdmin) {
      remember(LAST_ADMIN, pathname + search);
      navigate(recall(LAST_APP, '/'));
    } else {
      remember(LAST_APP, pathname + search);
      navigate(recall(LAST_ADMIN, '/admin'));
    }
  }, [canAdmin, inAdmin, pathname, search, navigate]);

  return { canAdmin, inAdmin: canAdmin && inAdmin, toggle };
}
