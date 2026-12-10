// Hook que carrega as contas do usuário (correntes, cartões, investimento).
// Usado por: vários arquivos (13 no total)

import { useFetch } from '../useFetch';
import { accountsApi } from '../../../api/resources';

export function useAccounts() {
  const { data, loading, initialLoading, error, reload } = useFetch(
    (signal) => accountsApi.list(undefined, signal),
    [],
    { cacheKey: 'accounts' }
  );
  return { accounts: data?.accounts || [], loading, initialLoading, error, reload };
}
