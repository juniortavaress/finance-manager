// Instalar o app (PWA): diz se o botão "Baixar app" deve aparecer e faz a instalação ou mostra como instalar.
// Usado por:
//   - pages/settings/components/MobileAccountCard.jsx
//   - shared/components/layout/Sidebar.jsx

import { useEffect, useState } from 'react';
import { useToast } from '../ui/toast/ToastContext';
import { canInstall, isStandalone, onInstallAvailabilityChange, promptInstall } from '../../app/pwa';

export function useInstallApp() {
  const { showInfo } = useToast();
  const [installable, setInstallable] = useState(canInstall());
  useEffect(() => onInstallAvailabilityChange(setInstallable), []);

  async function install() {
    // Le o estado atual do convite (nao o do render), que pode ter chegado depois.
    if (installable || canInstall()) {
      await promptInstall();
      return;
    }
    showInfo(
      'Se o Atmos já está instalado, abra-o pelo ícone do app. Senão, no navegador: menu ⋮ → "Instalar aplicativo". No iPhone: Compartilhar → "Adicionar à Tela de Início".'
    );
  }

  // Dentro do app ja instalado nao ha o que baixar.
  return { canShow: !isStandalone(), install };
}
