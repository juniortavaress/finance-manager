// Ações de cada tela no botão flutuante "+": a tela registra as suas (usePageActions) e o "+" as mostra.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/admin/corporate-events/CorporateEvents.jsx
//   - pages/investments/dividends/Dividends.jsx
//   - pages/reports/components/ReportShell.jsx
//   - pages/settings/components/CategoriesSection.jsx
//   - shared/components/layout/AppLayout.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';

const PageActionsContext = createContext(null);

/** Guarda as ações registradas pelas telas abertas. Montar uma vez, no layout. */
export function PageActionsProvider({ children }) {
  const [byOwner, setByOwner] = useState({});

  const register = useCallback((owner, actions) => {
    setByOwner((prev) => ({ ...prev, [owner]: actions }));
    return () =>
      setByOwner((prev) => {
        const { [owner]: _removed, ...rest } = prev;
        return rest;
      });
  }, []);

  const actions = useMemo(() => Object.values(byOwner).flat(), [byOwner]);
  const value = useMemo(() => ({ actions, register }), [actions, register]);
  return <PageActionsContext.Provider value={value}>{children}</PageActionsContext.Provider>;
}

/** Ações registradas agora (lidas pelo botão "+"). */
export function usePageActionsList() {
  return useContext(PageActionsContext)?.actions ?? [];
}

/**
 * Registra ações da tela no botão "+" enquanto ela estiver aberta.
 * Cada ação: { key, label, icon, onSelect }. O onSelect pode usar o estado atual da
 * tela sem precisar memorizar nada; o "+" sempre chama a versão mais recente.
 */
export function usePageActions(actions) {
  const ctx = useContext(PageActionsContext);
  const owner = useId();
  const latest = useRef(actions);
  latest.current = actions;
  const signature = actions.map((a) => `${a.key}:${a.label}`).join('|');

  useEffect(() => {
    if (!ctx) return;
    const stable = latest.current.map((a) => ({
      ...a,
      onSelect: () => latest.current.find((x) => x.key === a.key)?.onSelect(),
    }));
    return ctx.register(owner, stable);
    // signature muda quando o conjunto de acoes muda; ctx.register e' estavel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, signature, ctx?.register]);
}
