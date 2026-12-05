// Período (de/até) ou ano-base de um relatório, guardado na URL para poder compartilhar e recarregar.
// Usado por: pages/reports/ReportView.jsx

import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { presetRange } from '../utils/periods';

export function useReportPeriod() {
  const [params, setParams] = useSearchParams();
  const fallback = useMemo(() => presetRange('month'), []);
  const start = params.get('de') || fallback.start;
  const end = params.get('ate') || fallback.end;
  const thisYear = new Date().getFullYear();
  const year = Number(params.get('ano')) || thisYear - 1;

  const update = useCallback(
    (patch) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  return {
    start,
    end,
    year,
    autoPdf: params.get('pdf') === '1',
    setRange: (s, e) => update({ de: s, ate: e }),
    setYear: (y) => update({ ano: String(y) }),
    clearPdf: () => update({ pdf: '' }),
  };
}
