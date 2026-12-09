// Hook que carrega as categorias de receita e despesa.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/dashboard/Dashboard.jsx
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx
//   - pages/installment-purchases/Installments.jsx
//   - pages/new-dashboard/NewDashboard.jsx
//   - pages/recurring-transactions/RecurringTransactions.jsx
//   - pages/settings/components/CategoriesSection.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx

import { useFetch } from '../useFetch';
import { categoriesApi } from '../../../api/resources';

export function useCategories() {
  const { data, loading, initialLoading, error, reload } = useFetch(
    (signal) => categoriesApi.list(undefined, signal),
    [],
    { cacheKey: 'categories' }
  );
  return { categories: data?.categories || [], loading, initialLoading, error, reload };
}
