// Menu de baixo do celular: uma aba por seção; seção com um item só vai direto, com vários abre um popup.
// A última aba é o Perfil: seções de Configurações, Baixar app e Sair. Para admin, o Perfil também
// alterna para a área de administração (item do popup ou toque duplo na aba).
// Usado por: shared/components/layout/AppLayout.jsx

import { useEffect, useState } from 'react';
import { Link, NavLink, matchPath, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useInstallApp } from '../../hooks/useInstallApp';
import { IconDownload, IconHome, IconLogout, IconShield, IconUser } from '../icons/index';
import { useExclusivePopup } from '../../ui/popups/useExclusivePopup';
import { ADMIN_NAV_GROUPS, NAV_GROUPS } from './navigation';
import { useAdminMode } from '../../hooks/useAdminMode';
import { visibleSettingsSections } from './settingsSections';

// Só entra o que dá para abrir (item "em breve" fica de fora).
// Grupo com `splitOnMobile` vira uma aba por item.
const toTabs = (groups) =>
  groups
    .flatMap((g) => (g.splitOnMobile ? g.items.map((i) => ({ label: i.label, icon: i.icon, items: [i] })) : [g]))
    .map((g) => ({ ...g, items: g.items.filter((i) => i.to && !i.disabled) }))
    .filter((g) => g.items.length > 0);
const PROFILE = { label: 'Perfil', icon: IconUser, profile: true, items: [{ to: '/configuracoes' }] };
const APP_TABS = [...toTabs(NAV_GROUPS), PROFILE];
const ADMIN_TABS = [...toTabs(ADMIN_NAV_GROUPS), PROFILE];

const isItemActive = (item, pathname) => !!matchPath({ path: item.to, end: item.end ?? false }, pathname);

export default function MobileNav() {
  const { pathname, search } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { canShow: canInstall, install } = useInstallApp();
  const [openLabel, setOpenLabel] = useState(null);
  const { canAdmin, inAdmin, toggle: toggleAdmin } = useAdminMode();
  const TABS = inAdmin ? ADMIN_TABS : APP_TABS;

  useEffect(() => setOpenLabel(null), [pathname, search]);

  const open = TABS.find((g) => g.label === openLabel);
  const close = () => setOpenLabel(null);
  useExclusivePopup(!!open, close);
  const currentSection = new URLSearchParams(search).get('secao') || 'perfil';

  return (
    <>
      {open && <div className="mobile-nav-scrim" onClick={close} />}
      {open && (
        <div className="mobile-nav-popup" role="menu" aria-label={open.label}>
          {open.profile ? (
            <>
              {canAdmin && (
                <button type="button" role="menuitem" className="mobile-nav-option" onClick={() => { close(); toggleAdmin(); }}>
                  {inAdmin ? <IconHome /> : <IconShield />}
                  {inAdmin ? 'Voltar ao app' : 'Modo administrador'}
                </button>
              )}
              {visibleSettingsSections(user).map(({ key, label, icon: Icon }) => (
                <Link
                  key={key}
                  to={`/configuracoes?secao=${key}`}
                  role="menuitem"
                  onClick={close}
                  className={`mobile-nav-option${pathname === '/configuracoes' && currentSection === key ? ' active' : ''}`}
                >
                  <Icon />
                  {label}
                </Link>
              ))}
              {canInstall && (
                <button type="button" role="menuitem" className="mobile-nav-option" onClick={() => { close(); install(); }}>
                  <IconDownload />
                  Baixar app
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="mobile-nav-option"
                onClick={() => { close(); logout(); navigate('/login', { replace: true }); }}
              >
                <IconLogout />
                Sair
              </button>
            </>
          ) : (
            open.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                role="menuitem"
                onClick={close}
                className={({ isActive }) => `mobile-nav-option${isActive ? ' active' : ''}`}
              >
                <Icon />
                {label}
              </NavLink>
            ))
          )}
        </div>
      )}
      <div className="mobile-nav" role="navigation" aria-label="Navegação principal">
        {TABS.map((group) => {
          const Icon = group.icon;
          const active = group.items.some((i) => isItemActive(i, pathname));
          const tab = `mobile-nav-tab${active ? ' active' : ''}`;
          const content = (
            <>
              <Icon />
              <span>{group.label}</span>
            </>
          );
          return group.items.length === 1 && !group.profile ? (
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
              onDoubleClick={
                group.profile && canAdmin
                  ? () => {
                      close();
                      toggleAdmin();
                    }
                  : undefined
              }
            >
              {content}
            </button>
          );
        })}
      </div>
    </>
  );
}
