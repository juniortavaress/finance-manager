import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/global/theme.css';
import '../styles/global/layout.css';
import '../styles/global/loading.css';
import '../styles/global/toast.css';
import '../styles/global/tooltip.css';
import '../styles/global/dropdown.css';
import '../styles/global/components.css';
import '../styles/shared/common.css';
import '../styles/shared/month-selector.css';
import '../styles/shared/column-chart.css';
import '../styles/global/mobile-nav.css';
import '../styles/modals/modal.css';
import '../styles/accounts-and-banks/accounts-and-banks.css';
import '../styles/shared/bank-strip.css';
import '../styles/dashboard/dashboard.css';
import '../styles/installment-purchases/installment-purchases.css';
import '../styles/recurring-transactions/recurring-transactions.css';
import '../styles/auth/login.css';
import '../styles/friends/friends.css';
import '../styles/friends/amigos.css';
import '../styles/investments/investments.css';
import '../styles/investments/dividends.css';
import '../styles/settings/settings.css';
import '../styles/reports/reports.css';
import '../styles/admin/admin.css';
import '../styles/global/motion.css';
import App from './App.jsx';
import { registerPwa } from './pwa';
import { applyTheme, watchSystemTheme } from '../shared/utils/theme';
import { trackKeyboardNav } from '../shared/utils/keyboardNav';

registerPwa();
trackKeyboardNav();
applyTheme();
watchSystemTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
