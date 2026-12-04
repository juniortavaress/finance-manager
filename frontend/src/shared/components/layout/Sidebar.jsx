// Menu lateral com os grupos de navegação, privacidade dos valores e instalação do app.
// Usado por: shared/components/layout/AppLayout.jsx

import { Fragment, useState, useSyncExternalStore } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../ui/toast/ToastContext';
import { setValuesHidden, subscribePrivacy, valuesHidden } from '../../utils/privacy';
import { useInstallApp } from '../../hooks/useInstallApp';
import { NAV_GROUPS } from './navigation';
import { IconLogout, IconChevronDown, IconDownload, IconEye, IconEyeOff } from '../icons/index';

function initials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

export default function Sidebar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const hidden = useSyncExternalStore(subscribePrivacy, valuesHidden);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { showInfo } = useToast();
  const { canShow: canInstallApp, install: handleInstall } = useInstallApp();

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="sidebar">
      <div className="brand">
        <svg className="logo" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="38" height="38" rx="10" fill="#0F5C5C" />
          <circle cx="20" cy="20" r="11.5" stroke="#EEF2F0" strokeWidth="2" />
          <circle cx="20" cy="20" r="2.6" fill="#C0912F" />
          <line x1="20" y1="20" x2="20" y2="11.3" stroke="#EEF2F0" strokeWidth="2" strokeLinecap="round" />
          <line x1="20" y1="20" x2="26" y2="23.2" stroke="#C0912F" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div>
          <div className="wordmark">Atmos</div>
          <span className="sub">gestão financeira</span>
        </div>
      </div>

      <nav>
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="navgroup-label">{group.label}</div>
            {group.items.map(({ to, label, icon: Icon, end, disabled, install }) =>
              install ? (
                canInstallApp && (
                  <button key="install" type="button" className="navitem navitem-button" onClick={handleInstall}>
                    <IconDownload />
                    Baixar app
                  </button>
                )
              ) : disabled ? (
                <div
                  key={to}
                  className="navitem disabled"
                  onClick={() => showInfo(`${label} em breve.`)}
                >
                  <Icon />
                  {label}
                  <span className="navitem-soon">em breve</span>
                </div>
              ) : (
                <Fragment key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) => `navitem${isActive ? ' active' : ''}`}
                  >
                    {({ isActive }) => (
                      <>
                        <Icon />
                        {label}
                        {isActive && (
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

      <div className="sidebar-foot">
        <button className="user-card" onClick={() => setMenuOpen((v) => !v)}>
          <div className="user-avatar">{initials(user?.name)}</div>
          <div className="user-info">
            <div className="user-name">{user?.name}</div>
            <div className="user-email">{user?.email}</div>
          </div>
          <IconChevronDown className="chev" />
        </button>
        <div className={`user-menu${menuOpen ? ' open' : ''}`}>
          <button className="user-menu-item" onClick={handleLogout}>
            <IconLogout />
            Sair
          </button>
        </div>
      </div>
    </div>
  );
}
