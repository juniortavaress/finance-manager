import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/theme.css';
import './styles/layout.css';
import './styles/cards.css';
import './styles/lists.css';
import './styles/modal.css';
import './styles/bank.css';
import './styles/login.css';
import './styles/loading.css';
import './styles/toast.css';
import './styles/friends.css';
import './styles/amigos.css';
import './styles/investments.css';
import './styles/settings.css';
import './styles/select.css';
import './styles/dividends.css';
import App from './App.jsx';
import { registerPwa } from './pwa';
import { applyTheme, watchSystemTheme } from './utils/theme';
import { trackKeyboardNav } from './utils/keyboardNav';

registerPwa();
trackKeyboardNav();
applyTheme();
watchSystemTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
