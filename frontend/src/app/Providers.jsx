// Todos os contextos do app juntos: avisos, bolha das dicas e sessao do usuario.
// Usado por: app/App.jsx

import { AuthProvider } from '../shared/auth/AuthContext';
import { ToastProvider } from '../shared/ui/toast/ToastContext';
import TooltipProvider from '../shared/ui/tooltip/TooltipProvider';

export default function Providers({ children }) {
  return (
    <ToastProvider>
      <TooltipProvider />
      <AuthProvider>{children}</AuthProvider>
    </ToastProvider>
  );
}