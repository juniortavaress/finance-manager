// Botão de três pontinhos que abre um menu de ações de uma linha (ex.: Cobrar, Acertar).
// Usado por:
//   - pages/friends/group-detail/components/GroupSettingsTab.jsx
//   - pages/friends/overview/components/PersonRow.jsx
//   - shared/ui/modals/friends/friends-list/AddFriendModal.jsx

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useExclusivePopup } from '../../ui/popups/useExclusivePopup';
import { IconMore } from '../icons/index';

/**
 * items: [{ key, label, onSelect, danger? }]. O menu abre em position: fixed (nao e cortado
 * pelos cards) e fecha ao tocar fora, rolar ou apertar ESC.
 */
export default function RowMenu({ items, label = 'Mais ações' }) {
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const open = !!pos;
  const close = () => setPos(null);
  useExclusivePopup(open, close);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  function toggle(e) {
    e.stopPropagation();
    if (open) return close();
    const r = btnRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
  }

  return (
    <>
      <button type="button" ref={btnRef} className="row-menu-btn" aria-label={label} aria-expanded={open} onClick={toggle}>
        <IconMore />
      </button>
      {open &&
        createPortal(
          <>
            <div className="row-menu-scrim" onClick={(e) => { e.stopPropagation(); close(); }} />
            <div className="row-menu" style={{ top: pos.top, right: pos.right }} role="menu">
              {items.map((it) => (
                <button
                  type="button"
                  role="menuitem"
                  key={it.key}
                  className={it.danger ? 'danger' : ''}
                  onClick={(e) => {
                    e.stopPropagation();
                    close();
                    it.onSelect();
                  }}
                >
                  {it.label}
                </button>
              ))}
            </div>
          </>,
          document.body
        )}
    </>
  );
}
