// Menu de baixo do celular: uma aba por seção; seção com um item só vai direto, com vários abre um popup.
// Usado por: shared/components/layout/AppLayout.jsx

import { useEffect, useState } from 'react';
import { Link, NavLink, matchPath, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useInstallApp } from '../../hooks/useInstallApp';
import { IconDownload, IconLogout } from '../icons/index';
import { useExclusivePopup } from '../../ui/popups/useExclusivePopup';
import { NAV_GROUPS } from './navigation';

// Só entra o que dá para abrir (item "em breve" e o "Baixar app" ficam de fora).
const GROUPS = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.to && !i.disabled) })).filter((g) => g.items.length > 0);

const isItemActive = (item, pathname) => !!matchPath({ path: item.to, end: item.end ?? false }, pathname);

export default function MobileNav() {
  const { pathname, search } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { canShow: canInstall, install } = useInstallApp();
  const [openLabel, setOpenLabel] = useState(null);

  useEffect(() => setOpenLabel(null), [pathname, search]);

  const open = GROUPS.find((g) => g.label === openLabel);
  useExclusivePopup(!!open, () => setOpenLabel(null));
  const settingsSections = (open?.mobileSettings || []).filter((s) => !s.adminOnly || user?.is_admin);
  // Itens do Ajustes que nao sao uma secao de Configuracoes (ex.: Relatorios) entram junto das opcoes.
  const extraLinks = open?.mobileSettings ? open.items.filter((i) => i.to !== '/configuracoes') : [];
  const currentSection = new URLSearchParams(search).get('secao') || 'perfil';

  return (
    <>
      {open && <div className="mobile-nav-scrim" onClick={() => setOpenLabel(null)} />}
      {open && (
        <div className="mobile-nav-popup" role="menu" aria-label={open.label}>
          {settingsSections.length > 0 && settingsSections.map(({ key, label, icon: Icon }) => (
            <Link
              key={key}
              to={`/configuracoes?secao=${key}`}
              role="menuitem"
              onClick={() => setOpenLabel(null)}
              className={`mobile-nav-option${pathname === '/configuracoes' && currentSection === key ? ' active' : ''}`}
            >
              <Icon />
              {label}
            </Link>
          ))}
          {settingsSections.length > 0 && extraLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              role="menuitem"
              onClick={() => setOpenLabel(null)}
              className={({ isActive }) => `mobile-nav-option${isActive ? ' active' : ''}`}
            >
              <Icon />
              {label}
            </NavLink>
          ))}
          {settingsSections.length > 0 && (
            <>
              {canInstall && (
                <button type="button" role="menuitem" className="mobile-nav-option" onClick={() => { setOpenLabel(null); install(); }}>
                  <IconDownload />
                  Baixar app
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="mobile-nav-option"
                onClick={() => { setOpenLabel(null); logout(); navigate('/login', { replace: true }); }}
              >
                <IconLogout />
                Sair
              </button>
            </>
          )}
          {settingsSections.length === 0 && open.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              role="menuitem"
              onClick={() => setOpenLabel(null)}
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
          return group.items.length === 1 && !group.mobileSettings ? (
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
