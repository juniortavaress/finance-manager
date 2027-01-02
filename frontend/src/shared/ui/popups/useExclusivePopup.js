// Garante um popup/dropdown aberto por vez: ao abrir um, os outros fecham.
// Usado por:
//   - pages/accounts-and-banks/components/bank-detail/FilterBar.jsx
//   - pages/dashboard/components/PeriodButton.jsx
//   - shared/components/banks/BankStrip.jsx
//   - shared/components/layout/MobileNav.jsx
//   - shared/components/layout/Sidebar.jsx
//   - shared/components/lists/RowMenu.jsx
//   - shared/components/period/MonthSelector.jsx
//   - shared/components/period/PeriodSelector.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx
//   - shared/ui/dropdown/Dropdown.jsx

import { useEffect, useRef } from 'react';

const EVENT = 'atmos-popup-open';
let counter = 0;

/**
 * Chame no componente do popup: `useExclusivePopup(open, close, kind)`.
 * kind 'popup' = popup de topo (menu de banco, filtros, menu de baixo, "+").
 * kind 'nested' = lista que pode abrir DENTRO de um popup (dropdown, escolha de mes):
 * ela fecha as outras listas e popups alheios, mas nao o popup que a contem.
 */
export function useExclusivePopup(open, close, kind = 'popup') {
  const idRef = useRef(0);
  if (!idRef.current) idRef.current = ++counter;
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent(EVENT, { detail: { id: idRef.current, kind } }));
  }, [open, kind]);

  useEffect(() => {
    if (!open) return undefined;
    function onOtherOpen(e) {
      if (e.detail.id === idRef.current) return;
      if (kind === 'popup' && e.detail.kind === 'nested') return;
      closeRef.current();
    }
    window.addEventListener(EVENT, onOtherOpen);
    return () => window.removeEventListener(EVENT, onOtherOpen);
  }, [open, kind]);
}
