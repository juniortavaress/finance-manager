// Menu lateral com os grupos de navegação, privacidade dos valores e o menu do perfil (Configurações, Baixar app, Sair).
// Para admin, clique duplo no perfil (ou o item do menu) alterna entre o app e a área de administração.
// Usado por:
//   - app/shared.test.jsx
//   - shared/components/layout/AppLayout.jsx

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../ui/toast/ToastContext';
import { setValuesHidden, subscribePrivacy, valuesHidden } from '../../utils/privacy';
import { useInstallApp } from '../../hooks/useInstallApp';
import { ADMIN_NAV_GROUPS, NAV_GROUPS } from './navigation';
import { useAdminMode } from '../../hooks/useAdminMode';
import UserAvatar from './UserAvatar';
import { useExclusivePopup } from '../../ui/popups/useExclusivePopup';
import { IconLogout, IconChevronDown, IconDownload, IconEye, IconEyeOff, IconGear, IconHome, IconShield } from '../icons/index';

const COLLAPSED_KEY = 'atmos_sidebar_collapsed';

export default function Sidebar() {
  // Recolhido: so' os icones. A escolha fica salva neste aparelho.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const [menuOpen, setMenuOpen] = useState(false);
  const hidden = useSyncExternalStore(subscribePrivacy, valuesHidden);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { showInfo } = useToast();
  const { canShow: canInstallApp, install: handleInstall } = useInstallApp();
  const { pathname } = useLocation();
  const footRef = useRef(null);
  const { canAdmin, inAdmin, toggle: toggleAdmin } = useAdminMode();
  const groups = inAdmin ? ADMIN_NAV_GROUPS : NAV_GROUPS;

  useExclusivePopup(menuOpen, () => setMenuOpen(false));
  useEffect(() => setMenuOpen(false), [pathname]);

  // Fecha o menu do perfil ao clicar fora dele ou apertar ESC.
  useEffect(() => {
    if (!menuOpen) return undefined;
    function onPointerDown(e) {
      if (footRef.current && !footRef.current.contains(e.target)) setMenuOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  function toggleCollapsed() {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '0' : '1');
    setCollapsed(!collapsed);
  }

  function handleLogout() {
    setMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className={`sidebar${inAdmin ? ' admin-mode' : ''}${collapsed ? ' collapsed' : ''}`}>
      <button
        type="button"
        className="sidebar-toggle"
        aria-label={collapsed ? 'Abrir menu' : 'Recolher menu'}
        title={collapsed ? 'Abrir menu' : 'Recolher menu'}
        aria-expanded={!collapsed}
        onClick={toggleCollapsed}
      >
        <IconChevronDown style={{ transform: `rotate(${collapsed ? -90 : 90}deg)` }} />
      </button>
      <div className="brand">
        <svg className="logo" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="38" height="38" rx="10" fill="#0F5C5C" />
          <circle cx="20" cy="20" r="11.5" stroke="#EEF2F0" strokeWidth="2" />
          <circle cx="20" cy="20" r="2.6" fill="#C0912F" />
          <line x1="20" y1="20" x2="20" y2="11.3" stroke="#EEF2F0" strokeWidth="2" strokeLinecap="round" />
          <line x1="20" y1="20" x2="26" y2="23.2" stroke="#C0912F" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div className="brand-text">
          <div className="wordmark">Atmos</div>
          <span className="sub">{inAdmin ? 'administração' : 'gestão financeira'}</span>
        </div>
      </div>

      <nav>
        {groups.map((group) => (
          <div key={group.label}>
            <div className="navgroup-label"><span>{group.label}</span></div>
            {group.items.map(({ to, label, sidebarLabel, icon: Icon, end, disabled }) =>
              disabled ? (
                <div
                  key={to}
                  className="navitem disabled"
                  onClick={() => showInfo(`${label} em breve.`)}
                >
                  <Icon />
                  <span className="navitem-text">{label}</span>
                  <span className="navitem-soon">em breve</span>
                </div>
              ) : (
                <Fragment key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    title={collapsed ? label : undefined}
                    aria-label={collapsed ? label : undefined}
                    className={({ isActive }) => `navitem${isActive ? ' active' : ''}`}
                  >
                    {({ isActive }) => (
                      <>
                        <Icon />
                        <span className="navitem-text">{sidebarLabel || label}</span>
                        {isActive && !inAdmin && (
                          <span
                            role="button"
                            tabIndex={0}
                            className={`navitem-eye${hidden ? ' on' : ''}`}
                            title={hidden ? 'Mostrar valores' : 'Ocultar valores'}
                            aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setValuesHidden(!hidden);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setValuesHidden(!hidden);
                              }
                            }}
                          >
                            {hidden ? <IconEyeOff /> : <IconEye />}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                </Fragment>
              )
            )}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot" ref={footRef}>
        <button
          className="user-card"
          aria-label={collapsed ? 'Menu do perfil' : undefined}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
          onDoubleClick={
            canAdmin
              ? () => {
                  setMenuOpen(false);
                  toggleAdmin();
                }
              : undefined
          }
        >
          <UserAvatar className="user-avatar" name={user?.name} url={user?.avatar_url} />
          <div className="user-info">
            <div className="user-name">{user?.name}</div>
            <div className="user-email">{inAdmin ? 'Administrador' : user?.email}</div>
          </div>
          <IconChevronDown className="chev" />
        </button>
        <div className={`user-menu${menuOpen ? ' open' : ''}`} role="menu">
          {canAdmin && (
            <button
              type="button"
              role="menuitem"
              className="user-menu-item"
              title="Atalho: clique duplo no seu perfil"
              onClick={() => {
                setMenuOpen(false);
                toggleAdmin();
              }}
            >
              {inAdmin ? <IconHome /> : <IconShield />}
              {inAdmin ? 'Voltar ao app' : 'Modo administrador'}
            </button>
          )}
          <NavLink
            to="/configuracoes"
            role="menuitem"
            className={({ isActive }) => `user-menu-item${isActive ? ' active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            <IconGear />
            Configurações
          </NavLink>
          {canInstallApp && (
            <button
              type="button"
              role="menuitem"
              className="user-menu-item"
              onClick={() => {
                setMenuOpen(false);
                handleInstall();
              }}
            >
              <IconDownload />
              Baixar app
            </button>
          )}
          <button type="button" role="menuitem" className="user-menu-item" onClick={handleLogout}>
            <IconLogout />
            Sair
          </button>
        </div>
      </div>
    </div>
  );
}
