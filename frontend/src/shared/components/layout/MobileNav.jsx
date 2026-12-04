// Menu de baixo do celular: uma aba por seção; seção com um item só vai direto, com vários abre um popup.
// Usado por: shared/components/layout/AppLayout.jsx

import { useEffect, useState } from 'react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { NAV_GROUPS } from './navigation';

// Só entra o que dá para abrir (item "em breve" e o "Baixar app" ficam de fora).
const GROUPS = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.to && !i.disabled) })).filter((g) => g.items.length > 0);

const isItemActive = (item, pathname) => !!matchPath({ path: item.to, end: item.end ?? false }, pathname);

export default function MobileNav() {
  const { pathname } = useLocation();
  const [openLabel, setOpenLabel] = useState(null);

  useEffect(() => setOpenLabel(null), [pathname]);

  const open = GROUPS.find((g) => g.label === openLabel);

  return (
    <>
      {open && <div className="mobile-nav-scrim" onClick={() => setOpenLabel(null)} />}
      {open && (
        <div className="mobile-nav-popup" role="menu" aria-label={open.label}>
          {open.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              role="menuitem"
              className={({ isActive }) => `mobile-nav-option${isActive ? ' active' : ''}`}
            >
              <Icon />
              {label}
            </NavLink>
          ))}
        </div>
      )}
      <div className="mobile-nav" role="navigation" aria-label="Navegação principal">
        {GROUPS.map((group) => {
          const Icon = group.icon;
          const active = group.items.some((i) => isItemActive(i, pathname));
          const tab = `mobile-nav-tab${active ? ' active' : ''}`;
          const content = (
            <>
              <Icon />
              <span>{group.label}</span>
            </>
          );
          return group.items.length === 1 ? (
            <NavLink key={group.label} to={group.items[0].to} end={group.items[0].end} className={tab} aria-current={active ? 'page' : undefined}>
              {content}
            </NavLink>
          ) : (
            <button
              key={group.label}
              type="button"
              className={tab}
              aria-haspopup="menu"
              aria-expanded={openLabel === group.label}
              onClick={() => setOpenLabel((cur) => (cur === group.label ? null : group.label))}
            >
              {content}
            </button>
          );
        })}
      </div>
    </>
  );
}
