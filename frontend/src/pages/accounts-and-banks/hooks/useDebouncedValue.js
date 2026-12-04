// Hook que atrasa a atualização de um valor (ex.: texto da busca) até o usuário parar de digitar.
// Usado por:
//   - pages/accounts-and-banks/components/AllBanksTabs.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankCardTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankInvestmentsTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankTransactionsTab.jsx

import { useEffect, useState } from 'react';

// Devolve o valor so' depois que ele para de mudar por `delay` ms.
export function useDebouncedValue(value, delay) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
