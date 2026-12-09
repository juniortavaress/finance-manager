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
  IconUsers,
} from '../icons/index';

// `icon` da seção e' o do menu de baixo (celular).
// Configurações, Baixar app e Sair ficam no menu do perfil (cartão do usuário no desktop, aba Perfil no celular).
export const NAV_GROUPS = [
  {
    label: 'Início',
    icon: IconDashboard,
    items: [
      { to: '/', label: 'Dashboard', icon: IconDashboard, end: true },
      { to: '/novo-dashboard', label: 'Novo dashboard', icon: IconDashboard },
      { to: '/relatorios', label: 'Relatórios', icon: IconChart },
    ],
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
      { to: '/investimentos', label: 'Carteira', icon: IconWallet, end: true },
      { to: '/investimentos/movimentacoes', label: 'Movimentações', icon: IconSwap },
      { to: '/investimentos/dividendos', label: 'Dividendos', icon: IconCoin },
    ],
  },
];
