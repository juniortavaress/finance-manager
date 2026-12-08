// Escolha do período de um relatório: atalhos e datas de/até, ou o ano-base do Imposto de Renda.
// Usado por: pages/reports/ReportView.jsx

import { useState } from 'react';
import Dropdown from '../../../shared/ui/dropdown/Dropdown';
import { PRESETS, matchPreset, presetRange } from '../utils/periods';

export default function PeriodControls({ mode, start, end, year, onRange, onYear }) {
  // Atalho clicado: em dezembro "12 meses" e "Este ano" dão o mesmo período, e o destaque
  // deve ficar no que a pessoa escolheu.
  const [picked, setPicked] = useState(null);
  if (mode === 'none') return null;

  if (mode === 'year') {
    const now = new Date().getFullYear();
    return (
      <div className="rp-bar no-print">
        <span className="rp-lab">Ano-base</span>
        <Dropdown value={String(year)} onChange={(e) => onYear(Number(e.target.value))} aria-label="Ano-base">
          {Array.from({ length: 6 }, (_, i) => now - i).map((y) => (
            <option key={y} value={String(y)}>
              {y} (declaração {y + 1})
            </option>
          ))}
        </Dropdown>
      </div>
    );
  }

  const pickedRange = picked && presetRange(picked);
  const active =
    pickedRange && pickedRange.start === start && pickedRange.end === end ? picked : matchPreset(start, end);
  return (
    <div className="rp-bar no-print">
      <div className="rp-seg" role="group" aria-label="Período">
        {PRESETS.map((p) => (
          <button
            type="button"
            key={p.key}
            className={active === p.key ? 'on' : ''}
            onClick={() => {
              const r = presetRange(p.key);
              setPicked(p.key);
              onRange(r.start, r.end);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="rp-dates">
        <input
          type="date"
          value={start}
          max={end}
          onChange={(e) => e.target.value && onRange(e.target.value, end)}
          aria-label="De"
        />
        <span>→</span>
        <input
          type="date"
          value={end}
          min={start}
          onChange={(e) => e.target.value && onRange(start, e.target.value)}
          aria-label="Até"
        />
      </div>
    </div>
  );
}
