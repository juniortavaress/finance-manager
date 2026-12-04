// Soma valores em moedas diferentes sem converter: moeda principal e demais embaixo.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/installment-purchases/Installments.jsx
//   - pages/recurring-transactions/RecurringTransactions.jsx

import { fmt } from './format';

// Total de valores em moedas diferentes, sem conversao: o valor grande e' so' o
// da moeda principal do usuario e as outras moedas aparecem embaixo, cada uma
// com o seu total. `entries` e' uma lista de { currency, value }.
export function splitTotals(entries, primary, defaultSub = '') {
  const totals = new Map();
  entries.forEach(({ currency, value }) => totals.set(currency, (totals.get(currency) || 0) + value));
  const others = [...totals].filter(([currency]) => currency !== primary);
  return {
    main: fmt(totals.get(primary) || 0, primary),
    sub: others.length ? others.map(([currency, value]) => fmt(value, currency)).join(' · ') : defaultSub,
  };
}
