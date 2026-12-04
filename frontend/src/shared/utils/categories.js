// Filtra categorias de despesa e de receita.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/dashboard/Dashboard.jsx
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx
//   - pages/installment-purchases/Installments.jsx
//   - pages/recurring-transactions/RecurringTransactions.jsx
//   - pages/settings/components/CategoriesSection.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx

export function expenseCategories(categories) {
  return categories.filter((c) => c.kind === 'expense' || c.kind === 'both');
}

export function incomeCategories(categories) {
  return categories.filter((c) => c.kind === 'income' || c.kind === 'both');
}
