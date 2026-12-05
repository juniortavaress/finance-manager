// Página de um relatório (/relatorios/:id): escolhe o relatório, o período e mostra o documento.
// Usado por: app/App.jsx

import { Navigate, useParams } from 'react-router-dom';
import PeriodControls from './components/PeriodControls';
import FriendsReport from './components/reports/FriendsReport';
import OverviewReport from './components/reports/OverviewReport';
import PortfolioReport from './components/reports/PortfolioReport';
import StatementReport from './components/reports/StatementReport';
import TaxReport from './components/reports/TaxReport';
import { useReportPeriod } from './hooks/useReportPeriod';
import { reportById } from './utils/catalog';

const BY_ID = {
  'visao-geral': OverviewReport,
  extrato: StatementReport,
  carteira: PortfolioReport,
  amigos: FriendsReport,
  'imposto-de-renda': TaxReport,
};

export default function ReportView() {
  const { id } = useParams();
  const report = reportById(id);
  const { start, end, year, autoPdf, setRange, setYear, clearPdf } = useReportPeriod();
  if (!report) return <Navigate to="/relatorios" replace />;

  const Body = BY_ID[report.id];
  const controls = (
    <PeriodControls mode={report.period} start={start} end={end} year={year} onRange={setRange} onYear={setYear} />
  );
  return (
    <Body
      report={report}
      start={start}
      end={end}
      year={year}
      controls={controls}
      autoPrint={autoPdf}
      onAutoPrinted={clearPdf}
    />
  );
}
