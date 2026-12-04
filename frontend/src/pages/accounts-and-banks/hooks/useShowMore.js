// Hook de paginação local "ver mais": mostra N itens e libera mais a cada clique.
// Usado por:
//   - pages/accounts-and-banks/components/AllBanksTabs.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankCardTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankTransactionsTab.jsx

import { useState } from 'react';

// Quantas linhas mostrar de uma lista que ja' veio inteira. A contagem vale para
// `key` (o que esta' sendo listado) e volta ao inicio quando ela muda.
export function useShowMore(key, step) {
  const [state, setState] = useState({ key: '', count: step });
  const count = state.key === key ? state.count : step;
  return [count, () => setState({ key, count: count + step })];
}
