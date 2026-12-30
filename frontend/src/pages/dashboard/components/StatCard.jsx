// Card de número do topo do Dashboard, com a faixa colorida e o botão que abre o detalhe.
// Usado por:
//   - pages/dashboard/components/MonthSummary.jsx
//   - pages/dashboard/components/YearSummary.jsx

import Skeleton from '../../../shared/components/feedback/Skeleton';
import { IconChevronDown } from '../../../shared/components/icons/index';

export default function StatCard({ label, stripe, onOpen, loading, children }) {
  return (
    <div className="card stat-card dash-stat-card" style={{ '--stripe': stripe }}>
      <div className="label">{label}</div>
      {loading ? (
        <>
          <Skeleton width={110} height={24} style={{ marginBottom: 6 }} />
          <Skeleton width={80} height={12} />
        </>
      ) : (
        children
      )}
      <button type="button" className="stat-card-expand" aria-label={`Ver ${label.toLowerCase()}`} onClick={onOpen}>
        <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
      </button>
    </div>
  );
}
