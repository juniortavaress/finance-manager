// Botão de calendário do topo do Dashboard: abre a escolha do mês ou do ano inteiro (painel embaixo no celular, caixa ao lado do botão no desktop).
// Usado por: pages/dashboard/Dashboard.jsx

import { useState } from 'react';
import { monthLabel, monthLabelFull } from '../../../shared/utils/format';
import { closeOnEscape } from '../../../shared/ui/dropdown/closeOnEscape';
import { useExclusivePopup } from '../../../shared/ui/popups/useExclusivePopup';
import { IconCalendar, IconChevronDown } from '../../../shared/components/icons/index';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** `today` e `period`: { year, month }. Meses e anos depois de hoje ficam apagados. */
export default function PeriodButton({ mode, period, today, onSelectMonth, onSelectYear }) {
  // Ano que o painel mostra; null quando ele esta fechado.
  const [shownYear, setShownYear] = useState(null);
  const open = shownYear !== null;
  const close = () => setShownYear(null);
  useExclusivePopup(open, close);

  const label = mode === 'year' ? String(period.year) : `${monthLabelFull(period.month)} de ${period.year}`;
  const choose = (action) => () => {
    action();
    close();
  };

  return (
    <div className="dash-period" onKeyDown={closeOnEscape(open, close)}>
      <button
        type="button"
        className="dash-period-btn"
        aria-label={`Trocar período: ${label}`}
        title={label}
        aria-expanded={open}
        onClick={() => setShownYear(open ? null : period.year)}
      >
        <IconCalendar aria-hidden="true" />
      </button>

      {open && (
        <>
          <button type="button" className="dash-period-scrim" tabIndex={-1} aria-label="Fechar período" onClick={close} />
          <div className="dash-period-panel" role="group" aria-label="Escolher período">
            <div className="dash-period-year">
              <button type="button" aria-label="Ano anterior" onClick={() => setShownYear(shownYear - 1)}>
                <IconChevronDown style={{ transform: 'rotate(90deg)' }} />
              </button>
              <strong>{shownYear}</strong>
              <button type="button" aria-label="Próximo ano" disabled={shownYear >= today.year} onClick={() => setShownYear(shownYear + 1)}>
                <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
              </button>
            </div>
            <div className="dash-period-months">
              {MONTHS.map((m) => {
                const selected = mode === 'month' && shownYear === period.year && m === period.month;
                return (
                  <button
                    type="button"
                    key={m}
                    className={selected ? 'selected' : ''}
                    aria-pressed={selected}
                    aria-label={`${monthLabelFull(m)} de ${shownYear}`}
                    disabled={shownYear === today.year && m > today.month}
                    onClick={choose(() => onSelectMonth(shownYear, m))}
                  >
                    {monthLabel(m)}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className={`dash-period-all${mode === 'year' && shownYear === period.year ? ' selected' : ''}`}
              onClick={choose(() => onSelectYear(shownYear))}
            >
              Ver o ano de {shownYear}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
