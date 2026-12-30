// Seletor de período do topo das telas: "Mês | Ano" ao lado das setas de mês ou de ano.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/dashboard/Dashboard.jsx

import { useState } from 'react';
import MonthSelector from './MonthSelector';
import { closeOnEscape } from '../../ui/dropdown/closeOnEscape';
import { useExclusivePopup } from '../../ui/popups/useExclusivePopup';
import { localIsoDate } from '../../utils/date';

const YEARS_SHOWN = 6;

// O ano atual e' o ultimo: a visao anual so' mostra o que ja aconteceu.
function YearSelector({ year, onChange, disabled, title }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useExclusivePopup(open, close, 'nested');
  const maxYear = Number(localIsoDate().slice(0, 4));
  const years = Array.from({ length: YEARS_SHOWN }, (_, i) => maxYear - YEARS_SHOWN + 1 + i);

  return (
    <div className={`period period-nav month-selector${disabled ? ' disabled' : ''}`} title={title} onKeyDown={closeOnEscape(open, close)}>
      <button type="button" className="period-nav-btn" aria-label="Ano anterior" disabled={disabled} onClick={() => onChange(year - 1)}>
        ◀
      </button>
      <button type="button" className="month-selector-label" disabled={disabled} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {year}
      </button>
      <button type="button" className="period-nav-btn" aria-label="Próximo ano" disabled={disabled || year >= maxYear} onClick={() => onChange(year + 1)}>
        ▶
      </button>
      {open && !disabled && (
        <>
          <button type="button" className="bank-pop-backdrop" tabIndex={-1} aria-label="Fechar anos" onClick={close} />
          <div className="month-pop">
            <div className="month-pop-grid">
              {years.map((y) => (
                <button
                  type="button"
                  key={y}
                  className={y === year ? 'selected' : ''}
                  aria-pressed={y === year}
                  onClick={() => {
                    onChange(y);
                    close();
                  }}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** `mode`: 'month' | 'year'. `month` ('AAAA-MM') e `maxMonth` vao para o MonthSelector. */
export default function PeriodSelector({ mode, onModeChange, month, maxMonth, onMonthChange, year, onYearChange, disabled, title }) {
  return (
    <div className="period-line">
      <div className="dv-toggle pill" role="group" aria-label="Ver por">
        {[
          ['month', 'Mês'],
          ['year', 'Ano'],
        ].map(([key, label]) => (
          <button key={key} type="button" className={mode === key ? 'active' : ''} aria-pressed={mode === key} disabled={disabled} onClick={() => onModeChange(key)}>
            {label}
          </button>
        ))}
      </div>
      {mode === 'year' ? (
        <YearSelector year={year} onChange={onYearChange} disabled={disabled} title={title} />
      ) : (
        <MonthSelector month={month} max={maxMonth} onChange={onMonthChange} disabled={disabled} title={title} />
      )}
    </div>
  );
}
