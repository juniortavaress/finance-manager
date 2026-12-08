// Moldura de um relatório: topo com voltar e período, papel com marca/título, e o botão do PDF.
// Usado por:
//   - pages/reports/components/reports/FriendsReport.jsx
//   - pages/reports/components/reports/OverviewReport.jsx
//   - pages/reports/components/reports/PortfolioReport.jsx
//   - pages/reports/components/reports/StatementReport.jsx
//   - pages/reports/components/reports/TaxReport.jsx

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '../../../shared/components/layout/BrandLogo';
import { IconDownload } from '../../../shared/components/icons/index';
import { usePageActions } from '../../../shared/components/quick-actions/PageActions';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { subscribePrivacy, valuesHidden } from '../../../shared/utils/privacy';
import { downloadReportPdf } from '../utils/exportPdf';

export default function ReportShell({
  report,
  periodLabel,
  controls,
  titleAside,
  ready,
  refreshing,
  autoPrint,
  onAutoPrinted,
  children,
}) {
  const hidden = useSyncExternalStore(subscribePrivacy, valuesHidden);
  const fileTitle = `Atmos - ${report.title} - ${periodLabel}`;

  const paperRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const { showError, showProgress } = useToast();

  // Trocou o periodo/grupo e os dados antigos ainda estao na tela: avisa que esta atualizando.
  useEffect(() => {
    if (!refreshing) return;
    let close = null;
    const t = setTimeout(() => {
      close = showProgress('Atualizando o relatório…');
    }, 150);
    return () => {
      clearTimeout(t);
      close?.();
    };
  }, [refreshing, showProgress]);

  async function exportPdf() {
    if (busy || !paperRef.current) return;
    setBusy(true);
    try {
      await downloadReportPdf(paperRef.current, fileTitle);
    } catch {
      showError('Não foi possível gerar o PDF. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  usePageActions([
    { key: 'export-pdf', label: busy ? 'Gerando PDF…' : 'Baixar PDF', icon: IconDownload, onSelect: exportPdf },
  ]);

  // Vindo do botao PDF do catalogo (?pdf=1): imprime sozinho assim que os dados chegam.
  const printed = useRef(false);
  useEffect(() => {
    if (!autoPrint || !ready || printed.current) return;
    printed.current = true;
    const t = setTimeout(() => {
      exportPdf();
      onAutoPrinted?.();
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrint, ready]);

  return (
    <div className="screen active rp-screen">
      <div className="rp-title no-print">
        <Link to="/relatorios" className="rp-crumb">
          Relatórios
        </Link>
        <div className="rp-title-row">
          <h1>{report.title}</h1>
          {titleAside}
        </div>
        <p className="page-sub">{report.description}</p>
      </div>

      {controls}

      {hidden && (
        <div className="rp-hidden-warn no-print">
          Os valores estão ocultos. Mostre-os (ícone do olho) antes de exportar, ou o PDF sairá com “••••”.
        </div>
      )}

      <article className={`rv-paper${refreshing ? ' is-refreshing' : ''}`} ref={paperRef} aria-busy={!!refreshing}>
        <header className="rv-head">
          <div className="rv-brand">
            <BrandLogo size={34} />
            <div>
              <div className="rv-wm">Atmos</div>
              <div className="rv-wm-sub">gestão financeira</div>
            </div>
          </div>
          <div className="rv-head-r">
            <div className="rv-eyebrow">{report.title}</div>
            <div className="rv-period">{periodLabel}</div>
            <div className="rv-gen">Emitido em {new Date().toLocaleDateString('pt-BR')}</div>
          </div>
        </header>
        {children}
        <footer className="rv-foot">
          <span>Atmos · {report.title}</span>
          {report.id === 'imposto-de-renda' && (
            <span>Documento gerado pelo app; não substitui comprovantes oficiais.</span>
          )}
        </footer>
      </article>
    </div>
  );
}
