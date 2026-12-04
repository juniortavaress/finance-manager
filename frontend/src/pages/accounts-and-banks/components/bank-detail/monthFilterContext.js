// Contexto com o mês escolhido em Contas & Bancos, para o botão de filtros mostrar o seletor de mês no celular.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/accounts-and-banks/components/bank-detail/FilterBar.jsx

import { createContext } from 'react';

// { month, onChange, disabled, title } ou null (telas que nao tem mes, como Recorrentes e Parcelas).
export const MonthFilterContext = createContext(null);
