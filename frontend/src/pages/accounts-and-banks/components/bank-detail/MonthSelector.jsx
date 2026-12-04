// Seletor de mês (setas e calendário) usado nas abas do banco.
// Usado por: pages/accounts-and-banks/Accounts.jsx

import { useState } from 'react';
import { monthLabel, monthLabelFull } from '../../../../shared/utils/format';
import { closeOnEscape } from '../../../../shared/ui/dropdown/closeOnEscape';
import { localIsoDate } from '../../../../shared/utils/date';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const toMonth = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

function shiftMonth(ym, delta) {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + delta, 1);
  return toMonth(d.getFullYear(), d.getMonth() + 1);
}

/**
 * Seletor de mes ('AAAA-MM') do topo da pagina do banco: as setas andam de um em
 * um e o duplo clique no mes (ou Enter) abre a escolha direta de mes e ano.
 */
export default function MonthSelector({ month, onChange, disabled, title }) {
  // Ano que o pop-up mostra; null quando ele esta fechado.
  const [pickerYear, setPickerYear] = useState(null);
  const open = pickerYear !== null && !disabled;
  const close = () => setPickerYear(null);
  const currentMonth = localIsoDate().slice(0, 7);

  function handleLabelClick(e) {
    // detail 0 e' o teclado; 2 e' o segundo clique do duplo clique.
    if (e.detail === 0 || e.detail === 2) setPickerYear(Number(month.slice(0, 4)));
  }

  return (
    <div
      className={`period period-nav bank-period${disabled ? ' disabled' : ''}`}
      title={title}
      onKeyDown={closeOnEscape(open, close)}
    >
      <button type="button" className="period-nav-btn" disabled={disabled} onClick={() => onChange(shiftMonth(month, -1))}>
        ◀
      </button>
      <button
        type="button"
        className="bank-period-label"
        disabled={disabled}
        aria-expanded={open}
        title={disabled ? undefined : 'Duplo clique para escolher o mês'}
        onClick={handleLabelClick}
      >
        {monthLabelFull(Number(month.slice(5, 7)))} {month.slice(0, 4)}
      </button>
      <button type="button" className="period-nav-btn" disabled={disabled} onClick={() => onChange(shiftMonth(month, 1))}>
        ▶
      </button>

      {open && (
        <>
          <button type="button" className="bank-pop-backdrop" tabIndex={-1} aria-label="Fechar meses" onClick={close} />
          <div className="month-pop">
            <div className="month-pop-year">
              <button type="button" className="period-nav-btn" aria-label="Ano anterior" onClick={() => setPickerYear(pickerYear - 1)}>
                ◀
              </button>
              <strong>{pickerYear}</strong>
              <button type="button" className="period-nav-btn" aria-label="Próximo ano" onClick={() => setPickerYear(pickerYear + 1)}>
                ▶
              </button>
            </div>
            <div className="month-pop-grid">
              {MONTHS.map((m) => {
                const value = toMonth(pickerYear, m);
                const classes = [value === month && 'selected', value === currentMonth && 'current'].filter(Boolean);
                return (
                  <button
                    type="button"
                    key={value}
                    className={classes.join(' ')}
                    aria-pressed={value === month}
                    onClick={() => {
                      onChange(value);
                      close();
                    }}
                  >
                    {monthLabel(m)}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
