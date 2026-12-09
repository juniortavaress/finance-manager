// Seletor de mês único do app (setas + calendário de meses), usado no Dashboard e em Contas & Bancos.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/accounts-and-banks/components/bank-detail/FilterBar.jsx
//   - pages/dashboard/Dashboard.jsx
//   - pages/new-dashboard/NewDashboard.jsx

import { useState } from 'react';
import { monthLabel, monthLabelFull } from '../../utils/format';
import { closeOnEscape } from '../../ui/dropdown/closeOnEscape';
import { useExclusivePopup } from '../../ui/popups/useExclusivePopup';
import { localIsoDate } from '../../utils/date';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const toMonth = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

function shiftMonth(ym, delta) {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + delta, 1);
  return toMonth(d.getFullYear(), d.getMonth() + 1);
}

/**
 * Seletor de mes ('AAAA-MM') do topo das paginas: as setas andam de um em um e o
 * duplo clique no mes (ou Enter) abre a escolha direta de mes e ano. `max`
 * ('AAAA-MM') impede ir para depois de um mes (ex.: o Dashboard nao mostra o futuro).
 */
export default function MonthSelector({ month, onChange, disabled, title, max }) {
  // Ano que o pop-up mostra; null quando ele esta fechado.
  const [pickerYear, setPickerYear] = useState(null);
  const open = pickerYear !== null && !disabled;
  const close = () => setPickerYear(null);
  useExclusivePopup(open, close, 'nested');
  const currentMonth = localIsoDate().slice(0, 7);
  const atMax = !!max && month >= max;

  function handleLabelClick(e) {
    // detail 0 e' o teclado; 2 e' o segundo clique do duplo clique.
    // No toque (sem mouse) um toque basta: duplo toque e' dificil de acertar.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (touch || e.detail === 0 || e.detail === 2) setPickerYear(Number(month.slice(0, 4)));
  }

  return (
    <div
      className={`period period-nav month-selector${disabled ? ' disabled' : ''}`}
      title={title}
      onKeyDown={closeOnEscape(open, close)}
    >
      <button type="button" className="period-nav-btn" aria-label="Mês anterior" disabled={disabled} onClick={() => onChange(shiftMonth(month, -1))}>
        ◀
      </button>
      <button
        type="button"
        className="month-selector-label"
        disabled={disabled}
        aria-expanded={open}
        title={disabled ? undefined : 'Duplo clique para escolher o mês'}
        onClick={handleLabelClick}
      >
        {monthLabelFull(Number(month.slice(5, 7)))} {month.slice(0, 4)}
      </button>
      <button type="button" className="period-nav-btn" aria-label="Próximo mês" disabled={disabled || atMax} onClick={() => onChange(shiftMonth(month, 1))}>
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
                    disabled={!!max && value > max}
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
