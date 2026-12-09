// Modal "Como a sobra foi calculada" do Novo dashboard: entrou, já saiu, programados e o dia a dia até o fim do mês.
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { fmt, fmtDateShort } from '../../../utils/format';
import ModalBase from '../ModalBase';

function Step({ sign, label, detail, value, tone }) {
  return (
    <div className="tx-row">
      <div className="tx-left">
        <div className={`tx-icon nd-step nd-step-${tone}`} aria-hidden="true">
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
  const { period, income, income_scheduled: incomeScheduled, income_scheduled_total: incomeScheduledTotal, spent, scheduled, scheduled_total: scheduledTotal, pace, leftover } = insights;
  const remaining = pace.remaining_days;
  const future = pace.previous * remaining;
  const closed = !period.is_current;
  const result = closed ? income - spent : leftover.previous_pace;

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Como a sobra foi calculada"
      size="lg"
      scroll
      footer={
        <div className="nd-modal-foot">
          <div className="tx-total-row">
            <span className="tx-total-label">{closed ? 'Sobrou no mês' : 'Sobra se o dia a dia voltar ao ritmo do mês passado'}</span>
            <span className={`num tx-total-value ${result >= 0 ? 'pos' : 'neg'}`}>{fmt(result)}</span>
          </div>
          {!closed && (
            <p className="nd-modal-note">
              No ritmo atual ({fmt(pace.current)} por dia no dia a dia), os próximos {remaining} dias custariam{' '}
              {fmt(pace.current * remaining)} e {leftover.current_pace >= 0 ? `sobrariam ${fmt(leftover.current_pace)}` : `faltariam ${fmt(-leftover.current_pace)}`}.
            </p>
          )}
        </div>
      }
    >
      <div className="nd-modal-group">{closed ? 'O mês' : `Do dia 1 ao dia ${period.days_in_month}`}</div>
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
      <Step sign="−" tone="out" label={closed ? 'Saiu' : 'Já saiu'} detail="gastos em conta e faturas de cartão que já fecharam" value={spent} />
      {!closed && (
        <>
          <Step
            sign="−"
            tone="out"
            label="Recorrentes, parcelas e faturas que ainda caem"
            detail={scheduled.length ? scheduled.map((s) => `${s.description} ${fmtDateShort(s.date)}`).join(' · ') : 'nada programado'}
            value={scheduledTotal}
          />
          <Step
            sign="−"
            tone="pace"
            label={`Dia a dia até o dia ${period.days_in_month}`}
            detail={`${remaining} ${remaining === 1 ? 'dia' : 'dias'} × ${fmt(pace.previous)}, a média por dia do mês passado`}
            value={future}
          />
        </>
      )}
    </ModalBase>
  );
}
