// Modo "ocultar valores": estado salvo e assinatura de quem precisa reagir.
// Usado por:
//   - pages/investments/movements/Movements.jsx
//   - pages/investments/portfolio/components/EvolutionCard.jsx
//   - pages/new-dashboard/components/DailyHeatmapCard.jsx
//   - pages/reports/components/ReportShell.jsx
//   - pages/settings/components/PreferencesSection.jsx
//   - shared/components/charts/ColumnChart.jsx
//   - shared/components/layout/AppLayout.jsx
//   - shared/components/layout/Sidebar.jsx
//   - shared/components/quick-actions/QuickAddTransaction.jsx
//   - shared/utils/format.js

const PRIVACY_KEY = 'atmos_hide_values';
const listeners = new Set();
let hidden = localStorage.getItem(PRIVACY_KEY) === '1';

export function valuesHidden() {
  return hidden;
}

export function setValuesHidden(next) {
  hidden = !!next;
  localStorage.setItem(PRIVACY_KEY, hidden ? '1' : '0');
  listeners.forEach((fn) => fn());
}

export function subscribePrivacy(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
