// Linha de um mês nas listas da visão anual; clicar abre o mês.
// Usado por:
//   - pages/accounts-and-banks/components/YearTabs.jsx
//   - shared/ui/modals/dashboard/YearBreakdownModal.jsx

import { monthLabel, monthLabelFull } from '../../utils/format';

export default function MonthRow({ month, detail, value, tone = '', sub, onOpen }) {
  return (
    <div className="tx-row tx-row-clickable month-row" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="tx-left">
        <div className="tx-icon month-row-icon num">{monthLabel(month).toLowerCase()}</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="tx-desc">{monthLabelFull(month)}</div>
          {detail && <div className="tx-meta">{detail}</div>}
        </div>
      </div>
      <div className="tx-right">
        <div className={`tx-val num ${tone}`}>{value}</div>
        {sub && <div className="tx-meta num">{sub}</div>}
      </div>
    </div>
  );
}
