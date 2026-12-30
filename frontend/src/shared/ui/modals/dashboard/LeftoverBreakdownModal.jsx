// Modal "Como a sobra foi calculada" do Dashboard: entrou, já saiu e o previsto (sem estimar o dia a dia).
// Usado por: pages/dashboard/components/MonthView.jsx

import { fmt, fmtDateShort } from '../../../utils/format';
import ModalBase from '../ModalBase';

function Step({ sign, label, detail, value, tone }) {
  return (
    <div className="tx-row">
      <div className="tx-left">
        <div className={`tx-icon dash-step dash-step-${tone}`} aria-hidden="true">
          {sign}
        </div>
        <div>
          <div className="tx-desc">{label}</div>
          {detail && <div className="tx-meta">{detail}</div>}
        </div>
      </div>
      <div className={`tx-val num ${sign === '+' ? 'pos' : 'neg'}`}>{`${sign} ${fmt(value)}`}</div>
    </div>
  );
}

export default function LeftoverBreakdownModal({ open, onClose, insights }) {
  if (!insights) return null;
  const {
    period,
    income,
    income_scheduled: incomeScheduled,
    income_scheduled_total: incomeScheduledTotal,
    spent,
    scheduled_total: scheduledTotal,
    leftover_forecast: forecast,
  } = insights;
  const closed = !period.is_current;
  const result = closed ? income - spent : forecast;

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Como a sobra foi calculada"
      size="lg"
      scroll
      footer={
        <div className="dash-modal-foot">
          <div className="tx-total-row">
            <span className="tx-total-label">{closed ? 'Sobrou no mês' : 'Sobra prevista'}</span>
            <span className={`num tx-total-value ${result >= 0 ? 'pos' : 'neg'}`}>{fmt(result)}</span>
          </div>
        </div>
      }
    >
      <div className="dash-modal-group">{closed ? 'O mês' : `Do dia 1 ao dia ${period.days_in_month}`}</div>
      <Step sign="+" tone="in" label="Entrou" detail="receitas do mês" value={income} />
      {!closed && incomeScheduledTotal > 0 && (
        <Step
          sign="+"
          tone="in"
          label="Receitas que ainda entram"
          detail={incomeScheduled.map((s) => `${s.description} ${fmtDateShort(s.date)}`).join(' · ')}
          value={incomeScheduledTotal}
        />
      )}
      <Step sign="−" tone="out" label={closed ? 'Saiu' : 'Já saiu'} detail="gastos em conta corrente" value={spent} />
      {!closed && (
        <Step sign="−" tone="out" label="Previsto" detail="Recorrentes, parcelas e faturas abertas que ainda caem" value={scheduledTotal} />
      )}
    </ModalBase>
  );
}
