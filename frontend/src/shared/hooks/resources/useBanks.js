// Hook que carrega os bancos do usuário.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankInvestmentsTab.jsx
//   - pages/installment-purchases/Installments.jsx
//   - pages/investments/dividends/Dividends.jsx
//   - pages/investments/overview/Investments.jsx
//   - pages/investments/portfolio/Portfolio.jsx
//   - pages/investments/trades/AssetTrades.jsx
//   - pages/recurring-transactions/RecurringTransactions.jsx
//   - pages/settings/components/BanksSection.jsx
//   - shared/components/quick-actions/AssetTradeFlow.jsx

import { useFetch } from '../useFetch';
import { banksApi } from '../../../api/resources';

export function useBanks() {
  const { data, loading, initialLoading, error, reload } = useFetch((signal) => banksApi.list(signal), [], {
    cacheKey: 'banks',
  });
  return { banks: data?.banks || [], loading, initialLoading, error, reload };
}
