// Topo escuro do Dashboard: data, saudação, saldo de hoje nas contas correntes e o botão do período.
// Usado por: pages/dashboard/Dashboard.jsx

import { useState } from 'react';
import { dashboardApi } from '../../../api/resources';
import { useAuth } from '../../../shared/auth/AuthContext';
import { useFetch } from '../../../shared/hooks/useFetch';
import { fmt } from '../../../shared/utils/format';
import AnimatedNumber from '../../../shared/components/charts/AnimatedNumber';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import BalanceByBankModal from '../../../shared/ui/modals/dashboard/BalanceByBankModal';
import { dateLine, greeting } from '../utils/greeting';

export default function DashboardHeader({ children }) {
  const { user } = useAuth();
  const [showBanks, setShowBanks] = useState(false);
  // O saldo e' sempre o de hoje: nao muda com o mes ou o ano escolhido.
  const { data, initialLoading } = useFetch(() => dashboardApi.balanceByBank(), [], { cacheKey: 'dash.balance' });
  const balance = data ? data.banks.reduce((sum, b) => sum + b.balance_brl, 0) : null;

  return (
    <>
      <header className="dash-header">
        {/* no celular so esta faixa fica fixa; o saldo rola com a pagina */}
        <div className="dash-header-bar">
          <div className="dash-hello">
            <p>{dateLine()}</p>
            <h1>{greeting(user?.name)}</h1>
          </div>
          {children}
        </div>
        <button type="button" className="dash-balance" title="Ver saldo por banco" onClick={() => setShowBanks(true)}>
          <span>Saldo atual</span>
          {initialLoading ? (
            <Skeleton width={170} height={28} />
          ) : (
            <strong className="num">{balance == null ? '—' : <AnimatedNumber value={balance} format={fmt} />}</strong>
          )}
        </button>
      </header>
      {/* fora do topo, para nao herdar o texto branco dele */}
      {showBanks && <BalanceByBankModal open onClose={() => setShowBanks(false)} />}
    </>
  );
}
