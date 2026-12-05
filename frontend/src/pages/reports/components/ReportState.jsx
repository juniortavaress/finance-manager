// Estado de carregamento ou erro do conteúdo de um relatório; com dados, mostra o conteúdo.
// Usado por:
//   - pages/reports/components/reports/FriendsReport.jsx
//   - pages/reports/components/reports/OverviewReport.jsx
//   - pages/reports/components/reports/PortfolioReport.jsx
//   - pages/reports/components/reports/StatementReport.jsx
//   - pages/reports/components/reports/TaxReport.jsx

import Skeleton from '../../../shared/components/feedback/Skeleton';

export default function ReportState({ loading, error, data, children }) {
  if (loading && !data) {
    return (
      <div className="rv-loading">
        <Skeleton height={64} />
        <Skeleton height={180} />
        <Skeleton height={120} />
      </div>
    );
  }
  if (error && !data)
    return <p className="rv-empty">Não foi possível montar o relatório. Tente de novo em instantes.</p>;
  return children;
}
