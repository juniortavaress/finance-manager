// Seletor Mensal/Anual dos gráficos do dashboard.
// Usado por: pages/dashboard/Dashboard.jsx

import Dropdown from '../../../shared/ui/dropdown/Dropdown';

export default function PeriodGranularitySelect({ value, onChange }) {
  return (
    <Dropdown className="granularity-select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="monthly">Mensal</option>
      <option value="yearly">Anual</option>
    </Dropdown>
  );
}
