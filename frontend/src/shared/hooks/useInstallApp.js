// Instalar o app (PWA): diz se o botão "Baixar app" deve aparecer e faz a instalação ou mostra como instalar.
// Usado por:
//   - shared/components/layout/MobileNav.jsx
//   - shared/components/layout/Sidebar.jsx

import { useEffect, useState } from 'react';
import { useToast } from '../ui/toast/ToastContext';
import { canInstall, isStandalone, onInstallAvailabilityChange, promptInstall } from '../../app/pwa';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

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
    // iPhone nao tem convite automatico: so da para orientar o passo a passo.
    showInfo('No iPhone: toque em Compartilhar e depois em "Adicionar à Tela de Início".');
  }

  // Dentro do app ja instalado nao ha o que baixar.
  // Sem convite do navegador (e fora do iPhone) nao ha o que oferecer, entao o botao nao aparece.
  return { canShow: !isStandalone() && (installable || isIos()), install };
}
