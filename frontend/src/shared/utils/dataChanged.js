// Aviso entre telas de que dados mudaram (para recarregar listas).
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/investments/trades/AssetTrades.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx
//   - shared/hooks/useFetch.js

const listeners = new Set();

export function notifyDataChanged() {
  listeners.forEach((listener) => listener());
}

export function onDataChanged(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
