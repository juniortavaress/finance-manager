// Estrutura do menu do app (seções e itens), compartilhada pela barra lateral e pelo menu de baixo do celular.
// Usado por:
//   - shared/components/layout/MobileNav.jsx
//   - shared/components/layout/Sidebar.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx
//   - shared/hooks/useAdminMode.js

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
  IconActivity,
  IconLog,
} from '../icons/index';

// `icon` da seção e' o do menu de baixo (celular).
// Configurações, Baixar app e Sair ficam no menu do perfil (cartão do usuário no desktop, aba Perfil no celular).
export const NAV_GROUPS = [
  {
    label: 'Início',
    icon: IconDashboard,
    items: [
      { to: '/', label: 'Dashboard', icon: IconDashboard, end: true },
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

// Menu do modo administrador (só para quem tem o papel admin). Alterna com o menu
// acima por clique duplo no perfil ou pelo item "Modo administrador" do menu do perfil.
// `splitOnMobile`: no celular cada item vira uma aba própria, sem popup.
export const ADMIN_NAV_GROUPS = [
  {
    label: 'Administração',
    icon: IconActivity,
    splitOnMobile: true,
    items: [
      { to: '/admin', label: 'Painel', icon: IconActivity, end: true },
      { to: '/admin/usuarios', label: 'Usuários', icon: IconUsers },
      { to: '/admin/eventos', label: 'Eventos', sidebarLabel: 'Eventos societários', icon: IconTrendUp },
      { to: '/admin/registro', label: 'Registro', sidebarLabel: 'Registro de ações', icon: IconLog },
    ],
  },
];

export const isAdminPath = (pathname) => pathname === '/admin' || pathname.startsWith('/admin/');
