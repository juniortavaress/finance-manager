// Cartão só do celular nas Configurações: baixar o app e sair da conta (no desktop isso fica na barra lateral).
// Usado por: pages/settings/Settings.jsx

import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useInstallApp } from '../../../shared/hooks/useInstallApp';
import { IconDownload, IconLogout } from '../../../shared/components/icons';

export default function MobileAccountCard() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { canShow, install } = useInstallApp();

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="set-card set-mobile-only">
      {canShow && (
        <div className="set-row">
          <div>
            <div className="set-row-title">Baixar app</div>
            <div className="set-row-sub">Instale o Atmos na tela inicial do aparelho.</div>
          </div>
          <button type="button" className="set-btn" onClick={install}>
            <IconDownload style={{ width: 14, height: 14 }} /> Baixar
          </button>
        </div>
      )}
      <div className="set-row">
        <div>
          <div className="set-row-title">Sair da conta</div>
          <div className="set-row-sub">Encerra a sessão neste aparelho.</div>
        </div>
        <button type="button" className="set-btn set-btn-danger" onClick={handleLogout}>
          <IconLogout style={{ width: 14, height: 14 }} /> Sair
        </button>
      </div>
    </div>
  );
}
