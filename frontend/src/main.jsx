import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global/theme.css';
import './styles/global/layout.css';
import './styles/shared/cards.css';
import './styles/shared/lists.css';
import './styles/modals/modal.css';
import './styles/accounts-and-banks/bank.css';
import './styles/auth/login.css';
import './styles/global/loading.css';
import './styles/global/toast.css';
import './styles/friends/friends.css';
import './styles/friends/amigos.css';
import './styles/investments/investments.css';
import './styles/settings/settings.css';
import './styles/global/dropdown.css';
import './styles/investments/dividends.css';
import App from './App.jsx';
import { registerPwa } from './pwa';
import { applyTheme, watchSystemTheme } from './pages/shared/utils/theme';
import { trackKeyboardNav } from './pages/shared/utils/keyboardNav';

registerPwa();
trackKeyboardNav();
applyTheme();
watchSystemTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
