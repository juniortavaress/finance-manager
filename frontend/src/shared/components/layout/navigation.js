// Estrutura do menu do app (seções e itens), compartilhada pela barra lateral e pelo menu de baixo do celular.
// Usado por:
//   - shared/components/layout/MobileNav.jsx
//   - shared/components/layout/Sidebar.jsx

import {
  IconDashboard,
  IconBank,
  IconSwap,
  IconInstallments,
  IconRepeat,
  IconTrendUp,
  IconWallet,
  IconCoin,
  IconChart,
  IconGear,
  IconUsers,
} from '../icons/index';
import { SETTINGS_SECTIONS } from './settingsSections';

// `icon` da seção e' o do menu de baixo (celular). `install: true` e' o "Baixar app" (so' na barra lateral).
export const NAV_GROUPS = [
  {
    label: 'Início',
    icon: IconDashboard,
    items: [{ to: '/', label: 'Dashboard', icon: IconDashboard, end: true }],
  },
  {
    label: 'Dia a dia',
    icon: IconBank,
    items: [
      { to: '/contas', label: 'Contas & Bancos', icon: IconBank, end: true },
      { to: '/recorrentes', label: 'Recorrentes', icon: IconRepeat },
      { to: '/parcelas', label: 'Parcelas', icon: IconInstallments },
      { to: '/amigos', label: 'Amigos', icon: IconUsers },
    ],
  },
  {
    label: 'Investimentos',
    icon: IconTrendUp,
    items: [
      { to: '/investimentos', label: 'Visão geral', icon: IconTrendUp, end: true },
      { to: '/investimentos/carteira', label: 'Carteira', icon: IconWallet },
      { to: '/investimentos/compras-vendas', label: 'Compras e vendas', icon: IconSwap },
      { to: '/investimentos/dividendos', label: 'Dividendos', icon: IconCoin },
      { to: '/cotacoes', label: 'Cotações', icon: IconChart },
    ],
  },
  {
    label: 'Ajustes',
    icon: IconGear,
    items: [
      { install: true },
      { to: '/relatorios', label: 'Relatórios', icon: IconChart },
      { to: '/configuracoes', label: 'Configurações', icon: IconGear },
    ],
    // No celular, o menu de Ajustes abre um popup com Relatórios e as seções de Configurações.
    mobileSettings: SETTINGS_SECTIONS,
  },
];
