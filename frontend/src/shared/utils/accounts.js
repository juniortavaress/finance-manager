// Ordena bancos e filtra contas por tipo (corrente, cartão, investimento).
// Usado por: vários arquivos (13 no total)

// Ordem alfabetica pelo nome do banco.
export function sortBanks(banks) {
  return [...banks].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function checkingAccounts(accounts) {
  return accounts.filter((a) => a.type === 'checking');
}

export function creditCardAccounts(accounts) {
  return accounts.filter((a) => a.type === 'credit_card');
}

export function investmentAccounts(accounts) {
  return accounts.filter((a) => !!a.investment_account);
}
