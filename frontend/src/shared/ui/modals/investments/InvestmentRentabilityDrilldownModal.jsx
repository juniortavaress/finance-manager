// Modal com a rentabilidade dos investimentos por período.
// Usado por: pages/investments/overview/Investments.jsx

import ModalBase from '../ModalBase';
import Skeleton from '../../../components/feedback/Skeleton';

function RentRow({ label, value }) {
  const hasValue = value != null;
  return (
    <div className="bank-row">
      <div className="bank-id">
        <div className="bank-name">{label}</div>
      </div>
      <div
        className="bank-val num"
        style={{ color: !hasValue ? undefined : value >= 0 ? 'var(--teal)' : 'var(--brick)' }}
      >
        {hasValue ? `${value >= 0 ? '+' : ''}${value.toFixed(1)}%` : '—'}
      </div>
    </div>
  );
}

export default function InvestmentRentabilityDrilldownModal({
  open,
  onClose,
  loading,
  rentabilityTotal,
  rentabilityLastMonth,
  rentabilityLastYear,
}) {
  if (!open) return null;

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Rentabilidade"
      size="sm"
    >
          {loading ? (
            [0, 1, 2].map((i) => (
              <div className="bank-row" key={i}>
                <div className="bank-id">
                  <Skeleton width={140} height={13} />
                </div>
                <Skeleton width={50} height={14} />
              </div>
            ))
          ) : (
            <>
              <RentRow label="Acumulada (desde o início)" value={rentabilityTotal} />
              <RentRow label="Últimos 12 meses" value={rentabilityLastYear} />
              <RentRow label="Último mês" value={rentabilityLastMonth} />
            </>
          )}
    </ModalBase>
  );
}
