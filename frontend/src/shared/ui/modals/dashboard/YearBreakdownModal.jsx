// Modal com um total do ano (entrou, saiu, investiu ou sobrou) aberto mês a mês.
// Usado por: pages/dashboard/components/YearView.jsx

import { fmt } from '../../../utils/format';
import FactGrid from '../../../components/lists/FactGrid';
import MonthRow from '../../../components/lists/MonthRow';
import ModalBase from '../ModalBase';

/** `valueOf` tira o valor de cada mes; `tone` pinta os valores ('' = pela conta: verde sobrou, vermelho faltou). */
export default function YearBreakdownModal({ open, onClose, title, months, valueOf, tone, showParts, facts, onOpenMonth }) {
  const total = months.reduce((sum, m) => sum + valueOf(m), 0);
  const toneOf = (value) => tone || (value < 0 ? 'neg' : 'pos');

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      scroll
      footer={
        <div className="dash-modal-foot">
          <div className="tx-total-row">
            <span className="tx-total-label">Total do ano</span>
            <span className={`num tx-total-value ${toneOf(total)}`}>{fmt(total)}</span>
          </div>
        </div>
      }
    >
      <FactGrid facts={facts} />
      {[...months].reverse().map((m) => (
        <MonthRow
          key={m.month}
          month={m.month}
          detail={showParts ? `entrou ${fmt(m.income)} · saiu ${fmt(m.expense)} · investiu ${fmt(m.invested)}` : undefined}
          value={fmt(valueOf(m))}
          tone={toneOf(valueOf(m))}
          onOpen={() => onOpenMonth(m.month)}
        />
      ))}
    </ModalBase>
  );
}
