// Seções da tela de Configurações (abas no desktop, popup do menu de baixo no celular).
// Usado por:
//   - pages/settings/Settings.jsx
//   - shared/components/layout/MobileNav.jsx

import { IconBank, IconGrid, IconDownload, IconLock, IconSliders, IconUser, IconTrendUp } from '../icons/index';

export const SETTINGS_SECTIONS = [
  { key: 'perfil', label: 'Perfil', icon: IconUser },
  { key: 'bancos', label: 'Bancos', icon: IconBank },
  { key: 'categorias', label: 'Categorias', icon: IconGrid },
  { key: 'preferencias', label: 'Preferências', icon: IconSliders },
  { key: 'dados', label: 'Meus dados', icon: IconDownload },
  { key: 'seguranca', label: 'Segurança', icon: IconLock },
  { key: 'mercado', label: 'Eventos societários', icon: IconTrendUp, adminOnly: true },
];

export const visibleSettingsSections = (user) => SETTINGS_SECTIONS.filter((s) => !s.adminOnly || user?.is_admin);
