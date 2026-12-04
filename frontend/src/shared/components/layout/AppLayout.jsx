// Moldura das páginas logadas: sidebar (desktop), menu de baixo (celular), área de conteúdo e atalhos globais.
// Usado por: app/App.jsx

import { useSyncExternalStore } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import QuickAddTransaction from '../quick-actions/QuickAddTransaction';
import { PageActionsProvider } from '../quick-actions/PageActions';
import { subscribePrivacy, valuesHidden } from '../../utils/privacy';

export default function AppLayout() {
  // fmt() le o modo privacidade direto; remontar a tela faz todos os valores se atualizarem.
  const hidden = useSyncExternalStore(subscribePrivacy, valuesHidden);

  return (
    <PageActionsProvider>
      <div className="app-shell">
        <Sidebar key={`s${hidden}`} />
        <main key={`m${hidden}`}>
          <Outlet />
        </main>
        <QuickAddTransaction />
        <MobileNav />
      </div>
    </PageActionsProvider>
  );
}
